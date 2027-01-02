// Turns what the camera worker read during one answer into the few numbers that go in the report.
// It counts what can be seen: where somebody faced, if they leaned, how often they smiled. It never guesses a feeling.

// How far from the usual direction still counts as the screen, in degrees. A laptop screen fills about 16 to each side.
const TURN = 24, NOD = 17;
// Leaning and smiling must last this long to count, in seconds.
const LEAN = 9, LEAN_FOR = 2, SMILE = 0.3, SMILE_FOR = 0.5;
// Looks away shorter than this are blinks, or a glance everybody makes.
const GLANCE = 0.7;
// With less than this to go on, nothing is said about an answer.
const ENOUGH = 5, SEEN_SHARE = 0.6;
const MAX_GAP = 1.5;

export const ON = 1, AWAY = 0, UNSEEN = 2;

const middle = (list) => { const s = list.filter((v) => v != null).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const round = (n) => Math.round(n * 10) / 10;

/** How somebody sits and looks while the interviewer is asking. Null until enough of it was seen. */
export function usual(readings) {
  const seen = readings.filter((r) => r.seen);
  if (seen.length < 8) return null;
  return { turn: middle(seen.map((r) => r.turn)), nod: middle(seen.map((r) => r.nod)), smile: middle(seen.map((r) => r.smile)), lean: middle(seen.map((r) => r.lean)) };
}

/** Joins readings into stretches: [{ state, sec }]. `of` gives the state of a reading. */
function stretches(readings, of) {
  const out = [];
  readings.forEach((r, i) => {
    const next = readings[i + 1];
    const sec = next ? Math.min(MAX_GAP, (next.at - r.at) / 1000) : 0.25;
    const state = of(r);
    if (out.at(-1)?.state === state) out.at(-1).sec += sec; else out.push({ state, sec });
  });
  return out;
}

/** Gives short stretches to the one before them. */
function smooth(list, min) {
  const out = [];
  for (const s of list) {
    if (out.length && (s.sec < min || s.state === out.at(-1).state)) out.at(-1).sec += s.sec; else out.push({ ...s });
  }
  return out;
}

const long = (list, state, min) => list.filter((s) => s.state === state && s.sec >= min);
const total = (list) => list.reduce((n, s) => n + s.sec, 0);

/**
 * The numbers for one answer, or null when the camera saw too little of it.
 * { runs: [[seconds, ON | AWAY | UNSEEN]], left, right, smiles }. left and right are seconds leaned to the person's own left and right.
 */
export function lookOf(readings, base) {
  const usually = base ?? usual(readings);
  if (!usually) return null;
  const { turn, nod, smile, lean } = usually;
  const runs = smooth(stretches(readings, (r) => (!r.seen ? UNSEEN : Math.abs(r.turn - turn) > TURN || Math.abs(r.nod - nod) > NOD ? AWAY : ON)), GLANCE);
  const all = total(runs), seen = total(runs.filter((r) => r.state !== UNSEEN));
  if (seen < ENOUGH || seen / all < SEEN_SHARE) return null;
  // The picture is not mirrored, so the person's own left is on its right side.
  const side = stretches(readings, (r) => (!r.seen || r.lean == null || lean == null || Math.abs(r.lean - lean) < LEAN ? 0 : r.lean > lean ? 'left' : 'right'));
  const smiling = stretches(readings, (r) => (r.seen && r.smile > Math.max(0.45, smile + SMILE) && Math.abs(r.nod - nod) <= NOD ? 1 : 0));
  return {
    runs: strip(runs.map((r) => [r.sec, r.state]), 40).map(([sec, state]) => [round(sec), state]),
    left: round(total(long(side, 'left', LEAN_FOR))), right: round(total(long(side, 'right', LEAN_FOR))),
    smiles: long(smiling, 1, SMILE_FOR).length,
  };
}

/** Draws runs again with at most `cells` pieces, each showing what there was most of in it. The total time stays the same. */
export function strip(runs, cells) {
  const all = runs.reduce((n, [sec]) => n + sec, 0);
  if (runs.length <= cells || !all) return runs;
  const each = all / cells, out = [];
  let i = 0, left = runs[0][0];
  for (let c = 0; c < cells; c += 1) {
    const share = [0, 0, 0];
    for (let need = each; need > 1e-9 && i < runs.length;) {
      const part = Math.min(need, left);
      share[runs[i][1]] += part; need -= part; left -= part;
      if (left <= 1e-9) { i += 1; left = runs[i]?.[0] ?? 0; }
    }
    const state = share.indexOf(Math.max(...share));
    if (out.at(-1)?.[1] === state) out.at(-1)[0] += each; else out.push([each, state]);
  }
  return out;
}

/** Several answers together, for a part of a long interview. */
export function joined(looks) {
  const some = looks.filter(Boolean);
  if (!some.length) return null;
  const sum = (key) => round(some.reduce((n, l) => n + l[key], 0));
  return { runs: some.flatMap((l) => l.runs), left: sum('left'), right: sum('right'), smiles: sum('smiles') };
}

/** Of the time the face was seen, how much of it faced the screen, in percent. */
export function onScreen({ runs }) {
  const of = (state) => runs.reduce((n, [sec, s]) => n + (s === state ? sec : 0), 0);
  const on = of(ON), away = of(AWAY);
  return on + away ? Math.round((100 * on) / (on + away)) : null;
}
