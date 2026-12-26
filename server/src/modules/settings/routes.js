import bcrypt from 'bcrypt';
import * as db from '../../config/db.js';
import { checkGoogle, credentialSchema } from '../auth/google.js';
import { PUBLIC_COLUMNS, isValidEmail, issueToken, passwordProblem } from '../auth/routes.js';

const BCRYPT_ROUNDS = 10;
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
          goal: { type: 'string', enum: ['interviews', 'confidence', 'presenting', 'english'] },
          level: { type: 'string', enum: ['student', 'early', 'experienced', 'lead'] },
          dailyMinutes: { type: 'integer', enum: [5, 10, 15, 20] },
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
    const { rows: [user] } = await db.query(
      `UPDATE users SET "passwordHash" = $2 WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`, [request.user.id, hash]);
    return { ok: true, token: issueToken(fastify, user), user };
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
