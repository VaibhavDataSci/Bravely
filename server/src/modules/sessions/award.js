import { joinLeague } from '../play/league.js';
import { activeStreak, levelFromXp, nextStreak } from './progress.js';

/**
 * Gives XP for practice, moves the streak on and enters this week's league. Call inside a transaction.
 * `zone` is the person's time zone, which decides what counts as a new day.
 * @returns null when the account no longer exists
 */
export async function award(client, userId, amount, source, { now = new Date(), zone } = {}) {
  const { rows: [user] } = await client.query('SELECT streak, xp FROM users WHERE id = $1 FOR UPDATE', [userId]);
  if (!user) return null;
  const streak = nextStreak(user.streak, now, zone);
  const xp = user.xp + amount;
  await client.query('UPDATE users SET streak = $2, xp = $3 WHERE id = $1', [userId, streak, xp]);
  await client.query('INSERT INTO xp_events ("userId", amount, source, "createdAt") VALUES ($1, $2, $3, $4)', [userId, amount, source, now]);
  await joinLeague(client, userId, now);
  return {
    xpEarned: amount, xp, ...levelFromXp(xp), streak: activeStreak(streak, now, zone),
    // True only for the first practice of the day, which is when the streak grows.
    streakGrew: streak.lastDay !== user.streak?.lastDay,
  };
}

/** The same numbers when nothing was earned. */
export async function currentProgress(client, userId, zone) {
  const { rows: [user] } = await client.query('SELECT streak, xp FROM users WHERE id = $1', [userId]);
  if (!user) return null;
  return { xpEarned: 0, xp: user.xp, ...levelFromXp(user.xp), streak: activeStreak(user.streak, undefined, zone), streakGrew: false };
}

/** Runs `fn` in one transaction. Anything thrown undoes all of it. */
export async function transaction(db, fn) {
  return db.withClient(async (client) => {
    await client.query('BEGIN');
    try {
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  });
}
