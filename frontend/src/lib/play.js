// The crew. Each one stands for one speaking skill and doubles as a player's picture.
export const BUDDIES = [
  { id: 'rex', name: 'Rex' },
  { id: 'vira', name: 'Vira' },
  { id: 'leo', name: 'Leo the lion' },
  { id: 'neel', name: 'Neel the bird' },
];

export const WEEK = 7;
/** How much of the current week of practice is filled. After seven days in a row the next week starts at one. */
export const daysIn = (days) => (days > 0 ? ((days - 1) % WEEK) + 1 : 0);

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Time left in words a glance can read: "3 days", "5 hours", "12 min". */
export function timeLeft(iso, now = Date.now()) {
  const min = Math.max(0, Math.round((Date.parse(iso) - now) / 60000));
  if (min >= 48 * 60) return plural(Math.floor(min / 1440), 'day');
  if (min >= 60) return plural(Math.floor(min / 60), 'hour');
  return `${Math.max(1, min)} min`;
}

/** The first rows of the table, always with you in them. */
export function glance(table, rows = 4) {
  const me = table.findIndex((p) => p.you);
  return me < rows ? table.slice(0, rows) : [...table.slice(0, rows - 1), table[me]];
}

export const DUEL_MARKS = [
  { id: 'pace', label: 'Pace' },
  { id: 'pauses', label: 'Pauses' },
  { id: 'fillers', label: 'Fillers' },
  { id: 'words', label: 'Words' },
];

export function verdict({ state, points }) {
  if (state === 'expired') return 'Time ran out';
  if (state !== 'done') return null;
  if (points.me === points.them) return 'A draw';
  return points.me > points.them ? 'You win' : 'So close';
}
