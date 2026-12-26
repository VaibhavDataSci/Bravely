import { query } from '../../config/db.js';
import { lobby } from '../../socket/lobby.js';
import { REASONS, isPaused, saveReport, tellModerator } from './reports.js';

// `who` is the other person's connection in a public room. A matched call has only one other person.
const target = { roomId: { type: 'string', maxLength: 64 }, who: { type: 'string', maxLength: 64 } };
const blockSchema = { body: { type: 'object', required: ['roomId'], additionalProperties: false, properties: target } };
const reportSchema = {
  body: {
    type: 'object',
    required: ['roomId', 'reason'],
    additionalProperties: false,
    properties: { ...target, reason: { type: 'string', enum: Object.keys(REASONS) }, note: { type: 'string', maxLength: 500 } },
  },
};

// The block needs a handle in the browser, but a user id must never reach one.
const KEY = `md5(b.blocker::text || b.blocked::text || b."createdAt"::text)`;

export default async function (fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/online', async () => ({ online: lobby.onlineCount() }));

  // The room tells the server who the other person is, so no user id ever reaches a client.
  const block = async (request) => {
    const { roomId, who } = request.body;
    const other = lobby.otherIn(roomId, request.user.id, who);
    if (!other) return null;
    await query('INSERT INTO blocks (blocker, blocked) VALUES ($1, $2) ON CONFLICT DO NOTHING', [request.user.id, other]);
    lobby.closeMatch(roomId);
    return other;
  };
  const unknown = (reply, what) => reply.code(404).send({ error: `We no longer know this call, so the ${what} could not be saved.`, code: 'room_unknown' });

  fastify.post('/block', { schema: blockSchema }, async (request, reply) => ((await block(request)) ? { ok: true } : unknown(reply, 'block')));

  // A report also blocks. It can only be about somebody who was really in the same call.
  fastify.post('/report', { schema: reportSchema, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { roomId, reason, note } = request.body;
    const reported = await block(request);
    if (!reported) return unknown(reply, 'report');
    const id = await saveReport({ reporter: request.user.id, reported, roomId, reason, note });
    if (await isPaused(reported)) lobby.remove(reported);
    tellModerator(id, reason).catch((err) => request.log.error({ err }, 'could not send a report email'));
    return { ok: true };
  });

  // The people this person has blocked: a first name and a key that means nothing to anybody else.
  fastify.get('/blocks', async (request) => {
    const { rows } = await query(
      `SELECT ${KEY} AS key, split_part(trim(u.name), ' ', 1) AS name, b."createdAt" FROM blocks b JOIN users u ON u.id = b.blocked
        WHERE b.blocker = $1 ORDER BY b."createdAt" DESC`, [request.user.id]);
    return { blocks: rows };
  });

  fastify.delete('/blocks/:key', {
    schema: { params: { type: 'object', properties: { key: { type: 'string', pattern: '^[0-9a-f]{32}$' } } } },
  }, async (request, reply) => {
    const { rowCount } = await query(`DELETE FROM blocks b WHERE b.blocker = $1 AND ${KEY} = $2`, [request.user.id, request.params.key]);
    if (!rowCount) return reply.code(404).send({ error: 'They are not blocked any more.', code: 'not_found' });
    return { ok: true };
  });
}
