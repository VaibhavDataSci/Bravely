import { Readable } from 'node:stream';
import { hear, logAiError, sendAiError } from './hear.js';
import { evaluate, chatStream, aiConfigured, AiUnavailableError } from '../../ai/groq.js';
import { analyzeSpeech } from '../../ai/metrics.js';
import { scoreSpeech } from '../../ai/scoring.js';
import { LEVEL_WORDS, PARTS, codingReply, nextTurn } from '../../ai/interviewer.js';
import { signTake, readTakes, MAX_QUESTION, TAKES_SCHEMA, BAD_TAKE } from '../../ai/takes.js';
import { signReceipt, textHash } from '../../ai/receipts.js';
import * as db from '../../config/db.js';
import { POSTGRES_URL } from '../../config/env.js';
import { resumeSummary } from '../profile/resume.js';
import { AI_SPENT, spendAi } from '../auth/account.js';

// Shown next to every score. Keep in sync with the notice in the app.
export const SCORE_NOTICE = 'Scores are practice feedback from automated speech-to-text and an AI model. Transcription is less accurate for some accents, speech differences and noisy audio, filler words are often undercounted, and the AI can mis-score. Use scores to track your own progress. This is not a clinical, exam or hiring assessment.';

/** What the person said about themselves in setup. Empty when they skipped it. */
async function setupAnswers(userId) {
  if (!POSTGRES_URL) return {};
  try {
    const { rows: [user] } = await db.query('SELECT preferences FROM users WHERE id = $1', [userId]);
    return user?.preferences ?? {};
  } catch { return {}; } // the talk goes on without them
}

export default async function (fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.addHook('preHandler', async (request, reply) => {
    if (request.method === 'POST' && fastify.hasAccounts && aiConfigured() && !(await spendAi(request.user.id))) return reply.code(429).send(AI_SPENT);
    return undefined;
  });

  fastify.get('/status', async () => ({ configured: aiConfigured() }));

  // Audio in, transcript + measured metrics + score out. No language-model call, so it is fast.
  fastify.post('/transcribe', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request, reply) => {
    const heard = await hear(request, reply);
    if (!heard) return reply;
    const { text, metrics } = heard;
    return {
      transcript: text, metrics, fluency: scoreSpeech(metrics), notice: SCORE_NOTICE,
      take: signTake(request.user.id, { text, spokenSec: metrics.durationSec || 0, longPauses: metrics.longPauses }),
    };
  });

  // Recorded answers (takes) or a plain transcript in, metrics + model judgement + score out.
  fastify.post('/evaluate', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        anyOf: [{ required: ['transcript'] }, { required: ['takes'] }],
        properties: {
          transcript: { type: 'string', minLength: 1, maxLength: 12000 },
          takes: TAKES_SCHEMA,
          question: { type: 'string', maxLength: MAX_QUESTION },
          mode: { type: 'string', enum: ['general', 'interview', 'discussion', 'daily'] },
          durationSec: { type: 'number', minimum: 0, maximum: 1800 },
        },
      },
    },
  }, async (request, reply) => {
    const { question, mode = 'general', durationSec } = request.body;
    const spoken = request.body.takes ? readTakes(request.user.id, request.body.takes) : null;
    if (request.body.takes && !spoken) return reply.code(400).send(BAD_TAKE);
    const transcript = spoken?.transcript ?? request.body.transcript;
    const metrics = analyzeSpeech(transcript, { durationSec, spoken });
    if (!metrics.sufficient) return { metrics, fluency: scoreSpeech(metrics), feedback: null, notice: SCORE_NOTICE };

    try {
      const feedback = await evaluate({ transcript, question, mode });
      const fluency = scoreSpeech(metrics, {
        structure: feedback.structure,
        relevance: question ? feedback.relevance : null,
        evidenceVerified: feedback.evidenceVerified,
      });
      const judgement = signReceipt('judgement', request.user.id, { feedback, text: textHash(transcript), question: question || null });
      return { metrics, fluency, feedback, judgement, notice: SCORE_NOTICE };
    } catch (err) {
      // The measured metrics are still useful when the model is unavailable.
      if (err instanceof AiUnavailableError) {
        logAiError(request, err);
        return { metrics, fluency: scoreSpeech(metrics), feedback: null, degraded: true, notice: SCORE_NOTICE };
      }
      return sendAiError(reply, err);
    }
  });

  // What the interviewer or call coach says next. The app falls back to its written questions on any error.
  fastify.post('/next', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        required: ['mode', 'name', 'history'],
        additionalProperties: false,
        properties: {
          mode: { type: 'string', enum: ['interview', 'call'] },
          name: { type: 'string', enum: ['Meera', 'Arjun'] },
          role: { type: 'string', maxLength: 80 },
          round: { type: 'string', maxLength: 40 },
          level: { type: 'string', maxLength: 80 },
          context: { type: 'string', maxLength: 80 },
          theme: { type: 'string', maxLength: 40 },
          useResume: { type: 'boolean' },
          // Only in an interview with a set length: which part it is in, whether that part starts now, and what was asked so far.
          part: { type: 'string', enum: PARTS },
          fresh: { type: 'boolean' },
          asked: { type: 'array', maxItems: 150, items: { type: 'string', maxLength: 300 } },
          history: {
            type: 'array', maxItems: 40,
            items: {
              type: 'object', required: ['from', 'text'], additionalProperties: false,
              properties: { from: { type: 'string', enum: ['ai', 'me'] }, text: { type: 'string', maxLength: 6000 } },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const { useResume, ...setup } = request.body;
    try {
      const resume = useResume && POSTGRES_URL ? await resumeSummary(db, request.user.id) : null;
      const { goal, level } = await setupAnswers(request.user.id);
      return await nextTurn({ ...setup, level: setup.level || LEVEL_WORDS[level], goal, role: setup.role || 'Software Engineer', resume });
    } catch (err) {
      return sendAiError(reply, err);
    }
  });

  // The interviewer's answer to something said in the coding round.
  fastify.post('/coding', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        required: ['name', 'problem', 'lang', 'code', 'history'],
        additionalProperties: false,
        properties: {
          name: { type: 'string', enum: ['Meera', 'Arjun'] },
          problem: { type: 'string', maxLength: 80 },
          lang: { type: 'string', maxLength: 20 },
          code: { type: 'string', maxLength: 50000 },
          tests: { type: 'string', maxLength: 200 },
          history: {
            type: 'array', minItems: 1, maxItems: 60,
            items: {
              type: 'object', required: ['from', 'text'], additionalProperties: false,
              properties: { from: { type: 'string', enum: ['ai', 'me'] }, text: { type: 'string', maxLength: 2000 } },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    try { return await codingReply(request.body); } catch (err) { return sendAiError(reply, err); }
  });

  // Streams the AI reply as server-sent events: `data: {"delta":"..."}` and a final `data: [DONE]`.
  fastify.post('/chat', {
    config: { rateLimit: { max: 40, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        required: ['messages'],
        properties: {
          persona: { type: 'string', maxLength: 60 },
          messages: {
            type: 'array', minItems: 1, maxItems: 40,
            items: { type: 'object', required: ['role', 'content'], properties: { role: { type: 'string' }, content: { type: 'string', maxLength: 2000 } } },
          },
        },
      },
    },
  }, async (request, reply) => {
    let upstream;
    try {
      upstream = await chatStream({ messages: request.body.messages, persona: request.body.persona });
    } catch (err) {
      return sendAiError(reply, err);
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' });
    let buffer = '';
    try {
      for await (const chunk of Readable.fromWeb(upstream.body)) {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const delta = JSON.parse(payload).choices?.[0]?.delta?.content;
            if (delta) raw.write(`data: ${JSON.stringify({ delta })}\n\n`);
          } catch { /* ignore partial frames */ }
        }
      }
    } catch {
      raw.write(`data: ${JSON.stringify({ error: 'stream_interrupted' })}\n\n`);
    }
    raw.write('data: [DONE]\n\n');
    raw.end();
  });
}
