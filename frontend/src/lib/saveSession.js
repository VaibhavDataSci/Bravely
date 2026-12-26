import { api, ApiError } from './api';
import { rememberProgress } from './celebrate';

/** Several questions as one numbered text, in the order they were answered. The server takes 1000 characters. */
export const askedInOrder = (questions) => questions.map((q, i) => `${i + 1}. ${q.slice(0, Math.floor(1000 / questions.length) - 5)}`).join(' ');

/**
 * Has the AI judge what was said, then saves it. Every screen that ends a session uses this, so none can skip the judging.
 * If the AI is unavailable the session is still saved with its measurements, and the report says so.
 */
export async function judgeAndSave({ takes, question, mode, topic }) {
  let judgement = null;
  try {
    ({ judgement = null } = await api('/api/ai/evaluate', { method: 'POST', body: { takes, question, mode } }));
  } catch { /* saved without it */ }
  return saveSession({ takes, judgement, question, mode, topic });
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
