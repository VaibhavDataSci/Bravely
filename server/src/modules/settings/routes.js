import bcrypt from 'bcrypt';
import * as db from '../../config/db.js';

const BCRYPT_ROUNDS = 10;
const PUBLIC_COLUMNS = 'id, email, name, role, plan, streak, xp, preferences, "photoURL", "createdAt"';
// Password changes and deletion are sensitive, so they get a tighter limit than the global one.
const sensitive = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

const wrongPassword = (reply) => reply.code(400).send({
  error: 'Your current password is incorrect',
  code: 'wrong_password',
  fields: { currentPassword: 'Incorrect password' },
});

async function passwordMatches(userId, password) {
  const { rows: [row] } = await db.query('SELECT "passwordHash" FROM users WHERE id = $1', [userId]);
  return Boolean(row?.passwordHash) && bcrypt.compare(password, row.passwordHash);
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

  fastify.post('/password', {
    ...sensitive,
    schema: {
      body: {
        type: 'object',
        required: ['currentPassword', 'newPassword'],
        additionalProperties: false,
        properties: { currentPassword: { type: 'string', maxLength: 200 }, newPassword: { type: 'string', maxLength: 200 } },
      },
    },
  }, async (request, reply) => {
    const { currentPassword, newPassword } = request.body;
    // Same rules as signup: bcrypt reads only the first 72 bytes, so longer passwords are rejected.
    if (newPassword.length < 8) return reply.code(400).send({ error: 'Please correct the highlighted fields', code: 'validation_error', fields: { newPassword: 'Password must be at least 8 characters' } });
    if (Buffer.byteLength(newPassword) > 72) return reply.code(400).send({ error: 'Please correct the highlighted fields', code: 'validation_error', fields: { newPassword: 'Password must be at most 72 bytes' } });
    if (!(await passwordMatches(request.user.id, currentPassword))) return wrongPassword(reply);

    const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await db.query('UPDATE users SET "passwordHash" = $2 WHERE id = $1', [request.user.id, hash]);
    return { ok: true };
  });

  // Permanently removes the account; sessions go with it through ON DELETE CASCADE.
  fastify.delete('/account', {
    ...sensitive,
    schema: {
      body: {
        type: 'object',
        required: ['password'],
        additionalProperties: false,
        properties: { password: { type: 'string', maxLength: 200 } },
      },
    },
  }, async (request, reply) => {
    if (!(await passwordMatches(request.user.id, request.body.password))) {
      return reply.code(400).send({ error: 'Password is incorrect', code: 'wrong_password', fields: { password: 'Incorrect password' } });
    }
    await db.query('DELETE FROM users WHERE id = $1', [request.user.id]);
    return { ok: true };
  });
}
