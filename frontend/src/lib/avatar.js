// A picture for everyone, drawn from their name. The same name always gets the same picture, and nothing is stored or fetched.

const COLOURS = [ // ground, shape, accent
  ['#0F4F39', '#BFE3D2', '#E9B949'],
  ['#E9B949', '#5A3D05', '#FFF6DC'],
  ['#C4613F', '#FFE6D8', '#57200F'],
  ['#2F5597', '#D3E2FA', '#F3C969'],
  ['#8A3B4A', '#F9DADD', '#E9B949'],
  ['#CFE3D6', '#0F4F39', '#C4613F'],
  ['#F1DCBB', '#7A4A1E', '#1F7A57'],
  ['#1D3B47', '#A6D8E0', '#F0A35E'],
  ['#D5E2F2', '#2F5597', '#C4613F'],
];
export const SHAPES = ['voice', 'petals', 'rings', 'dots'];

/** Small repeatable random numbers from text (FNV-1a, then mulberry32). */
export function randomFrom(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What to draw for a name, on a 100 by 100 square with its middle at 0, 0. */
export function avatarFor(name) {
  const next = randomFrom((name || '?').trim().toLowerCase());
  const pick = (list) => list[Math.floor(next() * list.length)];
  const [ground, ink, accent] = pick(COLOURS);
  const shape = pick(SHAPES);
  const folds = shape === 'petals' ? pick([5, 6, 7, 8]) : pick([3, 4, 5, 6]);
  const parts = Array.from({ length: 4 }, () => next());
  return { ground, ink, accent, shape, folds, turn: Math.round(next() * 90), parts };
}
