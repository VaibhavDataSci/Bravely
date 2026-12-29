import * as db from '../../config/db.js';
import { bestLine, hasChoice } from '../../ai/bestLine.js';
import { aiConfigured } from '../../ai/groq.js';
import { tokenize } from '../../ai/metrics.js';
import { hear } from '../ai/hear.js';
import { AI_SPENT, spendAi } from '../auth/account.js';
import { award, currentProgress, transaction } from '../sessions/award.js';
import { zoneOf } from '../sessions/days.js';
import { activeStreak, levelFromXp, practisedToday } from '../sessions/progress.js';
import { LINES, MIN_LINE_WORDS, askFor, goalFor, measure, sheetFor, skipInterview, writeLine } from './answer.js';
import { MIN_PLAYERS, TIERS, settleOld, standings, tierOf, weekEnd, weekOf } from './league.js';
import { BUDDIES, person, publicName } from './people.js';

// Enough history to call a word new without reading a heavy user's whole past.
const HISTORY = 300;
const wordsIn = (text) => new Set(tokenize(text).filter((w) => w.length >= 4 && !/\d/.test(w)));

/** Words in the newest answer that were in none of the earlier ones. */
export function countNewWords([latest, ...earlier]) {
  const known = new Set(earlier.flatMap((t) => [...wordsIn(t)]));
  return [...wordsIn(latest)].filter((w) => !known.has(w)).length;
}

/** Friends who asked you to speak in the last day. Newest first, and only while you are still friends. */
const nudgesFor = async (userId) => (await db.query(
  `SELECT DISTINCT ON (u.id) u.id, u.name, u.streak, n."createdAt" FROM nudges n JOIN users u ON u.id = n."fromUser"
     JOIN friendships f ON f."userA" = least(n."fromUser", n."toUser") AND f."userB" = greatest(n."fromUser", n."toUser") AND f.accepted
    WHERE n."toUser" = $1 AND n."createdAt" > now() - interval '24 hours' ORDER BY u.id, n."createdAt" DESC`, [userId]))
  .rows.sort((a, b) => b.createdAt - a.createdAt).map((n) => ({ name: publicName(n.name), today: practisedToday(n.streak) }));

export default async function playRoutes(fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/', async (request, reply) => {
    const id = request.user.id;
    await transaction(db, (client) => settleOld(client, id));
    const week = weekOf();
    const [userRes, talks, shortRes, leagueRes, lastRes, tier, sheet, nudges] = await Promise.all([
      db.query('SELECT name, buddy, streak, xp FROM users WHERE id = $1', [id]),
      db.query('SELECT transcript, metrics, "createdAt" FROM sessions WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT $2', [id, HISTORY]),
      db.query('SELECT measures, "createdAt" FROM answer_lines WHERE "userId" = $1 AND measures IS NOT NULL ORDER BY "createdAt" DESC LIMIT 1', [id]),
      db.query('SELECT l.id, l.tier FROM leagues l JOIN league_members m ON m."leagueId" = l.id WHERE m."userId" = $1 AND m.week = $2', [id, week]),
      db.query(
        `SELECT m.week::text, m."finalRank" AS rank, m."nextTier", l.tier FROM league_members m JOIN leagues l ON l.id = m."leagueId"
          WHERE m."userId" = $1 AND l.settled AND m.week = $2::date - 7`, [id, week]),
      tierOf(db, id),
      sheetFor(db, id),
      nudgesFor(id),
    ]);
    const user = userRes.rows[0];
    if (!user) return reply.code(401).send({ error: 'Account not found', code: 'unauthenticated' });

    const talk = talks.rows[0];
    const line = shortRes.rows[0];
    const short = line && (!talk || line.createdAt > talk.createdAt) ? line.measures : null;
    const newWords = talk ? countNewWords(talks.rows.map((r) => r.transcript)) : null;
    const mine = leagueRes.rows[0];
    const last = lastRes.rows[0];
    const now = new Date();
    const zone = zoneOf(request);
    return {
      you: { ...person(user), xp: user.xp, ...levelFromXp(user.xp) },
      streak: { days: activeStreak(user.streak, now, zone), best: user.streak?.best ?? 0, today: practisedToday(user.streak, now, zone) },
      sheet,
      // Gone as soon as you have spoken today.
      nudges: practisedToday(user.streak, now, zone) ? [] : nudges,
      // From the newest spoken answer, or null before the first one.
      // New words need everything that was said, so they come from longer answers only.
      latest: short ? { fillers: short.fillers, wpm: short.pace, longPauses: short.pauses, newWords }
        : talk ? { fillers: talk.metrics.fillers.counted, wpm: talk.metrics.wpm, longPauses: talk.metrics.longPauses, newWords } : null,
      league: {
        tier: TIERS[mine?.tier ?? tier],
        endsAt: weekEnd(week).toISOString(),
        minPlayers: MIN_PLAYERS,
        top: (mine?.tier ?? tier) === TIERS.length - 1,
        // Null until the first spoken practice of the week.
        table: mine ? (await standings(db, mine.id)).map((p) => ({ ...person(p), rank: p.rank, xp: p.xp, you: p.id === id })) : null,
        lastWeek: last ? { week: last.week, rank: last.rank, tier: TIERS[last.nextTier], movedUp: last.nextTier > last.tier } : null,
      },
    };
  });

  // One line: the recording comes straight here, so its numbers cannot be made up. The recording itself is never kept.
  fastify.post('/line', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      querystring: {
        type: 'object', required: ['sheet', 'place'],
        properties: { sheet: { type: 'integer', minimum: 0, maximum: 100000 }, place: { type: 'integer', minimum: 1, maximum: LINES } },
      },
    },
  }, async (request, reply) => {
    const id = request.user.id;
    const { sheet, place } = request.query;
    if (aiConfigured() && !(await spendAi(id))) return reply.code(429).send(AI_SPENT);
    const heard = await hear(request, reply);
    if (!heard) return reply;
    const { text, metrics } = heard;
    if (metrics.wordCount < MIN_LINE_WORDS) return reply.code(422).send({ error: 'Say a little more. One or two sentences are enough.', code: 'too_few_words' });
    const useModel = aiConfigured() && hasChoice(text) && (await spendAi(id));
    const line = await bestLine({ ask: askFor(sheet, place), goal: goalFor(place), text, useModel });

    const zone = zoneOf(request);
    const saved = await transaction(db, async (client) => {
      // Locked, so the same line sent twice at once is only paid for once.
      await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [id]);
      const written = await writeLine(client, id, { sheet, place, measures: { ...measure(text, metrics), sec: metrics.durationSec }, line });
      if (!written) return null;
      const { xp, ...rest } = written;
      return { line, ...rest, progress: xp ? await award(client, id, xp, 'answer', { zone }) : await currentProgress(client, id, zone) };
    });
    return saved ?? reply.code(409).send({ error: 'This sheet has moved on. Here is where you are now.', code: 'sheet_moved' });
  });

  // On to the next question without the interview.
  fastify.post('/sheet/next', {
    schema: { body: { type: 'object', required: ['sheet'], additionalProperties: false, properties: { sheet: { type: 'integer', minimum: 0, maximum: 100000 } } } },
  }, async (request) => {
    await skipInterview(db, request.user.id, request.body.sheet);
    return { sheet: await sheetFor(db, request.user.id) };
  });

  fastify.put('/buddy', {
    schema: { body: { type: 'object', required: ['buddy'], additionalProperties: false, properties: { buddy: { type: 'string', enum: BUDDIES } } } },
  }, async (request) => {
    await db.query('UPDATE users SET buddy = $2 WHERE id = $1', [request.user.id, request.body.buddy]);
    return { buddy: request.body.buddy };
  });
}
