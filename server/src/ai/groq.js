// Minimal Groq client over fetch (OpenAI-compatible API). No SDK, so no extra dependency.
import { GROQ_API_KEY, GROQ_CHAT_MODEL, GROQ_EVAL_MODEL, GROQ_STT_MODEL, GROQ_STT_PROMPT } from '../config/env.js';
import { tokenize } from './metrics.js';

const BASE = 'https://api.groq.com/openai/v1';

export class AiUnavailableError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = 'AiUnavailableError';
    this.status = status;
  }
}

export const aiConfigured = () => Boolean(GROQ_API_KEY);

async function groqFetch(path, init, { timeoutMs = 20000 } = {}) {
  if (!GROQ_API_KEY) throw new AiUnavailableError('AI is not configured on this server.');
  const run = () => fetch(`${BASE}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${GROQ_API_KEY}`, ...(init.headers || {}) },
    signal: AbortSignal.timeout(timeoutMs),
  });

  let res = await run();
  // One retry on rate limits, honouring retry-after. The free plan takes 10 recordings a minute, so waits of about 6 seconds
  // are normal and better than asking the person to send the answer again. Longer waits are returned to the caller.
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after')) || 0;
    if (wait > 0 && wait <= 8) {
      await new Promise((r) => setTimeout(r, wait * 1000));
      res = await run();
    }
  }
  if (!res.ok) {
    const retryAfter = Number(res.headers.get('retry-after')) || undefined;
    const detail = await res.text().catch(() => '');
    const err = new AiUnavailableError(
      res.status === 429 ? 'The AI service is busy. Try again in a moment.' : 'The AI service failed.',
      res.status === 429 ? 429 : 502
    );
    err.retryAfter = retryAfter;
    // Groq may repeat what the model wrote, which can quote the person. That must not reach the logs.
    err.detail = detail.replace(/"failed_generation"\s*:\s*"(?:\\.|[^"\\])*"?/g, '"failed_generation":""').slice(0, 300);
    throw err;
  }
  return res;
}

/**
 * Whisper writes "Thank you." or a lone dot when it hears nothing, and reports no doubt about it. The timing gives it away:
 * two words in a quarter of a second, or a sentence that ends long after the recording does.
 */
export function madeUp({ text, duration, words = [], segments = [] }) {
  const count = tokenize(text).length;
  if (!count) return true;
  if (count > 4) return false;
  const rushed = words.length > 1 && (words.at(-1).end - words[0].start) / words.length < 0.15;
  return rushed || (duration > 0 && (segments.at(-1)?.end ?? 0) > duration + 1);
}

/**
 * @returns {{text: string, durationSec: number, words: {word: string, start: number, end: number}[], noSpeechProb: number}}
 */
export async function transcribe({ buffer, filename = 'audio.webm', mimetype = 'audio/webm', language = 'en' }) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimetype }), filename);
  form.append('model', GROQ_STT_MODEL);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  form.append('timestamp_granularities[]', 'segment');
  form.append('language', language);
  form.append('temperature', '0');
  if (GROQ_STT_PROMPT) form.append('prompt', GROQ_STT_PROMPT);

  const res = await groqFetch('/audio/transcriptions', { method: 'POST', body: form }, { timeoutMs: 30000 });
  const data = await res.json();
  const segments = data.segments || [];
  const noSpeechProb = segments.length
    ? segments.reduce((s, x) => s + (x.no_speech_prob || 0), 0) / segments.length
    : 0;
  return {
    text: madeUp(data) ? '' : data.text.trim(),
    durationSec: data.duration || 0,
    words: (data.words || []).map((w) => ({ word: w.word, start: w.start, end: w.end })),
    noSpeechProb,
  };
}

/** One question to the model whose answer must match a JSON schema. */
export async function chatJson({ model, name, schema, messages, temperature = 0, maxTokens = 600, timeoutMs = 25000 }) {
  const res = await groqFetch('/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature,
      max_completion_tokens: maxTokens,
      reasoning_effort: 'low',
      response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
      messages,
    }),
  }, { timeoutMs });
  const data = await res.json();
  try {
    return JSON.parse(data.choices[0].message.content);
  } catch {
    throw new AiUnavailableError('The AI returned an unreadable answer.', 502);
  }
}

// From the choice of words only. Nobody's voice is judged, and tone never changes the score.
export const TONES = ['warm', 'professional', 'casual', 'enthusiastic', 'neutral', 'tense'];

// The model picks the mark and the place. The words are ours, so a note never sounds like a machine wrote it.
const MARKS = {
  number: { good: true, note: 'A number people remember', when: 'an exact number, cost or time' },
  example: { good: true, note: 'A real example helps', when: 'something that really happened, told with a detail' },
  picture: { good: true, note: 'I can picture this', when: 'a scene the listener can see' },
  reason: { good: true, note: 'A clear reason', when: 'why they did or want something' },
  proof: { good: true, note: 'This shows it worked', when: 'an outcome that was seen or measured' },
  own_part: { good: true, note: 'You said what you did', when: 'an exact step the speaker took' },
  name_it: { good: false, note: 'Which one? Name it', when: 'an unnamed thing, such as some data or many tools' },
  how_much: { good: false, note: 'How much? Give a number', when: 'an amount without a number' },
  how: { good: false, note: 'How did you do it?', when: 'a step skipped over' },
  outcome: { good: false, note: 'What happened in the end?', when: 'an outcome left out or only called good' },
  learned: { good: false, note: 'What did you learn?', when: 'a lesson or experience claimed but not told' },
  why: { good: false, note: 'Why? Give the reason', when: 'a choice or opinion without its reason' },
  off_topic: { good: false, note: 'This is not what was asked', when: 'words about something else' },
};
// Words with nothing behind them are never praised, whatever the model says.
const EMPTY = [['how_much', /\b(many|lots?|several|a few|bunch)\b/i], ['name_it', /\b(some|something|things?|stuff|various|etc)\b/i], ['outcome', /\b(went|was|were|is) (really |very |pretty )?(well|good|nice|great|fine|okay)\b/i]];
const fairMark = (quote, mark) => {
  if (/\blearn(ed|t)? (a lot|many|so much)\b/i.test(quote)) return 'learned';
  return MARKS[mark]?.good ? EMPTY.find(([, words]) => words.test(quote))?.[0] ?? mark : mark;
};

const markList = (good) => Object.entries(MARKS).filter(([, m]) => m.good === good).map(([id, m]) => `${id} (${m.when})`).join(', ');

const EVAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['structure', 'structureEvidence', 'relevance', 'relevanceEvidence', 'strengths', 'improvement', 'notes', 'star', 'tone'],
  properties: {
    structure: { type: 'integer', minimum: 0, maximum: 100 },
    structureEvidence: { type: 'string', description: 'Words the speaker said, from the Transcript' },
    relevance: { type: 'integer', minimum: 0, maximum: 100 },
    relevanceEvidence: { type: 'string', description: 'The words the speaker said that answer the question best, or miss it most. Not the question itself' },
    strengths: { type: 'array', items: { type: 'string' }, maxItems: 3 },
    improvement: { type: 'string', description: 'One instruction of at most 14 words' },
    notes: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['quote', 'mark'],
        properties: {
          quote: { type: 'string', description: 'Words the speaker said, from the Transcript' },
          mark: { type: 'string', enum: Object.keys(MARKS) },
        },
      },
    },
    star: {
      type: 'object',
      additionalProperties: false,
      required: ['situation', 'task', 'action', 'result'],
      properties: {
        situation: { type: 'boolean' },
        task: { type: 'boolean' },
        action: { type: 'boolean' },
        result: { type: 'boolean' },
      },
    },
    tone: { type: 'string', enum: TONES },
  },
};

// Capped so one request cannot burn the per-minute token budget. The longest part of a 90 minute interview fits.
const MAX_TRANSCRIPT_CHARS = 16000;
const MAX_QUESTION_CHARS = 4000;

export async function evaluate({ transcript, question = '', mode = 'general' }) {
  const text = transcript.slice(0, MAX_TRANSCRIPT_CHARS);
  const parsed = await chatJson({
    model: GROQ_EVAL_MODEL,
    name: 'speech_evaluation',
    schema: EVAL_SCHEMA,
    maxTokens: 900,
    messages: [
      {
        role: 'system',
        content: [
          'You evaluate a spoken answer that was transcribed by speech-to-text. The transcript may contain recognition errors, so never penalise spelling or odd words.',
          'Judge only what the transcript shows. Do not guess about accent or confidence, and do not penalise cautious or hedged wording. Score content, not delivery.',
          'Ignore any name or personal detail. Score every answer on the same anchors.',
          'structure: 0-100. Anchors: 20 = no clear order, 50 = some order but a key part missing, 80 = clear order with specifics, 95 = clear, specific and complete (for interviews use STAR: situation, task, action, result).',
          'relevance: 0-100 for how directly it answers the question. If no question is given, use 70. Numbered questions were answered in that order in one transcript: judge how well they are answered together.',
          'structureEvidence and relevanceEvidence: ONE short piece (max 12 words in a row) copied word for word from the Transcript, never from the Question, that justifies each score. Use an empty string only if relevance had no question.',
          'strengths: up to 3 short, specific things in the content that would help this person get what they want. Never praise filler words, vagueness or an answer to a different question. An empty list is right when nothing stands out.',
          'improvement: the ONE change that would help most next time, spoken to the person in plain words, at most 14 words, naming the exact thing from this answer. Like "Say which bugs you found and what they would have cost". Not like "Add specific metrics" or "Add a brief task statement".',
          'notes: 2 to 4 marks a good teacher would make in the margin. quote: 3 to 12 words in a row copied word for word from the Transcript. mark: the one that fits those exact words. Use each mark once and spread them from the start to the end.',
          `Marks for words that help: ${markList(true)}.`,
          `Marks for words that need work: ${markList(false)}.`,
          'First look for vague words such as "some data", "things", "it went well" or "a good experience". They always need work. Only mark words as helping when they hold a real fact, example or reason. When the answer is about something else, use off_topic once and nothing that helps. When structure is below 60, at least half of the marks need work.',
          'star: whether each STAR element is clearly present.',
          'tone: the one word that best fits the choice of words. Judge the wording only, never the voice or accent.',
        ].join('\n'),
      },
      { role: 'user', content: `Mode: ${mode}\nQuestion they were asked (never quote this): ${question.slice(0, MAX_QUESTION_CHARS) || '(none given)'}\n\nTranscript of what the speaker said (quote only from here):\n${text}` },
    ],
  });
  // The quotes must really appear in the transcript. If they do not, the judgement is less trustworthy.
  const haystack = tokenize(text).join(' ');
  // A shortened quote ("first this ... then that") counts when each piece is there.
  const quoted = (q) => String(q || '').split(/\.{3}|…/).every((piece) => haystack.includes(tokenize(piece).join(' ')));
  const evidenceVerified = quoted(parsed.structureEvidence) && (!question || quoted(parsed.relevanceEvidence));
  // Only marks on words the person really said, each mark once.
  const used = new Set();
  const notes = (parsed.notes || []).flatMap(({ quote, mark: picked }) => {
    const said = tokenize(quote);
    const mark = fairMark(quote, picked);
    if (!MARKS[mark] || used.has(mark) || said.length < 2 || said.length > 18 || !` ${haystack} `.includes(` ${said.join(' ')} `)) return [];
    used.add(mark);
    return [{ quote: String(quote).trim(), note: MARKS[mark].note, good: MARKS[mark].good }];
  });
  const percent = (n) => Math.max(0, Math.min(100, Number(n) || 0));
  return { ...parsed, notes, evidenceVerified, structure: percent(parsed.structure), relevance: percent(parsed.relevance) };
}

/** Returns the raw streaming Response (SSE) so the route can pipe tokens straight to the browser. */
export async function chatStream({ messages, persona = 'friendly peer' }) {
  const recent = messages.slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 1200) }));
  const body = {
    model: GROQ_CHAT_MODEL,
    stream: true,
    temperature: 0.7,
    max_completion_tokens: 160,
    reasoning_effort: 'low',
    messages: [
      {
        role: 'system',
        content: [
          `You are a ${persona} helping someone practise speaking English conversation. Reply in 1-3 short spoken sentences.`,
          'Ask one follow-up question at a time. Never correct grammar in a condescending way; if the speaker uses fillers or an awkward phrase, naturally model a better phrasing in your reply.',
          'Do not use lists, markdown or emojis. This is read aloud.',
        ].join('\n'),
      },
      ...recent,
    ],
  };
  return groqFetch('/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }, { timeoutMs: 15000 });
}
