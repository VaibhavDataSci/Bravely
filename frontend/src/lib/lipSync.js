// Turns "which sound, when" into mouth shapes. No 3D code here, so it can be tested on its own.

export const VISEMES = ['PP', 'FF', 'TH', 'DD', 'KK', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U'];
const VOWEL = new Set(['aa', 'E', 'I', 'O', 'U']);
// How far each shape opens. People barely open their mouths in a calm talk: more than this looks startled.
const STRENGTH = { PP: 1, FF: 0.9, TH: 0.65, DD: 0.55, KK: 0.5, CH: 0.75, SS: 0.6, nn: 0.5, RR: 0.6, aa: 0.3, E: 0.36, I: 0.4, O: 0.42, U: 0.8 };
// How round each sound makes the lips. "w" and "oo" are the shape U.
const ROUND = { O: 1.9, U: 1.15, CH: 0.5, RR: 0.4 };
// The mouth gets into position before the sound is heard, and leaves it slowly.
const LEAD = 0.08;
const TAIL = 0.09;
// "m", "b" and "p" press the lips together at least this long, or the eye never sees it.
const SHUT = 0.07;
// Measured against the recordings: the voice is quietest about 0.03 s before the time given for these sounds.
const EARLY = 0.03;

const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Mouth shapes at time t (seconds) for a list of [viseme number, start, end], sorted by start. */
export function mouthAt(cues, t, out = {}) {
  VISEMES.forEach((v) => { out[v] = 0; });
  let lips = 0;
  let shut = 0;
  for (const [i, at, to] of cues) {
    if (at - LEAD - EARLY > t) break;
    const press = VISEMES[i] === 'PP';
    // Lips snap shut faster than a vowel opens.
    const lead = press ? 0.055 : LEAD;
    const start = press ? at - EARLY : at;
    const end = press ? Math.max(to - EARLY, start + SHUT) : to;
    if (end + TAIL < t) continue;
    const v = VISEMES[i];
    // A stressed vowel is longer and opens wider; a short one hardly opens.
    const weight = VOWEL.has(v) ? 0.8 + 0.45 * smooth((end - start - 0.04) / 0.11) : 1;
    const w = STRENGTH[v] * weight * Math.min(smooth((t - start + lead) / lead), smooth((end + TAIL - t) / TAIL));
    out[v] = Math.max(out[v], w);
    if (v === 'PP') shut = Math.max(shut, w); else if (v === 'FF') lips = Math.max(lips, w);
  }
  // Lips that must close win over the open vowel on either side, or "b" and "m" never look right.
  // Neighbouring sounds share the mouth instead of adding up.
  const total = VISEMES.reduce((s, v) => s + (v === 'PP' || v === 'FF' ? 0 : out[v]), 0);
  const share = (1 - Math.max(shut, lips * 0.85)) / Math.max(1, total);
  VISEMES.forEach((v) => { if (v !== 'PP' && v !== 'FF') out[v] *= share; });
  out.FF *= 1 - shut;
  out.round = Math.min(1, Object.entries(ROUND).reduce((sum, [v, k]) => sum + out[v] * k, 0));
  return out;
}

/** Keeps a mouth opening natural: small ones pass as they are, big ones level off at `most`. */
export const softOpen = (gap, most) => (gap <= 0 ? 1 : (most * (1 - Math.exp(-gap / most))) / gap);

const LETTERS = [
  [/^(tch|ch|sh|dge|j)/, 'CH'], [/^(th)/, 'TH'], [/^(ph|f|v)/, 'FF'], [/^(ng|n|l)/, 'nn'], [/^(oo|ou|ew|w|u)/, 'U'], [/^(ee|ea|ie|i|y)/, 'I'],
  [/^(ai|ay|a)/, 'aa'], [/^(oa|ow|o)/, 'O'], [/^(e)/, 'E'], [/^(ck|k|g|qu|q|h)/, 'KK'], [/^(c(?=[eiy])|s|z|x)/, 'SS'], [/^(c)/, 'KK'], [/^(p|b|m)/, 'PP'], [/^(t|d)/, 'DD'], [/^(r)/, 'RR'],
];

/** Rough mouth shapes for one word, for the browser's own voice, which only says when each word starts. */
export function cuesForWord(word, at = 0) {
  let rest = word.toLowerCase().replace(/[^a-z]/g, '').replace(/([^aeiou])e$/, '$1');
  let t = at;
  const cues = [];
  while (rest) {
    const hit = LETTERS.find(([re]) => re.test(rest));
    if (!hit) { rest = rest.slice(1); continue; }
    const [re, v] = hit;
    const long = VOWEL.has(v) ? 0.11 : 0.065;
    cues.push([VISEMES.indexOf(v), t, t + long]);
    t += long;
    rest = rest.slice(rest.match(re)[0].length).replace(new RegExp(`^${rest[0]}(?=${rest[0]})`), '');
  }
  return cues;
}

/** Mouth shapes for a whole line, for the browser's own voice. `words` says at which letter and time each word starts. */
export function cuesForText(text) {
  const cues = [];
  const words = [];
  let t = 0;
  for (const m of text.matchAll(/\S+/g)) {
    words.push([m.index, t]);
    const own = cuesForWord(m[0], t);
    cues.push(...own);
    t = own.length ? own.at(-1)[2] : t + 0.25;
    if (/[.!?]$/.test(m[0])) t += 0.45; else if (/[,;:]$/.test(m[0])) t += 0.22; else t += 0.02;
  }
  return { cues, words };
}
