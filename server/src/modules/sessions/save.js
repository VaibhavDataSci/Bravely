import { analyzeSpeech } from '../../ai/metrics.js';
import { scoreSpeech } from '../../ai/scoring.js';
import { readReceipt, textHash } from '../../ai/receipts.js';
import { xpForSession } from './progress.js';
import { award } from './award.js';
import { wholeFeedback } from './sections.js';

export const LIST_COLUMNS = 'id, mode, topic, question, "durationSec", score, xp, degraded, "createdAt"';

/** Raised when a recording was already saved, for example by a second press of Save. Carries the first session's id. */
export class AlreadySavedError extends Error {
  constructor(sessionId) { super('Already saved'); this.sessionId = sessionId; }
}

/**
 * Saves one practice session from genuine takes. Call inside a transaction.
 * Score, pauses and speaking time come from the signed takes, never from the browser.
 */
export async function savePractice(client, userId, { spoken, judgement, mode, topic, question, minutes, sections, camera, zone }) {
  const judged = readReceipt('judgement', userId, judgement);
  // A judgement only counts for the exact words and question it was made about.
  const feedback = sections ? wholeFeedback(sections)
    : judged && judged.text === textHash(spoken.transcript) && judged.question === (question || null) ? judged.feedback : null;
  const metrics = analyzeSpeech(spoken.transcript, { spoken });
  const fluency = scoreSpeech(metrics, {
    structure: feedback?.structure,
    relevance: question ? feedback?.relevance : null,
    evidenceVerified: feedback?.evidenceVerified,
  });
  const durationSec = Math.round(spoken.spokenSec);
  const xp = xpForSession({ score: fluency.score, durationSec });

  const progress = await award(client, userId, xp, mode, { zone });
  if (!progress) return null;
  const { rows: [session] } = await client.query(
    `INSERT INTO sessions ("userId", mode, topic, question, transcript, "durationSec", metrics, fluency, feedback, degraded, score, xp, minutes, sections, camera)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING ${LIST_COLUMNS}`,
    [userId, mode, topic ?? null, question ?? null, spoken.transcript, durationSec, metrics, fluency, feedback, !feedback, fluency.score, xp, minutes ?? null, sections ? JSON.stringify(sections) : null, camera ? JSON.stringify(camera) : null]
  );
  for (const id of spoken.ids) {
    const { rowCount } = await client.query('INSERT INTO used_takes (id, "userId", "sessionId") VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, userId, session.id]);
    if (!rowCount) {
      const { rows: [first] } = await client.query('SELECT "sessionId" FROM used_takes WHERE id = $1', [id]);
      throw new AlreadySavedError(first?.sessionId);
    }
  }
  return { session: { ...session, metrics, fluency, feedback }, progress };
}
