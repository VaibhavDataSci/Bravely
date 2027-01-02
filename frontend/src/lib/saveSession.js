import { api, ApiError } from './api';
import { rememberProgress } from './celebrate';

/** Several questions as one numbered text, in the order they were answered. Only a very long interview has to cut them short. */
export const askedInOrder = (questions) => { const room = Math.min(300, Math.floor(23000 / questions.length) - 5); return questions.map((q, i) => `${i + 1}. ${q.slice(0, room)}`).join(' '); };

/** Has the AI judge some answers. Resolves to its signed note, or null when it could not be reached. */
export async function judge({ takes, question, mode }) {
  try {
    return (await api('/api/ai/evaluate', { method: 'POST', body: { takes, question, mode } })).judgement ?? null;
  } catch {
    return null;
  }
}

/**
 * Has the AI judge what was said, then saves it. Every screen that ends a session uses this, so none can skip the judging.
 * If the AI is unavailable the session is still saved with its measurements, and the report says so.
 */
export async function judgeAndSave({ takes, question, mode, topic, camera }) {
  return saveSession({ camera, takes, judgement: await judge({ takes, question, mode }), question, mode, topic });
}

/**
 * Saves recorded answers as one session and resolves to its id. `takes` are the signed notes from /api/ai/transcribe.
 * If the first try reached the server but its reply got lost, the second one finds the session already there.
 */
export async function saveSession(body) {
  try {
    const { session, progress } = await api('/api/sessions', { method: 'POST', body });
    rememberProgress(progress);
    return session.id;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'already_saved' && err.data?.sessionId) return err.data.sessionId;
    throw err;
  }
}
