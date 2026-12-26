import * as db from '../../config/db.js';
import { readTakes, TAKES_SCHEMA, BAD_TAKE } from '../../ai/takes.js';
import { transaction } from './award.js';
import { zoneOf } from './days.js';
import { AlreadySavedError, LIST_COLUMNS, savePractice } from './save.js';

const MODES = ['general', 'interview', 'discussion', 'daily', 'duel'];

export default async function sessionRoutes(fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  // Saves a finished practice session from the signed takes that /api/ai/transcribe gave out, so nobody
  // can submit made-up words, times or marks, or save the same recording twice.
  fastify.post('/', {
    schema: {
      body: {
        type: 'object',
        required: ['takes'],
        properties: {
          takes: TAKES_SCHEMA,
          judgement: { type: ['string', 'null'], maxLength: 20000 },
          mode: { type: 'string', enum: ['general', 'interview', 'discussion', 'daily'] },
          topic: { type: 'string', maxLength: 120 },
          question: { type: 'string', maxLength: 1000 },
        },
      },
    },
  }, async (request, reply) => {
    const { takes, judgement, mode = 'general', topic, question } = request.body;
    const spoken = readTakes(request.user.id, takes);
    if (!spoken) return reply.code(400).send(BAD_TAKE);
    try {
      const saved = await transaction(db, (client) => savePractice(client, request.user.id, { spoken, judgement, mode, topic, question, zone: zoneOf(request) }));
      if (!saved) return reply.code(401).send({ error: 'Account not found', code: 'unauthenticated' });
      return reply.code(201).send(saved);
    } catch (err) {
      if (err instanceof AlreadySavedError) return reply.code(409).send({ error: 'This answer is already saved.', code: 'already_saved', sessionId: err.sessionId });
      throw err;
    }
  });

  // Newest first. `cursor` is the createdAt of the last item from the previous page.
  fastify.get('/', {
    schema: {
      querystring: {
        type: 'object',
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
          cursor: { type: 'string', format: 'date-time' },
          mode: { type: 'string', enum: MODES },
        },
      },
    },
  }, async (request) => {
    const { limit, cursor, mode } = request.query;
    const params = [request.user.id];
    let where = '"userId" = $1';
    if (mode) { params.push(mode); where += ` AND mode = $${params.length}`; }
    if (cursor) { params.push(cursor); where += ` AND "createdAt" < $${params.length}`; }
    params.push(limit + 1);
    const { rows } = await db.query(
      `SELECT ${LIST_COLUMNS} FROM sessions WHERE ${where} ORDER BY "createdAt" DESC LIMIT $${params.length}`,
      params
    );
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items.at(-1).createdAt : null };
  });

  fastify.get('/:id', {
    schema: { params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } },
  }, async (request, reply) => {
    const { rows: [session] } = await db.query(
      'SELECT * FROM sessions WHERE id = $1 AND "userId" = $2', [request.params.id, request.user.id]
    );
    if (!session) return reply.code(404).send({ error: 'Session not found', code: 'not_found' });
    return { session };
  });

  // Takes the words and the marks away for good. XP and the streak were earned, so they stay.
  fastify.delete('/:id', {
    schema: { params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } },
  }, async (request, reply) => {
    const { rowCount } = await db.query('DELETE FROM sessions WHERE id = $1 AND "userId" = $2', [request.params.id, request.user.id]);
    if (!rowCount) return reply.code(404).send({ error: 'Session not found', code: 'not_found' });
    return { ok: true };
  });
}
