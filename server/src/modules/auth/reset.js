import { createHash, randomBytes } from 'node:crypto';
import * as db from '../../config/db.js';
import { APP_URL } from '../../config/env.js';
import { sendMail } from '../../config/mail.js';

const MINUTES = 30;
export const TOKEN = { type: 'string', pattern: '^[\\w-]{43}$' };
const hashOf = (token) => createHash('sha256').update(token).digest('hex');

/** Sends a link if the address has an account. The caller never learns which, and must not wait for this. */
export async function sendReset(email) {
  const { rows: [user] } = await db.query('SELECT id, email FROM users WHERE lower(email) = $1', [email]);
  if (!user) return;
  const token = randomBytes(32).toString('base64url');
  await db.query('DELETE FROM password_resets WHERE "expiresAt" <= now()');
  await db.query('INSERT INTO password_resets ("tokenHash", "userId", "expiresAt") VALUES ($1, $2, now() + make_interval(mins => $3))', [hashOf(token), user.id, MINUTES]);
  await sendMail(user.email, {
    subject: 'Choose a new password',
    lines: [`This link works once, for the next ${MINUTES} minutes.`],
    // After the #, so the token never reaches a server log or another site.
    button: { label: 'Choose a new password', url: `${APP_URL}/auth/reset#${token}` },
    foot: 'If this was not you, ignore this email. Your password stays the same.',
  });
}

export async function resetIsValid(token) {
  const { rowCount } = await db.query('SELECT 1 FROM password_resets WHERE "tokenHash" = $1 AND "expiresAt" > now()', [hashOf(token)]);
  return rowCount > 0;
}

/** Uses the link up and sets the password, in one step. Returns the account, or nothing if the link was just used. */
export async function useReset(token, passwordHash, columns) {
  // Whoever could sign in before is signed out. On an account that already had a password, a linked Google account
  // is unlinked too: it may belong to somebody who signed up with this address before its owner did.
  const { rows: [row] } = await db.query(
    `WITH used AS (DELETE FROM password_resets WHERE "tokenHash" = $1 AND "expiresAt" > now() RETURNING "userId"),
          was AS (SELECT id AS "wasId", "googleId" IS NOT NULL AND "passwordHash" IS NOT NULL AS unlinked FROM users JOIN used ON "userId" = id)
     UPDATE users SET "passwordHash" = $2, "signedOutAt" = $3, "googleId" = CASE WHEN "passwordHash" IS NULL THEN "googleId" END
       FROM was WHERE id = "wasId" RETURNING ${columns}, unlinked`, [hashOf(token), passwordHash, new Date()]);
  if (!row) return null;
  await forgetResets(row.id);
  const { unlinked, ...user } = row;
  return { user, unlinked };
}

/** A link sent earlier must not outlive a new password or a new address. */
export const forgetResets = (userId) => db.query('DELETE FROM password_resets WHERE "userId" = $1', [userId]);

export const tellPasswordChanged = (email, unlinked) => sendMail(email, {
  subject: 'Your password was changed',
  lines: ['Every other device has been signed out.', ...(unlinked ? ['Google sign-in was unlinked. You can link it again in Settings.'] : [])],
  button: { label: 'Not you? Reset it', url: `${APP_URL}/auth?mode=forgot` },
});
