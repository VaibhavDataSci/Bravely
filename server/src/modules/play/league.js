// Weekly leagues. There is no scheduled job: a person joins with their first award of the week,
// and an old league is settled the first time somebody from it comes back.
export const TIERS = ['Bronze', 'Silver', 'Gold', 'Emerald', 'Diamond'];
export const GROUP_SIZE = 10;
export const PROMOTED = 3;
/** With fewer people than this everybody would win, so nobody moves. */
export const MIN_PLAYERS = 4;

const DAY = 24 * 60 * 60 * 1000;

/** Monday of the week, in UTC, as YYYY-MM-DD. */
export function weekOf(now = new Date()) {
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export const weekEnd = (week) => new Date(Date.parse(`${week}T00:00:00Z`) + 7 * DAY);

/** Everyone in a league with what they earned by speaking that week, best first. Coding results are reported by the
 *  browser, so they earn XP but do not count here. Equal XP goes to whoever got there first. */
export async function standings(client, leagueId) {
  const { rows } = await client.query(
    `SELECT u.id, u.name, u.buddy, coalesce(sum(x.amount), 0)::int AS xp
       FROM league_members m
       JOIN users u ON u.id = m."userId"
       LEFT JOIN xp_events x ON x."userId" = m."userId"
        AND x."createdAt" >= m.week::timestamp AT TIME ZONE 'UTC'
        AND x."createdAt" < (m.week + 7)::timestamp AT TIME ZONE 'UTC'
        AND x.source <> 'coding'
      WHERE m."leagueId" = $1
      GROUP BY u.id
      ORDER BY xp DESC, max(x."createdAt") ASC NULLS LAST, u.id`, [leagueId]);
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Closes this person's finished leagues. The row lock and the settled flag make a second call do nothing. */
export async function settleOld(client, userId, now = new Date()) {
  const { rows: open } = await client.query(
    `SELECT l.id FROM leagues l JOIN league_members m ON m."leagueId" = l.id
      WHERE m."userId" = $1 AND NOT l.settled AND l.week < $2 ORDER BY l.week, l.id`, [userId, weekOf(now)]);
  for (const { id } of open) {
    const { rows: [league] } = await client.query('SELECT id, tier, settled FROM leagues WHERE id = $1 FOR UPDATE', [id]);
    if (league.settled) continue;
    const table = await standings(client, id);
    const contest = table.filter((p) => p.xp > 0).length >= MIN_PLAYERS;
    for (const p of table) {
      const up = contest && p.xp > 0 && p.rank <= PROMOTED && league.tier < TIERS.length - 1;
      await client.query('UPDATE league_members SET "finalRank" = $3, "nextTier" = $4 WHERE "leagueId" = $1 AND "userId" = $2', [id, p.id, p.rank, league.tier + (up ? 1 : 0)]);
    }
    await client.query('UPDATE leagues SET settled = true WHERE id = $1', [id]);
  }
}

/** Nobody moves down. A quiet week keeps the tier. */
export async function tierOf(client, userId) {
  const { rows: [last] } = await client.query(
    'SELECT "nextTier" FROM league_members WHERE "userId" = $1 AND "nextTier" IS NOT NULL ORDER BY week DESC LIMIT 1', [userId]);
  return last?.nextTier ?? 0;
}

/** Puts someone in a league for this week if they are not in one yet. Call inside a transaction. */
export async function joinLeague(client, userId, now = new Date()) {
  const week = weekOf(now);
  await settleOld(client, userId, now);
  const { rows: [mine] } = await client.query('SELECT "leagueId" FROM league_members WHERE "userId" = $1 AND week = $2', [userId, week]);
  if (mine) return mine.leagueId;
  const tier = await tierOf(client, userId);
  // One person at a time per tier, so two people cannot both take the last place.
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`league:${week}:${tier}`]);
  const { rows: [free] } = await client.query(
    `SELECT l.id FROM leagues l LEFT JOIN league_members m ON m."leagueId" = l.id
      WHERE l.week = $1 AND l.tier = $2 GROUP BY l.id HAVING count(m."userId") < $3 ORDER BY count(m."userId") DESC, l.id LIMIT 1`,
    [week, tier, GROUP_SIZE]);
  const id = free?.id ?? (await client.query('INSERT INTO leagues (week, tier) VALUES ($1, $2) RETURNING id', [week, tier])).rows[0].id;
  await client.query('INSERT INTO league_members ("leagueId", "userId", week) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, userId, week]);
  return id;
}
