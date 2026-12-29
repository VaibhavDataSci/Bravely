// Calculations for the dashboard. Days are the person's own, the same as the server.
import { dayKey } from './progress';

const COMPARE_DAYS = 5;

const average = (points) => Math.round(points.reduce((sum, p) => sum + p.score, 0) / points.length);

/** The last seven days, oldest first and ending today, each marked practised or not. */
export function lastSevenDays(activity = [], now = new Date()) {
  const practised = new Set(activity.filter((a) => a.sessions > 0).map((a) => a.day));
  return Array.from({ length: 7 }, (_, i) => {
    // Counting calendar days, because a day is 23 or 25 hours long when the clocks change.
    const day = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i)));
    return { day, done: practised.has(day), today: i === 6 };
  });
}

/** Newest five practice days against the oldest five. Null until there are ten, so no day is counted twice. */
export function trendChange(points = []) {
  if (points.length < COMPARE_DAYS * 2) return null;
  const now = average(points.slice(-COMPARE_DAYS));
  return { now, change: now - average(points.slice(0, COMPARE_DAYS)), days: COMPARE_DAYS };
}

/** The scores at the bottom and top of the chart. Never closer than 40, so a small change never looks like a big one. */
export function chartRange(points = []) {
  const scores = points.map((p) => p.score);
  const low = Math.max(0, Math.min(Math.floor((Math.min(...scores) - 5) / 10) * 10, 60));
  return [low, Math.min(100, Math.max(low + 40, Math.ceil((Math.max(...scores) + 5) / 10) * 10))];
}

/** The month in one sentence. A rise or a fall is only claimed when there are enough days to compare. */
export function trendStory(points = []) {
  if (!points.length) return null;
  const c = trendChange(points);
  if (!c) return { label: points.length > 1 ? 'Your scores, last 30 days' : 'Your score', text: `You are at ${points.at(-1).score}.` };
  const label = `Your first ${c.days} practice days this month against your last ${c.days}`;
  if (c.change === 0) return { label, text: `Your average is holding at ${c.now}.` };
  return { label, text: `Your average ${c.change > 0 ? 'went' : 'slipped'} from ${c.now - c.change} to ${c.now}.` };
}

/** "Today", "Yesterday", the weekday within a week, then the date. */
export function whenWas(iso, now = new Date()) {
  const then = new Date(iso);
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((midnight(now) - midnight(then)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return then.toLocaleDateString(undefined, days < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
}
