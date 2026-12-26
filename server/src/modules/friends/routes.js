import * as db from '../../config/db.js';
import { dayKey, zoneOf } from '../sessions/days.js';
import { activeStreak, practisedToday } from '../sessions/progress.js';
import { weekOf } from '../play/league.js';
import { CODE_RE, newFriendCode, person } from '../play/people.js';

const MAX_FRIENDS = 100;
const byId = { schema: { params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } };
const pair = (a, b) => (a < b ? [a, b] : [b, a]);

/** True only when both people said yes. */
export async function areFriends(client, a, b) {
  const { rowCount } = await client.query('SELECT 1 FROM friendships WHERE "userA" = $1 AND "userB" = $2 AND accepted', pair(a, b));
  return rowCount > 0;
}

/** Made the first time it is needed. A clash with somebody else's code simply tries again. */
async function friendCode(userId) {
  for (let i = 0; i < 5; i += 1) {
    try {
      const { rows: [u] } = await db.query('UPDATE users SET "friendCode" = coalesce("friendCode", $2) WHERE id = $1 RETURNING "friendCode"', [userId, newFriendCode()]);
      return u?.friendCode ?? null;
    } catch (err) {
      if (err.code !== '23505') throw err;
    }
  }
  throw new Error('Could not make a friend code');
}

export default async function friendRoutes(fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/', async (request) => {
    const me = request.user.id;
    const [code, { rows }] = await Promise.all([
      friendCode(me),
      db.query(
        `SELECT u.id, u.name, u.buddy, u.streak, f.accepted, f."requestedBy",
                EXISTS (SELECT 1 FROM nudges n WHERE n."fromUser" = $1 AND n."toUser" = u.id AND n.day = $3) AS nudged,
                (SELECT coalesce(sum(amount), 0)::int FROM xp_events x
                  WHERE x."userId" = u.id AND x."createdAt" >= $2::date::timestamp AT TIME ZONE 'UTC') AS xp
           FROM friendships f JOIN users u ON u.id = CASE WHEN f."userA" = $1 THEN f."userB" ELSE f."userA" END
          WHERE f."userA" = $1 OR f."userB" = $1
          ORDER BY xp DESC, u.id`, [me, weekOf(), dayKey(new Date(), zoneOf(request))]),
    ]);
    return {
      code,
      friends: rows.filter((r) => r.accepted).map((r) => ({ id: r.id, ...person(r), streak: activeStreak(r.streak), xp: r.xp, today: practisedToday(r.streak), nudged: r.nudged })),
      // People who asked you.
      requests: rows.filter((r) => !r.accepted && r.requestedBy !== me).map((r) => ({ id: r.id, ...person(r) })),
      // People you asked. Their name stays hidden until they accept, so a guessed code tells nobody anything.
      waiting: rows.filter((r) => !r.accepted && r.requestedBy === me).map((r) => ({ id: r.id })),
    };
  });

  // Limited hard, so codes cannot be guessed one after another.
  fastify.post('/', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: { body: { type: 'object', required: ['code'], additionalProperties: false, properties: { code: { type: 'string', maxLength: 20 } } } },
  }, async (request, reply) => {
    const me = request.user.id;
    const code = request.body.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const { rows: [them] } = CODE_RE.test(code) ? await db.query('SELECT id FROM users WHERE "friendCode" = $1', [code]) : { rows: [] };
    if (!them) return reply.code(404).send({ error: 'No one has that code. Check it and try again.', code: 'unknown_code' });
    if (them.id === me) return reply.code(400).send({ error: 'That is your own code. Send it to a friend.', code: 'own_code' });
    const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM friendships WHERE "userA" = $1 OR "userB" = $1', [me]);
    if (n >= MAX_FRIENDS) return reply.code(409).send({ error: `You can have up to ${MAX_FRIENDS} friends.`, code: 'too_many' });
    // If they already asked you, asking back is a yes.
    const { rows: [f] } = await db.query(
      `INSERT INTO friendships AS f ("userA", "userB", "requestedBy") VALUES ($1, $2, $3)
       ON CONFLICT ("userA", "userB") DO UPDATE SET accepted = f.accepted OR f."requestedBy" <> $3
       RETURNING accepted`, [...pair(me, them.id), me]);
    return reply.code(201).send({ accepted: f.accepted });
  });

  fastify.post('/:id/accept', byId, async (request, reply) => {
    const me = request.user.id;
    const { rowCount } = await db.query(
      'UPDATE friendships SET accepted = true WHERE "userA" = $1 AND "userB" = $2 AND "requestedBy" <> $3', [...pair(me, request.params.id), me]);
    if (!rowCount) return reply.code(404).send({ error: 'That request is no longer there.', code: 'not_found' });
    return { ok: true };
  });

  // One tap that says "I'm waiting for you". Once a day for each friend, and never to someone who has already spoken.
  fastify.post('/:id/nudge', { ...byId, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const me = request.user.id;
    const them = request.params.id;
    if (them === me || !(await areFriends(db, me, them))) return reply.code(403).send({ error: 'You can only nudge friends.', code: 'not_friends' });
    const { rows: [u] } = await db.query('SELECT streak FROM users WHERE id = $1', [them]);
    if (practisedToday(u.streak)) return reply.code(409).send({ error: 'They have already spoken today.', code: 'spoke_today' });
    await db.query('INSERT INTO nudges ("fromUser", "toUser", day) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [me, them, dayKey(new Date(), zoneOf(request))]);
    return { ok: true };
  });

  // Declines a request, takes one back, or ends a friendship. Open duels between the two go too.
  fastify.delete('/:id', byId, async (request) => {
    const me = request.user.id;
    const both = pair(me, request.params.id);
    await db.query('DELETE FROM friendships WHERE "userA" = $1 AND "userB" = $2', both);
    await db.query('DELETE FROM nudges WHERE least("fromUser", "toUser") = $1 AND greatest("fromUser", "toUser") = $2', both);
    await db.query('DELETE FROM duels WHERE "finishedAt" IS NULL AND least("fromUser", "toUser") = $1 AND greatest("fromUser", "toUser") = $2', both);
    return { ok: true };
  });
}
