import * as db from '../../config/db.js';
import { AI_DAILY_LIMIT } from '../../config/env.js';

/** A valid token is not enough: the account must still be there, and must not have signed this device out since. */
export async function stillSignedIn({ id, iat }) {
  const { rows: [user] } = await db.query(
    'SELECT "signedOutAt" IS NULL OR $2::bigint >= floor(extract(epoch FROM "signedOutAt")) AS ok FROM users WHERE id = $1', [id, iat]);
  return Boolean(user?.ok);
}

/** Counts one AI request for today (UTC). False once the day's allowance is used up. */
export async function spendAi(userId) {
  const { rows: [use] } = await db.query(
    `INSERT INTO ai_use AS u ("userId", day, requests) VALUES ($1, (now() AT TIME ZONE 'UTC')::date, 1)
     ON CONFLICT ("userId") DO UPDATE SET day = excluded.day, requests = CASE WHEN u.day = excluded.day THEN u.requests + 1 ELSE 1 END
     RETURNING requests`, [userId]);
  return use.requests <= AI_DAILY_LIMIT;
}

export const AI_SPENT = { error: "You have used today's AI practice. It starts again tomorrow.", code: 'ai_daily_limit' };
