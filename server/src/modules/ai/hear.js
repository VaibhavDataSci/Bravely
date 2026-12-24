import { transcribe, AiUnavailableError } from '../../ai/groq.js';
import { analyzeSpeech } from '../../ai/metrics.js';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MIN_AUDIO_BYTES = 2 * 1024;

/** Without this an expired key or a used-up plan looks like "busy" to everyone and leaves no trace. */
export const logAiError = (request, err) => request.log.warn({ status: err.status, detail: err.detail }, 'AI service failed');

export function sendAiError(reply, err) {
  if (err instanceof AiUnavailableError) {
    logAiError(reply.request, err);
    if (err.retryAfter) reply.header('retry-after', err.retryAfter);
    return reply.code(err.status).send({ error: err.message, code: err.status === 429 ? 'ai_busy' : 'ai_unavailable' });
  }
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return reply.code(504).send({ error: 'The AI service took too long. Try again.', code: 'ai_timeout' });
  }
  throw err;
}

/**
 * Reads the uploaded recording and measures it.
 * @returns {Promise<{text: string, metrics: object} | null>} null when an error has already been sent
 */
export async function hear(request, reply) {
  const fail = (status, code, error) => { reply.code(status).send({ error, code }); return null; };
  const file = await request.file({ limits: { fileSize: MAX_AUDIO_BYTES } });
  if (!file) return fail(400, 'no_file', 'Attach an audio file.');
  const buffer = await file.toBuffer();
  if (file.file.truncated) return fail(413, 'too_large', 'That recording is too large.');
  if (buffer.length < MIN_AUDIO_BYTES) return fail(400, 'too_short', 'The recording was too short.');
  try {
    const t = await transcribe({ buffer, filename: file.filename, mimetype: file.mimetype });
    if (t.noSpeechProb > 0.6 || !t.text) return fail(422, 'no_speech', 'We could not hear any speech. Check your microphone and try again.');
    return { text: t.text, metrics: analyzeSpeech(t.text, { durationSec: t.durationSec, words: t.words }) };
  } catch (err) {
    sendAiError(reply, err);
    return null;
  }
}
