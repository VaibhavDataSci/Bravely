// What a person said in setup, and what it changes: where they start, how hard interviews are, and how long a day of practice is.
import { Briefcase, GraduationCap, Languages, MessagesSquare, Presentation, Sprout, Target, Users } from 'lucide-react';

export const GOALS = [
  { id: 'interviews', icon: Target, label: 'Job interviews', hint: 'Answer clearly under pressure', asksLevel: true, start: '/solo-select', startLabel: 'Start a practice interview' },
  { id: 'confidence', icon: MessagesSquare, label: 'Everyday confidence', hint: 'Speak up without overthinking', start: '/daily-practice/topic-practice', startLabel: 'Answer today’s topic' },
  { id: 'presenting', icon: Presentation, label: 'Presentations and meetings', hint: 'Structure points, hold attention', asksLevel: true, start: '/daily-practice/topic-practice', startLabel: 'Answer today’s topic' },
  { id: 'english', icon: Languages, label: 'Speaking English fluently', hint: 'Natural, steady, fewer pauses', start: '/daily-practice/day-summary', startLabel: 'Record a day summary' },
];

// `interview` is the level the interview setup starts with. It can be changed there.
export const LEVELS = [
  { id: 'student', icon: GraduationCap, label: 'Student or new graduate', interview: 'fresher' },
  { id: 'early', icon: Sprout, label: 'Early career (0 to 3 years)', interview: 'junior' },
  { id: 'experienced', icon: Briefcase, label: 'Experienced (3+ years)', interview: 'mid' },
  { id: 'lead', icon: Users, label: 'Manager or team lead', interview: 'lead' },
];

export const DAILY_GOALS = [
  { minutes: 5, label: 'Casual' },
  { minutes: 10, label: 'Regular', recommended: true },
  { minutes: 15, label: 'Serious' },
  { minutes: 20, label: 'Intense' },
];

export const DEFAULT_PREFS = { goal: null, level: null, dailyMinutes: 10, step: null, onboarded: false };

// The answers live in the account. A copy stays in this browser only until the account has them, so a lost connection loses nothing.
const key = (userId) => `bv-prefs:${userId || 'anon'}`;
const held = new Map(); // for browsers that refuse storage
const read = (k) => { try { return localStorage.getItem(k) ?? held.get(k) ?? null; } catch { return held.get(k) ?? null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { held.set(k, v); } };
const drop = (k) => { held.delete(k); try { localStorage.removeItem(k); } catch { /* it was only held here */ } };
const parse = (raw) => { try { return JSON.parse(raw); } catch { return null; } };

const fromAccount = ({ goal, level, dailyMinutes, setupStep, onboarded } = {}) => ({
  goal: goal ?? null, level: level ?? null, dailyMinutes: dailyMinutes ?? DEFAULT_PREFS.dailyMinutes, step: setupStep ?? null, onboarded: onboarded === true,
});
const toAccount = ({ goal, level, dailyMinutes, step, onboarded }) => ({ goal, level, dailyMinutes, setupStep: step, onboarded });

export function getPrefs(user) {
  const waiting = parse(read(key(user?.id)));
  return waiting ? { ...DEFAULT_PREFS, ...waiting } : fromAccount(user?.preferences);
}

// One at a time, so an older answer never lands on top of a newer one.
let line = Promise.resolve();

/** Sends what this browser still holds. `send` is savePreferences from useAuth. When it fails, the copy waits for the next visit. */
export function sendPrefs(user, send) {
  line = line.then(async () => {
    const raw = read(key(user?.id));
    if (!parse(raw)) return;
    try {
      await send(toAccount({ ...DEFAULT_PREFS, ...parse(raw) }));
      if (read(key(user?.id)) === raw) drop(key(user?.id));
    } catch { /* still held here */ }
  });
  return line;
}

export function savePrefs(user, prefs, send) {
  write(key(user?.id), JSON.stringify({ ...getPrefs(user), ...prefs }));
  return sendPrefs(user, send);
}

export const goalById = (id) => GOALS.find((g) => g.id === id) || null;

/** The step someone left setup at, or null when they never started or already finished. */
export function setupLeftAt(user) {
  const { step, onboarded } = getPrefs(user);
  return onboarded ? null : step;
}

/** Minutes a day, once the person has picked them. */
export function dailyGoal(user) {
  const { dailyMinutes, onboarded } = getPrefs(user);
  return onboarded ? dailyMinutes : null;
}

/** The setup steps for a goal, in order. Career level is only asked where it says something about the practice. */
export const setupSteps = (goal) => (goalById(goal) && !goalById(goal).asksLevel ? ['goal', 'daily', 'mic'] : ['goal', 'level', 'daily', 'mic']);
