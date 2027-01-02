import bcrypt from 'bcrypt';
import * as db from '../../config/db.js';
import { AIMS, LEVEL_WORDS } from '../../ai/interviewer.js';
import { checkGoogle, credentialSchema } from '../auth/google.js';
import { forgetResets, tellPasswordChanged } from '../auth/reset.js';
import { PUBLIC_COLUMNS, isValidEmail, issueToken, passwordProblem } from '../auth/routes.js';

const BCRYPT_ROUNDS = 10;
const GOALS = Object.keys(AIMS);
const LEVELS = Object.keys(LEVEL_WORDS);
// Password changes and deletion are sensitive, so they get a tighter limit than the global one.
const sensitive = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

const passwordSchema = { type: 'string', maxLength: 200 };

const wrongPassword = (reply, field = 'currentPassword') => reply.code(400).send({
  error: field === 'password' ? 'Password is incorrect' : 'Your current password is incorrect',
  code: 'wrong_password',
  fields: { [field]: 'Incorrect password' },
});

async function passwordMatches(userId, password) {
  const { rows: [row] } = await db.query('SELECT "passwordHash" FROM users WHERE id = $1', [userId]);
  return Boolean(row?.passwordHash) && bcrypt.compare(password, row.passwordHash);
}

// A sensitive change is proved with a fresh Google credential for the linked account, or else the password.
// Sends the refusal itself and returns false when the proof does not hold.
async function proven(request, reply, password, field) {
  const { credential } = request.body;
  if (credential === undefined) {
    if (await passwordMatches(request.user.id, password)) return true;
    wrongPassword(reply, field);
    return false;
  }
  const { claims, failure } = await checkGoogle(credential, { fresh: true, log: request.log });
  if (failure) {
    reply.code(failure.status).send(failure.body);
    return false;
  }
  const { rows } = await db.query('SELECT 1 FROM users WHERE id = $1 AND "googleId" = $2', [request.user.id, claims.sub]);
  if (rows.length) return true;
  reply.code(400).send({ error: 'That Google account is not linked to this account', code: 'wrong_google_account' });
  return false;
}

export default async function settingsRoutes(fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  // Onboarding answers and the first-visit intro. Only the keys that are sent change.
  fastify.patch('/preferences', {
    schema: {
      body: {
        type: 'object',
        minProperties: 1,
        additionalProperties: false,
        properties: {
          goal: { type: ['string', 'null'], enum: [...GOALS, null] },
          level: { type: ['string', 'null'], enum: [...LEVELS, null] },
          dailyMinutes: { type: 'integer', enum: [5, 10, 15, 20] },
          // Where somebody left setup, so they can finish it on any device.
          setupStep: { type: ['string', 'null'], enum: ['goal', 'level', 'daily', 'mic', null] },
          onboarded: { type: 'boolean' },
          introSeen: { type: 'boolean' },
        },
      },
    },
  }, async (request, reply) => {
    const { rows: [user] } = await db.query(
      `UPDATE users SET preferences = coalesce(preferences, '{}'::jsonb) || $2::jsonb WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`,
      [request.user.id, JSON.stringify(request.body)]);
    if (!user) return reply.code(401).send({ error: 'Account not found', code: 'unauthenticated' });
    return { user };
  });

  fastify.patch('/profile', {
    schema: {
      body: {
        type: 'object',
        required: ['name'],
        additionalProperties: false,
        properties: { name: { type: 'string', minLength: 1, maxLength: 80 } },
      },
    },
  }, async (request, reply) => {
    const name = request.body.name.trim();
    if (!name) return reply.code(400).send({ error: 'Enter your name', code: 'validation_error', fields: { name: 'Enter your name' } });
    const { rows: [user] } = await db.query(`UPDATE users SET name = $2 WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`, [request.user.id, name]);
    if (!user) return reply.code(401).send({ error: 'Account not found', code: 'unauthenticated' });
    return { user };
  });

  fastify.post('/google', {
    ...sensitive,
    schema: {
      body: {
        type: 'object',
        required: ['credential', 'password'],
        additionalProperties: false,
        properties: { credential: credentialSchema, password: passwordSchema },
      },
    },
  }, async (request, reply) => {
    const { credential, password } = request.body;
    if (!(await passwordMatches(request.user.id, password))) return wrongPassword(reply, 'password');
    const { claims, failure } = await checkGoogle(credential, { log: request.log });
    if (failure) return reply.code(failure.status).send(failure.body);
    try {
      const { rows: [user] } = await db.query(`UPDATE users SET "googleId" = $2 WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`, [request.user.id, claims.sub]);
      return { user };
    } catch (err) {
      if (err.code !== '23505') throw err;
      return reply.code(409).send({ error: 'That Google account is already linked to another account', code: 'google_in_use' });
    }
  });

  fastify.post('/email', {
    ...sensitive,
    schema: {
      body: {
        type: 'object',
        required: ['email'],
        additionalProperties: false,
        properties: { email: { type: 'string', maxLength: 320 }, currentPassword: passwordSchema, credential: credentialSchema },
        anyOf: [{ required: ['currentPassword'] }, { required: ['credential'] }],
      },
    },
  }, async (request, reply) => {
    if (!isValidEmail(request.body.email)) {
      return reply.code(400).send({ error: 'Please correct the highlighted fields', code: 'validation_error', fields: { email: 'Enter a valid email address' } });
    }
    if (!(await proven(request, reply, request.body.currentPassword, 'currentPassword'))) return reply;

    try {
      const { rows: [user] } = await db.query(`UPDATE users SET email = $2 WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`,
        [request.user.id, request.body.email.trim().toLowerCase()]);
      await forgetResets(user.id);
      // The token carries the email, so the old one is replaced.
      return { token: issueToken(fastify, user), user };
    } catch (err) {
      if (err.code !== '23505') throw err;
      const taken = 'An account with this email already exists';
      return reply.code(409).send({ error: taken, code: 'email_taken', fields: { email: taken } });
    }
  });

  fastify.post('/password', {
    ...sensitive,
    schema: {
      body: {
        type: 'object',
        required: ['newPassword'],
        additionalProperties: false,
        properties: { currentPassword: passwordSchema, credential: credentialSchema, newPassword: passwordSchema },
        anyOf: [{ required: ['currentPassword'] }, { required: ['credential'] }],
      },
    },
  }, async (request, reply) => {
    const { currentPassword, newPassword } = request.body;
    const problem = passwordProblem(newPassword);
    if (problem) return reply.code(400).send({ error: 'Please correct the highlighted fields', code: 'validation_error', fields: { newPassword: problem } });
    if (!(await proven(request, reply, currentPassword, 'currentPassword'))) return reply;

    const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    // Whoever knew the old password is signed out everywhere; this device gets a new sign-in.
    // This server's clock is used because it also dates the token.
    const { rows: [user] } = await db.query(
      `UPDATE users SET "passwordHash" = $2, "signedOutAt" = $3 WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`, [request.user.id, hash, new Date()]);
    await forgetResets(user.id);
    tellPasswordChanged(user.email).catch((err) => request.log.error({ err }, 'could not send a password notice'));
    return { ok: true, token: issueToken(fastify, user), user };
  });

  fastify.post('/sign-out-others', sensitive, async (request) => {
    const { rows: [user] } = await db.query(`UPDATE users SET "signedOutAt" = $2 WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`, [request.user.id, new Date()]);
    return { token: issueToken(fastify, user), user };
  });

  // The person's own account, answers, scores and resume. Friends, duels and blocks involve other people, so they stay out.
  fastify.get('/export', sensitive, async (request, reply) => {
    const id = [request.user.id];
    const [account, sessions, rounds, resume, lines, xp] = await Promise.all([
      db.query('SELECT email, name, role, preferences, streak, xp, buddy, "friendCode", "createdAt" FROM users WHERE id = $1', id),
      db.query('SELECT mode, topic, question, transcript, "durationSec", metrics, fluency, feedback, minutes, sections, camera, score, xp, "createdAt" FROM sessions WHERE "userId" = $1 ORDER BY "createdAt"', id),
      db.query('SELECT problems, solved, total, "durationSec", xp, "createdAt" FROM coding_rounds WHERE "userId" = $1 ORDER BY "createdAt"', id),
      db.query('SELECT filename, text, skills, "updatedAt" FROM resumes WHERE "userId" = $1', id),
      db.query('SELECT sheet, place, met, measures, line, "createdAt" FROM answer_lines WHERE "userId" = $1 AND line IS NOT NULL ORDER BY sheet, place', id),
      db.query('SELECT amount, source, "createdAt" FROM xp_events WHERE "userId" = $1 ORDER BY id', id),
    ]);
    return reply.header('cache-control', 'no-store').send({
      exportedAt: new Date().toISOString(),
      account: account.rows[0], sessions: sessions.rows, codingRounds: rounds.rows, resume: resume.rows[0] ?? null, xp: xp.rows, answerLines: lines.rows,
    });
  });

  // Permanently removes the account; sessions go with it through ON DELETE CASCADE.
  fastify.delete('/account', {
    ...sensitive,
    schema: {
      body: {
        type: 'object',
        additionalProperties: false,
        properties: { password: passwordSchema, credential: credentialSchema },
        anyOf: [{ required: ['password'] }, { required: ['credential'] }],
      },
    },
  }, async (request, reply) => {
    if (!(await proven(request, reply, request.body.password, 'password'))) return reply;
    await db.query('DELETE FROM users WHERE id = $1', [request.user.id]);
    return { ok: true };
  });
}
