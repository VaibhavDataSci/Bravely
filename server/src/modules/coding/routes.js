import * as db from '../../config/db.js';
import { award, currentProgress, transaction } from '../sessions/award.js';
import { zoneOf } from '../sessions/days.js';
import { findProblem } from './problems.js';
import { RunnerUnavailableError, runCode, runtimes } from './runner.js';

const MAX_CODE_BYTES = 50 * 1024;
const MAX_SAVED_CODE = 20000;
const MAX_SAVED_TEXT = 300;
// Python and JavaScript results come from the browser, so coding pays little and is capped per UTC day, which a changed time zone cannot reset.
const XP_NEW_SOLVE = 8;
const XP_ROUND = 3;
const XP_PER_DAY = 30;
const ROUND_COLUMNS = 'id, problems, solved, total, "durationSec", xp, "createdAt"';

// The list stays light: code and failed tests only come with one round.
const LIST_COLUMNS = `id, (SELECT jsonb_agg(p - '{code,misses,error}'::text[] ORDER BY n) FROM jsonb_array_elements(problems) WITH ORDINALITY AS x(p, n)) AS problems,
  solved, total, "durationSec", xp, "createdAt"`;

// Postgres cannot keep a NUL or half an emoji inside JSON.
const clean = (text) => text.replaceAll('\0', '').toWellFormed();
const cleanResult = ({ code, error, misses, ...rest }) => ({
  ...rest,
  ...(code !== undefined && { code: clean(code) }),
  ...(error !== undefined && { error: clean(error) }),
  ...(misses?.length && { misses: misses.map((m) => ({ i: m.i, ...(m.got !== undefined && { got: clean(m.got) }), ...(m.error !== undefined && { error: clean(m.error) }) })) }),
});
const badMisses = ({ misses = [], passed, total }) => misses.length > total - passed || misses.some((m) => m.i >= total) || new Set(misses.map((m) => m.i)).size !== misses.length;

const unknownProblem = { error: 'We do not know that problem.', code: 'unknown_problem' };
const badResults = { error: 'These results do not match the problems.', code: 'bad_results' };
const gone = { error: 'Account not found', code: 'unauthenticated' };

async function saveRound(client, userId, { clientId, durationSec, results }, zone) {
  // Locking the person first makes two copies of the same request wait for each other.
  const { rowCount } = await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
  if (!rowCount) return null;
  const { rows: [first] } = await client.query(
    `SELECT ${ROUND_COLUMNS} FROM coding_rounds WHERE "userId" = $1 AND "clientId" = $2`, [userId, clientId]);
  if (first) return { repeat: true, round: first, progress: await currentProgress(client, userId, zone) };

  const solved = results.filter((r) => r.passed === r.total);
  const { rows: before } = await client.query(
    `SELECT DISTINCT p->>'problemId' AS id FROM coding_rounds c, jsonb_array_elements(c.problems) p
      WHERE c."userId" = $1 AND p->>'passed' = p->>'total'`, [userId]);
  const known = new Set(before.map((row) => row.id));
  const fresh = solved.filter((r) => !known.has(r.problemId)).length;
  const now = new Date();
  const { rows: [{ used }] } = await client.query(
    `SELECT coalesce(sum(amount), 0)::int AS used FROM xp_events
      WHERE "userId" = $1 AND source = 'coding' AND "createdAt" >= date_trunc('day', $2::timestamptz, 'UTC')`, [userId, now]);
  // Sending in the starter code is not practice: at least one test has to pass before XP or the streak move.
  const tried = results.some((r) => r.passed > 0);
  const xp = tried ? Math.max(0, Math.min(XP_ROUND + XP_NEW_SOLVE * fresh, XP_PER_DAY - used)) : 0;

  const progress = xp ? await award(client, userId, xp, 'coding', { now, zone }) : await currentProgress(client, userId, zone);
  const { rows: [round] } = await client.query(
    `INSERT INTO coding_rounds ("userId", "clientId", problems, solved, total, "durationSec", xp, "createdAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${ROUND_COLUMNS}`,
    [userId, clientId, JSON.stringify(results), solved.length, results.length, durationSec, xp, now]);
  return { repeat: false, round, progress };
}

export default async function (fastify, opts) {
  fastify.addHook('onRequest', fastify.authenticate);

  // Which languages the sandbox can run right now. The browser runs Python and JavaScript itself.
  fastify.get('/languages', async () => {
    const found = await runtimes();
    return { server: ['java', 'cpp'].filter((lang) => found[lang]) };
  });

  fastify.post('/run', {
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object',
        required: ['problemId', 'lang', 'code'],
        properties: {
          problemId: { type: 'string', maxLength: 60 },
          lang: { type: 'string', enum: ['java', 'cpp'] },
          code: { type: 'string', maxLength: MAX_CODE_BYTES },
        },
      },
    },
  }, async (request, reply) => {
    const { problemId, lang, code } = request.body;
    if (Buffer.byteLength(code) > MAX_CODE_BYTES) return reply.code(400).send({ error: 'Your code is too long.', code: 'code_too_long' });
    const problem = findProblem(problemId);
    if (!problem) return reply.code(400).send(unknownProblem);
    try {
      return await runCode(problem, lang, code);
    } catch (err) {
      if (!(err instanceof RunnerUnavailableError)) throw err;
      request.log.warn({ err }, 'code runner unavailable');
      return reply.code(503).send({ error: 'Java and C++ cannot run right now. Please try again later.', code: 'runner_unavailable' });
    }
  });

  fastify.post('/rounds', {
    schema: {
      body: {
        type: 'object',
        required: ['clientId', 'durationSec', 'results'],
        properties: {
          clientId: { type: 'string', format: 'uuid' },
          durationSec: { type: 'integer', minimum: 0, maximum: 86400 },
          results: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            items: {
              type: 'object',
              required: ['problemId', 'lang', 'passed', 'total', 'hints'],
              additionalProperties: false,
              properties: {
                problemId: { type: 'string', maxLength: 60 },
                lang: { type: 'string', enum: ['python', 'javascript', 'java', 'cpp'] },
                passed: { type: 'integer', minimum: 0 },
                total: { type: 'integer', minimum: 1 },
                hints: { type: 'integer', minimum: 0, maximum: 20 },
                code: { type: 'string', maxLength: MAX_SAVED_CODE },
                error: { type: 'string', maxLength: MAX_SAVED_TEXT },
                misses: {
                  type: 'array',
                  maxItems: 20,
                  items: {
                    type: 'object',
                    required: ['i'],
                    additionalProperties: false,
                    properties: {
                      i: { type: 'integer', minimum: 0 },
                      got: { type: 'string', maxLength: MAX_SAVED_TEXT },
                      error: { type: 'string', maxLength: MAX_SAVED_TEXT },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const { results } = request.body;
    if (results.some((r) => !findProblem(r.problemId))) return reply.code(400).send(unknownProblem);
    const repeated = new Set(results.map((r) => r.problemId)).size !== results.length;
    const wrong = results.some((r) => r.total !== findProblem(r.problemId).cases.length || r.passed > r.total || badMisses(r));
    if (repeated || wrong) return reply.code(400).send(badResults);

    const saved = await transaction(db, (client) => saveRound(client, request.user.id, { ...request.body, results: results.map(cleanResult) }, zoneOf(request)));
    if (!saved) return reply.code(401).send(gone);
    const { repeat, ...body } = saved;
    return reply.code(repeat ? 200 : 201).send(body);
  });

  fastify.get('/rounds', {
    schema: { querystring: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 } } } },
  }, async (request) => {
    const { rows } = await db.query(
      `SELECT ${LIST_COLUMNS} FROM coding_rounds WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT $2`,
      [request.user.id, request.query.limit]);
    return { items: rows };
  });

  fastify.get('/rounds/:id', {
    schema: { params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } },
  }, async (request, reply) => {
    const { rows: [round] } = await db.query(
      `SELECT ${ROUND_COLUMNS} FROM coding_rounds WHERE id = $1 AND "userId" = $2`, [request.params.id, request.user.id]);
    if (!round) return reply.code(404).send({ error: 'Round not found', code: 'not_found' });
    return { round };
  });

  // XP stays, as with sessions. Solving the same problem again can earn XP again, which the daily cap keeps small.
  fastify.delete('/rounds/:id', {
    schema: { params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } },
  }, async (request, reply) => {
    const { rowCount } = await db.query('DELETE FROM coding_rounds WHERE id = $1 AND "userId" = $2', [request.params.id, request.user.id]);
    if (!rowCount) return reply.code(404).send({ error: 'Round not found', code: 'not_found' });
    return { ok: true };
  });
};
