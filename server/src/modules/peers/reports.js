import { query } from '../../config/db.js';
import { APP_URL, REPORTS_EMAIL } from '../../config/env.js';
import { sendMail } from '../../config/mail.js';

export const REASONS = { sexual: 'Nudity or sexual', abuse: 'Abuse or threats', minor: 'Looks under 18', spam: 'Spam or selling', other: 'Something else' };

// This many different people in this many days, and a person stops meeting strangers until somebody has looked.
const PEOPLE = 3;
const DAYS = 30;

/** True for somebody who may not meet strangers: checked and paused, or reported by several people and not checked yet. */
export async function isPaused(userId) {
  const { rows: [user] } = await query(
    `SELECT u."strangersOff" OR (SELECT count(DISTINCT r.reporter) FROM people_reports r
        WHERE r.reported = u.id AND r.outcome IS NULL AND r."createdAt" > now() - make_interval(days => $2)) >= $3 AS paused
       FROM users u WHERE u.id = $1`, [userId, DAYS, PEOPLE]);
  return Boolean(user?.paused);
}

export async function saveReport({ reporter, reported, roomId, reason, note = '' }) {
  // Read later in a terminal, so nothing but plain text is kept.
  const text = note.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim();
  const { rows: [{ id }] } = await query(
    `INSERT INTO people_reports (reporter, reported, "roomId", reason, note) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (reporter, reported, "roomId") DO UPDATE SET reason = excluded.reason, note = excluded.note RETURNING id`,
    [reporter, reported, roomId, reason, text]);
  return id;
}

export async function tellModerator(id, reason) {
  if (!REPORTS_EMAIL) return;
  await sendMail(REPORTS_EMAIL, { subject: `Report ${id}: ${REASONS[reason]}`, lines: ['Somebody was reported. To read it, run "npm run reports" on the server.', APP_URL] });
}
