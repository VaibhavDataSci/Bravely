import * as db from '../../config/db.js';
import { randomInt, randomUUID } from 'node:crypto';
import { scoreSpeech } from '../../ai/scoring.js';
import { MIN_WORDS_TO_SCORE } from '../../ai/metrics.js';
import { aiConfigured } from '../../ai/groq.js';
import { hear } from '../ai/hear.js';
import { AI_SPENT, spendAi } from '../auth/account.js';
import { areFriends } from '../friends/routes.js';
import { person } from '../play/people.js';
import { zoneOf } from '../sessions/days.js';
import { transaction } from '../sessions/award.js';
import { savePractice } from '../sessions/save.js';
import { DUEL_HOURS, QUESTIONS, marksFrom, points } from './rules.js';

const byId = { schema: { params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } };
const SELECT = `SELECT d.*, f.name AS "fromName", f.buddy AS "fromBuddy", t.name AS "toName", t.buddy AS "toBuddy"
  FROM duels d JOIN users f ON f.id = d."fromUser" JOIN users t ON t.id = d."toUser"`;

/** One duel as one of its two players may see it. The other side's marks stay hidden until both have answered. */
export function viewOf(d, me, now = new Date()) {
  const from = d.fromUser === me;
  const mine = from ? d.fromParts : d.toParts;
  const theirs = from ? d.toParts : d.fromParts;
  const done = Boolean(mine && theirs);
  const expired = !done && new Date(d.expiresAt) <= now;
  const started = Boolean(from ? d.fromStarted : d.toStarted);
  return {
    id: d.id,
    state: done ? 'done' : expired ? 'expired' : mine ? 'waiting' : 'your_turn',
    sentByYou: from,
    you: person({ name: from ? d.fromName : d.toName, buddy: from ? d.fromBuddy : d.toBuddy }),
    them: { id: from ? d.toUser : d.fromUser, ...person({ name: from ? d.toName : d.fromName, buddy: from ? d.toBuddy : d.fromBuddy }), answered: Boolean(theirs) },
    // Seen only once you start, so nobody can prepare first.
    question: started || done ? d.question : null,
    marks: { you: mine ?? null, them: done ? theirs : null },
    points: done ? points(mine, theirs) : null,
    expiresAt: d.expiresAt,
    createdAt: d.createdAt,
  };
}

const find = async (client, id, me) => (await client.query(`${SELECT} WHERE d.id = $1 AND $2 IN (d."fromUser", d."toUser")`, [id, me])).rows[0];
const gone = (reply) => reply.code(404).send({ error: 'That duel is no longer there.', code: 'not_found' });
const closed = (reply) => reply.code(409).send({ error: 'This duel is closed.', code: 'duel_closed' });

export default async function duelRoutes(fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/', async (request) => {
    const me = request.user.id;
    const { rows } = await db.query(`${SELECT} WHERE $1 IN (d."fromUser", d."toUser") ORDER BY d."createdAt" DESC LIMIT 20`, [me]);
    return { duels: rows.map((d) => viewOf(d, me)) };
  });

  fastify.post('/', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: { body: { type: 'object', required: ['friendId'], additionalProperties: false, properties: { friendId: { type: 'string', format: 'uuid' } } } },
  }, async (request, reply) => {
    const me = request.user.id;
    const them = request.body.friendId;
    if (them === me || !(await areFriends(db, me, them))) return reply.code(403).send({ error: 'You can only challenge friends.', code: 'not_friends' });
    // An unfinished duel that ran out of time must not block a new one.
    await db.query(
      `UPDATE duels SET "finishedAt" = now() WHERE "finishedAt" IS NULL AND "expiresAt" <= now()
        AND least("fromUser", "toUser") = least($1::uuid, $2::uuid) AND greatest("fromUser", "toUser") = greatest($1::uuid, $2::uuid)`, [me, them]);
    const { rows: [made] } = await db.query(
      `INSERT INTO duels ("fromUser", "toUser", question, "expiresAt") VALUES ($1, $2, $3, now() + make_interval(hours => $4))
       ON CONFLICT DO NOTHING RETURNING id`, [me, them, QUESTIONS[randomInt(QUESTIONS.length)], DUEL_HOURS]);
    if (made) return reply.code(201).send({ duel: viewOf(await find(db, made.id, me), me) });
    const { rows: [open] } = await db.query(
      `${SELECT} WHERE d."finishedAt" IS NULL AND $1 IN (d."fromUser", d."toUser") AND $2 IN (d."fromUser", d."toUser")`, [me, them]);
    // Already duelling: open that one instead of failing.
    return open ? { duel: viewOf(open, me) } : closed(reply);
  });

  fastify.get('/:id', byId, async (request, reply) => {
    const d = await find(db, request.params.id, request.user.id);
    return d ? { duel: viewOf(d, request.user.id) } : gone(reply);
  });

  fastify.post('/:id/start', byId, async (request, reply) => {
    const me = request.user.id;
    await db.query(
      `UPDATE duels SET "fromStarted" = CASE WHEN "fromUser" = $2 THEN coalesce("fromStarted", now()) ELSE "fromStarted" END,
                        "toStarted" = CASE WHEN "toUser" = $2 THEN coalesce("toStarted", now()) ELSE "toStarted" END
        WHERE id = $1 AND "expiresAt" > now()`, [request.params.id, me]);
    const d = await find(db, request.params.id, me);
    if (!d) return gone(reply);
    const duel = viewOf(d, me);
    return duel.state === 'your_turn' ? { duel } : closed(reply);
  });

  // The recording comes straight here and the first good one counts, so nobody can keep trying for a better take.
  fastify.post('/:id/answer', { ...byId, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const me = request.user.id;
    const before = await find(db, request.params.id, me);
    if (!before) return gone(reply);
    const now = viewOf(before, me);
    if (now.state !== 'your_turn') return closed(reply);
    if (!now.question) return reply.code(409).send({ error: 'Start the duel first.', code: 'not_started' });

    if (aiConfigured() && !(await spendAi(me))) return reply.code(429).send(AI_SPENT);
    const heard = await hear(request, reply);
    if (!heard) return reply;
    const { text, metrics } = heard;
    if (!metrics.sufficient) return reply.code(422).send({ error: `Say at least ${MIN_WORDS_TO_SCORE} words, so it is a fair match.`, code: 'too_few_words' });
    const marks = marksFrom(scoreSpeech(metrics).parts);

    const saved = await transaction(db, async (client) => {
      // Locked, so two answers at the same moment cannot both count or both miss the finish.
      const { rows: [d] } = await client.query('SELECT * FROM duels WHERE id = $1 FOR UPDATE', [before.id]);
      const from = d?.fromUser === me;
      if (!d || d.finishedAt || (from ? d.fromParts : d.toParts)) return null;
      const last = Boolean(from ? d.toParts : d.fromParts);
      await client.query(
        `UPDATE duels SET ${from ? '"fromParts"' : '"toParts"'} = $2, "finishedAt" = ${last ? 'now()' : 'NULL'} WHERE id = $1`, [d.id, marks]);
      const spoken = { ids: [randomUUID()], transcript: text, spokenSec: metrics.durationSec || 0, longPauses: metrics.longPauses };
      return savePractice(client, me, { spoken, mode: 'duel', topic: 'Duel', question: d.question, zone: zoneOf(request) });
    });
    if (!saved) return closed(reply);
    return { duel: viewOf(await find(db, before.id, me), me), progress: saved.progress };
  });
}
