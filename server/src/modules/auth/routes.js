import bcrypt from 'bcrypt';
import * as db from '../../config/db.js';
import { GOOGLE_CLIENT_ID, JWT_EXPIRES_IN } from '../../config/env.js';
import { checkGoogle, credentialSchema } from './google.js';

const BCRYPT_ROUNDS = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The only columns a browser may see; settings uses the same list.
export const PUBLIC_COLUMNS = 'id, email, name, role, plan, streak, xp, preferences, "photoURL", "createdAt", buddy, '
  + '"passwordHash" IS NOT NULL AS "hasPassword", "googleId" IS NOT NULL AS "hasGoogle"';

// Compared against when the email is unknown so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

// Many people can share one address, so it gets room. Guessing one person's password does not.
const authRateLimit = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };
const TRIES_PER_ACCOUNT = 10;

export const isValidEmail = (email) => typeof email === 'string' && EMAIL_RE.test(email.trim()) && email.length <= 254;

export const issueToken = (fastify, user) =>
  fastify.jwt.sign(
    { id: user.id, role: user.role, email: user.email },
    { expiresIn: JWT_EXPIRES_IN }
  );

/** Why a new password cannot be used, or null. bcrypt only reads the first 72 bytes, so longer ones are rejected, not silently cut. */
export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters';
  return Buffer.byteLength(password) > 72 ? 'Password must be at most 72 bytes' : null;
}

function validateCredentials({ email, password }) {
  const fields = {};
  if (!isValidEmail(email)) fields.email = 'Enter a valid email address';
  const problem = passwordProblem(password);
  if (problem) fields.password = problem;
  return fields;
}

function validationError(reply, fields) {
  return reply.code(400).send({ error: 'Please correct the highlighted fields', fields });
}

export default async function authRoutes(fastify) {
  fastify.get('/config', async () => ({ googleClientId: GOOGLE_CLIENT_ID || null }));

  const findByGoogleId = async (sub) => {
    const { rows: [user] } = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE "googleId" = $1`, [sub]);
    return user;
  };

  fastify.post('/google', {
    ...authRateLimit,
    schema: { body: { type: 'object', required: ['credential'], properties: { credential: credentialSchema } } },
  }, async (request, reply) => {
    const { claims, failure } = await checkGoogle(request.body.credential, { log: request.log });
    if (failure) return reply.code(failure.status).send(failure.body);

    const linked = await findByGoogleId(claims.sub);
    if (linked) return { token: issueToken(fastify, linked), user: linked };

    if (claims.email_verified !== true || !isValidEmail(claims.email)) {
      return reply.code(400).send({ error: 'Google has not verified this email address', code: 'email_unverified' });
    }
    const email = claims.email.trim().toLowerCase();
    const name = (typeof claims.name === 'string' && claims.name.trim().slice(0, 80)) || email.split('@')[0].slice(0, 80);

    try {
      const { rows: [user] } = await db.query(
        `INSERT INTO users (email, name, "googleId") VALUES ($1, $2, $3) RETURNING ${PUBLIC_COLUMNS}`,
        [email, name, claims.sub]
      );
      return reply.code(201).send({ token: issueToken(fastify, user), user });
    } catch (err) {
      if (err.code !== '23505') throw err;
      // Either a second first sign-in got there before us, or the address belongs to another account.
      const user = await findByGoogleId(claims.sub);
      if (user) return { token: issueToken(fastify, user), user };
      // Never linked automatically: signup does not verify emails, so someone else could have registered it.
      return reply.code(409).send({
        error: 'An account with this email already exists. Sign in with your password, then link Google in Settings.',
        code: 'link_required',
      });
    }
  });

  fastify.post('/signup', authRateLimit, async (request, reply) => {
    const body = request.body ?? {};
    const fields = validateCredentials(body);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) fields.name = 'Enter your name';
    else if (name.length > 80) fields.name = 'Name must be at most 80 characters';
    if (Object.keys(fields).length) return validationError(reply, fields);

    const email = body.email.trim().toLowerCase();

    try {
      const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
      const result = await db.query(
        `INSERT INTO users (email, name, "passwordHash") VALUES ($1, $2, $3)
         RETURNING ${PUBLIC_COLUMNS}`,
        [email, name, passwordHash]
      );
      const user = result.rows[0];
      return reply.code(201).send({ token: issueToken(fastify, user), user });
    } catch (err) {
      if (err.code === '23505') {
        return reply.code(409).send({
          error: 'An account with this email already exists',
          fields: { email: 'An account with this email already exists' },
        });
      }
      request.log.error(err);
      return reply.code(500).send({ error: 'Something went wrong. Please try again.' });
    }
  });

  const triesFor = fastify.createRateLimit({
    max: TRIES_PER_ACCOUNT,
    timeWindow: '1 minute',
    keyGenerator: (request) => `login:${request.ip}:${String(request.body?.email ?? '').trim().toLowerCase().slice(0, 254)}`,
  });

  fastify.post('/login', authRateLimit, async (request, reply) => {
    const tries = await triesFor(request);
    if (!tries.isAllowed && tries.isExceeded) {
      return reply.code(429).header('retry-after', tries.ttlInSeconds)
        .send({ error: 'Too many tries. Wait a minute, then try again.', code: 'rate_limited' });
    }
    const body = request.body ?? {};
    if (typeof body.email !== 'string' || !body.email.trim() || typeof body.password !== 'string' || !body.password) {
      return validationError(reply, {
        ...(!body.email ? { email: 'Enter your email address' } : {}),
        ...(!body.password ? { password: 'Enter your password' } : {}),
      });
    }

    try {
      const result = await db.query(
        `SELECT ${PUBLIC_COLUMNS}, "passwordHash" FROM users WHERE lower(email) = $1`,
        [body.email.trim().toLowerCase()]
      );
      const row = result.rows[0];
      const match = await bcrypt.compare(body.password, row?.passwordHash ?? DUMMY_HASH);
      if (!row || !row.passwordHash || !match) {
        return reply.code(401).send({ error: 'Incorrect email or password' });
      }

      const { passwordHash: _omit, ...user } = row;
      return { token: issueToken(fastify, user), user };
    } catch (err) {
      request.log.error(err);
      return reply.code(500).send({ error: 'Something went wrong. Please try again.' });
    }
  });

  fastify.get('/me', { onRequest: [fastify.authenticate] }, async (request, reply) => {
    try {
      const result = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [request.user.id]);
      if (!result.rows.length) {
        return reply.code(401).send({ error: 'Authentication required', code: 'unauthenticated' });
      }
      return { user: result.rows[0] };
    } catch (err) {
      request.log.error(err);
      return reply.code(500).send({ error: 'Something went wrong. Please try again.' });
    }
  });
}
