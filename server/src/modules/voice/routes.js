// The interviewer's voice for lines that are not recorded, such as the AI's live questions.
// voice/server.py makes the sound. Without it, or on any error, the app uses the voice of the browser.
import { VOICE_URL } from '../../config/env.js';

const NOT_NOW = { error: 'This voice is not available.' };

export default async function voiceRoutes(fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.post('/', {
    config: { rateLimit: { max: 40, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object', required: ['person', 'text'], additionalProperties: false,
        properties: { person: { type: 'string', enum: ['meera', 'arjun'] }, text: { type: 'string', minLength: 1, maxLength: 600, pattern: '\\S' } },
      },
    },
  }, async (request, reply) => {
    if (!VOICE_URL) return reply.code(503).send({ ...NOT_NOW, code: 'no_voice' });
    try {
      const res = await fetch(`${VOICE_URL}/say`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request.body), signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`voice service answered ${res.status}`);
      const { mp3, cues } = await res.json();
      if (typeof mp3 !== 'string' || !Array.isArray(cues)) throw new Error('voice service sent something else');
      return { mp3, cues };
    } catch (err) {
      request.log.warn({ reason: err.message }, 'no voice for a line');
      return reply.code(502).send(NOT_NOW);
    }
  });
}
