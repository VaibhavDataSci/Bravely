// Pure gamification rules, kept apart from the database so they are easy to test.
// Days are the person's own calendar days, midnight to midnight on their clock.
import { dayKey } from './days.js';

export const XP_PER_LEVEL = 200;

/** XP for one practice session. Unscored (too short) sessions earn a small participation amount. */
export function xpForSession({ score, durationSec }) {
  const effort = Math.min(20, Math.floor((durationSec || 0) / 15));
  if (score == null) return 5 + Math.min(effort, 5);
  return 10 + Math.round(score / 4) + effort;
}

export function levelFromXp(xp) {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  return { level, xpIntoLevel: xp % XP_PER_LEVEL, xpForNext: XP_PER_LEVEL };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

/**
 * Days since the last practice, on the clock the person is on now. After a flight the new clock can skip a day
 * they never had, so a longer gap is also measured on the clock they practised on, and the kinder answer counts.
 */
function gapSince(streak, now, zone) {
  const gap = daysBetween(streak.lastDay, dayKey(now, zone));
  if (gap <= 1) return gap;
  return Math.min(gap, Math.max(1, daysBetween(streak.lastDay, dayKey(now, streak.zone ?? 'UTC'))));
}

/**
 * Next streak value after practising on `now`. Same day keeps it, next day extends it, a gap resets to 1.
 * `zone` is where the person is; without one, the zone they last practised in is used.
 */
export function nextStreak(streak, now = new Date(), zone = streak?.zone ?? 'UTC') {
  const today = dayKey(now, zone);
  const current = streak?.current ?? 0;
  const best = streak?.best ?? current;
  if (streak?.lastDay) {
    const gap = gapSince(streak, now, zone);
    // Below zero: they flew west into a day they already practised.
    if (gap <= 0) return { current, best, lastDay: streak.lastDay, zone };
    if (gap === 1) return { current: current + 1, best: Math.max(best, current + 1), lastDay: today, zone };
  }
  return { current: 1, best: Math.max(best, 1), lastDay: today, zone };
}

/** What to show today: a streak that was not extended yesterday or today has already ended. */
export function activeStreak(streak, now = new Date(), zone = streak?.zone ?? 'UTC') {
  if (!streak?.lastDay) return 0;
  return gapSince(streak, now, zone) <= 1 ? streak.current ?? 0 : 0;
}

/** True when today's practice is already done. */
export const practisedToday = (streak, now = new Date(), zone = streak?.zone ?? 'UTC') =>
  Boolean(streak?.lastDay) && gapSince(streak, now, zone) <= 0;
