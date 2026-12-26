import * as db from '../../config/db.js';
import { byDay, zoneOf } from '../sessions/days.js';
import { activeStreak, levelFromXp } from '../sessions/progress.js';

const TREND_DAYS = 30;
// Practice heatmap covers the last 12 full weeks plus today.
const ACTIVITY_DAYS = 84;

/** Rounded average of one column, leaving out empty values. Null when there are none. */
function average(rows, key) {
  const values = rows.map((row) => row[key]).filter((v) => v != null);
  return values.length ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length) : null;
}

export default async function (fastify) {
  fastify.addHook('onRequest', fastify.authenticate);

  // Everything here is computed from the user's saved sessions and coding rounds. A new user gets zeros and empty lists,
  // never made-up numbers.
  fastify.get('/summary', async (request, reply) => {
    const id = request.user.id;
    const zone = zoneOf(request);
    const [userRes, totalsRes, trendRes, recentRes, partsRes, activityRes, lastTwoRes, roundsRes, roundCountRes] = await Promise.all([
      db.query('SELECT name, streak, xp FROM users WHERE id = $1', [id]),
      db.query(
        `SELECT count(*)::int AS sessions, coalesce(sum("durationSec"),0)::float AS seconds,
                avg(score)::float AS "avgScore", max(score) AS "bestScore"
           FROM sessions WHERE "userId" = $1`, [id]),
      db.query(
        `SELECT "createdAt", score, (fluency->'range'->>0)::float AS low, (fluency->'range'->>1)::float AS high
           FROM sessions
          WHERE "userId" = $1 AND "createdAt" >= now() - make_interval(days => $2) AND score IS NOT NULL`, [id, TREND_DAYS]),
      db.query(
        `SELECT id, mode, topic, score, "durationSec", "createdAt" FROM sessions
          WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT 5`, [id]),
      db.query(
        `SELECT p.key AS part, round(avg((p.value)::numeric))::int AS score
           FROM sessions s, jsonb_each_text(s.fluency->'parts') p
          WHERE s."userId" = $1 AND s.score IS NOT NULL AND p.value ~ '^[0-9.]+$'
          GROUP BY p.key ORDER BY score ASC`, [id]),
      db.query(
        // Coding rounds that earned XP count as practice too, so the day dots agree with the streak.
        `SELECT "createdAt"
           FROM (SELECT "userId", "createdAt" FROM sessions
                 UNION ALL SELECT "userId", "createdAt" FROM coding_rounds WHERE xp > 0) practice
          WHERE "userId" = $1 AND "createdAt" >= now() - make_interval(days => $2)`, [id, ACTIVITY_DAYS]),
      db.query(
        `SELECT score FROM sessions WHERE "userId" = $1 AND score IS NOT NULL ORDER BY "createdAt" DESC LIMIT 2`, [id]),
      db.query(
        `SELECT id, solved, total, "durationSec", "createdAt" FROM coding_rounds
          WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT 5`, [id]),
      db.query('SELECT count(*)::int AS n FROM coding_rounds WHERE "userId" = $1', [id]),
    ]);

    const user = userRes.rows[0];
    if (!user) return reply.code(401).send({ error: 'Account not found', code: 'unauthenticated' });
    const t = totalsRes.rows[0];
    const parts = partsRes.rows;
    // Without a zone from the browser, use the one they last practised in, the same as the streak does.
    const days = (rows) => byDay(rows, zone ?? user.streak?.zone);

    return {
      user: { name: user.name },
      progress: { xp: user.xp, ...levelFromXp(user.xp), streak: activeStreak(user.streak, undefined, zone), bestStreak: user.streak?.best ?? 0 },
      totals: {
        sessions: t.sessions,
        minutes: Math.round(t.seconds / 60),
        averageScore: t.avgScore == null ? null : Math.round(t.avgScore),
        bestScore: t.bestScore,
        codingRounds: roundCountRes.rows[0].n,
      },
      trend: days(trendRes.rows).map(([day, rows]) => ({
        day, score: average(rows, 'score'), sessions: rows.length, low: average(rows, 'low'), high: average(rows, 'high'),
      })),
      recent: [
        ...recentRes.rows.map((row) => ({ kind: 'session', ...row })),
        ...roundsRes.rows.map((row) => ({ kind: 'coding', ...row })),
      ].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5),
      activity: days(activityRes.rows).map(([day, rows]) => ({ day, sessions: rows.length })),
      // Change between the two most recent scored sessions, or null before there are two.
      lastDelta: lastTwoRes.rows.length === 2 ? lastTwoRes.rows[0].score - lastTwoRes.rows[1].score : null,
      // Lowest average sub-score first, so the first item is the best thing to practise next.
      focus: parts.length ? { weakest: parts[0], strongest: parts.at(-1) } : null,
    };
  });
}
