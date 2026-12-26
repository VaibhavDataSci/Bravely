// Carries the reward from a just-saved session to the report page, which shows it once.
// `progress` is the object POST /api/sessions returns: { xpEarned, xp, level, streak, ... }.
const KEY = 'bv-celebrate';
const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100];
const XP_PER_LEVEL = 200;

export function rememberProgress(progress) {
  if (!progress) return;
  try { sessionStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* the banner is optional */ }
}

/** Returns the stored reward once, then clears it. */
export function takeProgress() {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    const before = Math.floor((p.xp - p.xpEarned) / XP_PER_LEVEL) + 1;
    return {
      xpEarned: p.xpEarned,
      levelUp: p.level > before ? p.level : null,
      streakMilestone: STREAK_MILESTONES.includes(p.streak) ? p.streak : null,
      streak: p.streak,
      level: p.level,
      // The first practice of the day, when the streak grows.
      streakGrew: p.streakGrew === true,
    };
  } catch {
    return null;
  }
}
