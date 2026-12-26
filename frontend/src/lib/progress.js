// Client mirror of server/src/modules/sessions/progress.js. Keep the two in sync.
export const XP_PER_LEVEL = 200;

export function levelFromXp(xp = 0) {
  return { level: Math.floor(xp / XP_PER_LEVEL) + 1, xpIntoLevel: xp % XP_PER_LEVEL, xpForNext: XP_PER_LEVEL };
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** The day as YYYY-MM-DD on this device's clock. */
export function dayKey(date = new Date()) {
  const d = new Date(date);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/** Streak to show today: one not extended yesterday or today has already ended. */
export function activeStreak(streak, now = new Date()) {
  const last = streak?.lastDay;
  if (!last) return 0;
  const gap = Math.round((Date.parse(`${dayKey(now)}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / DAY_MS);
  return gap <= 1 ? streak.current ?? 0 : 0;
}

/** True when the user already practised today, so the streak is safe. */
export const practisedToday = (streak, now = new Date()) => (streak?.lastDay ?? '') >= dayKey(now);
