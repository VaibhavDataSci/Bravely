import * as db from '../../config/db.js';
import { readTakes, MAX_QUESTION, TAKES_SCHEMA, BAD_TAKE } from '../../ai/takes.js';
import { transaction } from './award.js';
import { zoneOf } from './days.js';
import { PARTS } from '../../ai/interviewer.js';
import { readSections } from './sections.js';
import { AlreadySavedError, LIST_COLUMNS, savePractice } from './save.js';

// What the camera saw during one answer: stretches of [seconds, 0 away | 1 on the screen | 2 not seen], seconds leaned to each side, smiles.
// It comes from the browser and cannot be checked, so it is only shown and never scored.
const seconds = { type: 'number', minimum: 0, maximum: 1800 };
const LOOK = {
  type: ['object', 'null'], required: ['runs', 'left', 'right', 'smiles'], additionalProperties: false,
  properties: {
    runs: { type: 'array', minItems: 1, maxItems: 60, items: { type: 'array', minItems: 2, maxItems: 2, items: [seconds, { type: 'integer', minimum: 0, maximum: 2 }] } },
    left: seconds, right: seconds, smiles: { type: 'integer', minimum: 0, maximum: 600 },
  },
};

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
          question: { type: 'string', maxLength: MAX_QUESTION },
          // An interview with a set length: how long it was, and its parts in order. Together the parts hold every take once.
          minutes: { type: 'integer', minimum: 1, maximum: 120 },
          // One for each take, null where the camera was off or saw too little.
          camera: { type: 'array', minItems: 1, maxItems: 150, items: LOOK },
          parts: {
            type: 'array', minItems: 1, maxItems: 6,
            items: {
              type: 'object', required: ['id', 'label', 'takes'], additionalProperties: false,
              properties: {
                id: { type: 'string', enum: PARTS },
                label: { type: 'string', minLength: 1, maxLength: 40 },
                takes: { type: 'integer', minimum: 1, maximum: 150 },
                question: { type: 'string', maxLength: MAX_QUESTION },
                judgement: { type: ['string', 'null'], maxLength: 20000 },
              },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const { takes, judgement, mode = 'general', topic, question, minutes, parts, camera } = request.body;
    const spoken = readTakes(request.user.id, takes);
    if (!spoken) return reply.code(400).send(BAD_TAKE);
    if (parts && parts.reduce((n, p) => n + p.takes, 0) !== takes.length) return reply.code(400).send({ error: 'The parts do not match the answers.', code: 'bad_parts' });
    if (camera && camera.length !== takes.length) return reply.code(400).send({ error: 'The camera results do not match the answers.', code: 'bad_camera' });
    try {
      const saved = await transaction(db, (client) => savePractice(client, request.user.id, { spoken, judgement, mode, topic, question, minutes, camera: camera?.some(Boolean) ? camera : null, sections: parts && readSections(request.user.id, takes, parts), zone: zoneOf(request) }));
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
