// How an interviewer acts: where the head goes, and what the face does, while talking, listening and thinking.
// No 3D code here, so it can be tested on its own. Angles are in radians, distances in centimetres, expressions from 0 to 1.
// The timing follows measurements of real people in an interview: the head turns in about half a second and then holds still.
// Never a slow drift from side to side, which looks like dancing. Only a listener drifts, and only back to the middle.

import { VISEMES } from './lipSync';

const VOWELS = new Set(['aa', 'E', 'I', 'O', 'U'].map((v) => VISEMES.indexOf(v)));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const WARM = /^(hi|hello|hey|welcome|thanks|thank you|great|good|nice|well done|congratulations|lovely|excellent)\b|\b(thank you|thanks|nice to meet|well done|good luck|great chat|good idea)\b/i;
const SERIOUS = /\b(fail(ed|ure)?|mistakes?|conflicts?|conflicting|disagree\w*|difficult|hard(er|est)?|struggl\w+|pressure|weakness\w*|lost|wrong|stress\w*|criticism|error|cannot)\b/i;
const ASKING = /\?\s*$|^(tell me|explain|describe|design|walk me|give me|talk me|imagine|suppose)\b/i;

/** The feeling a sentence is said with: warm | serious | asking | plain. */
export function toneOf(sentence) {
  const s = sentence.trim();
  if (WARM.test(s)) return 'warm';
  if (SERIOUS.test(s)) return 'serious';
  return ASKING.test(s) ? 'asking' : 'plain';
}

/** Reads one spoken line ahead of time: where its phrases start and end, which sounds are stressed, and how each sentence feels. */
export function planSpeech(cues, text = '') {
  if (!cues?.length) return null;
  const phrases = [];
  cues.forEach(([, from, to]) => {
    const last = phrases.at(-1);
    if (last && from - last.to < 0.06) last.to = to; else phrases.push({ from, to });
  });
  const end = cues.at(-1)[2];
  const beats = [];
  cues.filter(([v, from, to]) => VOWELS.has(v) && to - from >= 0.095).sort((a, b) => (b[2] - b[1]) - (a[2] - a[1]))
    .forEach(([, from]) => { if (beats.every((b) => Math.abs(b - from) > 0.9)) beats.push(from); });
  beats.sort((a, b) => a - b);
  // Sentences share the time by their length, which is close enough for a change of face.
  const parts = text.match(/[^.!?]+[.!?]*\s*/g) || [''];
  const letters = parts.reduce((n, p) => n + p.length, 0) || 1;
  let at = cues[0][1];
  const sentences = parts.map((p) => { const from = at; at += (p.length / letters) * (end - cues[0][1]); return { from, to: at, tone: toneOf(p), asks: ASKING.test(p.trim()) }; });
  // People blink at the end of a sentence. Each one ends at the pause nearest to where it should be.
  const ends = phrases.map((p) => p.to);
  const stops = [...new Set(sentences.map((x) => ends.reduce((best, e) => (Math.abs(e - x.to) < Math.abs(best - x.to) ? e : best), end)))];
  return { phrases, beats, sentences, stops, end };
}

/**
 * Moves to a new place in about half a second, without a jerk at the start or a swing at the end.
 * fastest: a long way takes longer instead of going faster, so coming back is as calm as going out.
 */
const glide = (speed, fastest = 1e3) => ({
  x: 0, v: 0, soft: 0, to: 0,
  step(dt) {
    this.soft += clamp((this.to - this.soft) * (1 - Math.exp(-dt * speed * 1.6)), -fastest * dt, fastest * dt);
    this.v += (speed * speed * (this.soft - this.x) - 2 * speed * this.v) * dt;
    this.x += this.v * dt;
    return this.x;
  },
});

/** A short lift that comes quickly and leaves slowly: a nod, or raised brows. */
const lift = (p) => { if (p <= 0 || p >= 1) return 0; const q = p < 0.3 ? p / 0.3 : p < 0.5 ? 1 : (1 - p) / 0.5; return q * q * (3 - 2 * q); };

// How long each pose is held, and how far the head goes from facing the user.
const POSE = {
  talk: { hold: [3.2, 5], size: 0.8 },
  listen: { hold: [2.8, 5.5], size: 0.36 },
  think: { hold: [1.6, 2.8], size: 0.6 },
  idle: { hold: [3.5, 6.5], size: 0.32 },
};
// The face behind each mood. The portraits smile a little on their own; `rest` takes that smile away.
const FACE = {
  warm: { smile: 0.5, rest: 0, squint: 0.35, browDown: 0 },
  plain: { smile: 0, rest: 0.6, squint: 0.1, browDown: 0 },
  asking: { smile: 0, rest: 0.55, squint: 0.05, browDown: 0 },
  serious: { smile: 0, rest: 0.8, squint: 0.1, browDown: 0.3 },
  listen: { smile: 0, rest: 0.62, squint: 0.05, browDown: 0.02 },
  keen: { smile: 0, rest: 0.75, squint: 0.35, browDown: 0.42 },
  think: { smile: 0, rest: 0.65, squint: 0.2, browDown: 0.35 },
  idle: { smile: 0, rest: 0.15, squint: 0, browDown: 0 },
};
const BLINK = 0.26;
// Never two blinks close together. After this long the eyes may blink, but in a sentence they wait for its end.
const BLINK_GAP = 2.1;
// The chest starts to turn this long after the head, and the shoulders go a third to half as far.
const BODY_LATE = 0.1;

/** wake: above 1 the eyes open sooner after a blink, for a face whose lids hang lower. The blink takes as long as before.
 * steady: small turns while talking too, always back to the middle, for a face where a big turn looks like sliding.
 * even: those small turns keep coming, so the head never rests for long.
 * early: a blink two to three seconds after the conversation starts, when people look most closely. */
export function createPerformance(random = Math.random, { wake = 1, steady = false, even = false, early = false } = {}) {
  const between = (a, b) => a + (b - a) * random();
  const s = { look: glide(9, 0.145), nod: glide(9), tilt: glide(7.5, 0.1), side: glide(5.5), forward: glide(2.6), twist: glide(6), dip: glide(6), left: glide(6), right: glide(6), gazeX: glide(38), gazeY: glide(38) };
  const face = { smile: 0, rest: 0.15, squint: 0, browDown: 0 };
  const out = { breath: 0 };
  let nods = [];
  let brows = [];
  let t = 0;
  let kind = 'idle';
  let poseAt = 0;
  let posedAt = -9;
  let blinkAt = 1.2;
  let blinkFrom = -9;
  let plannedAt = -9;
  let firstAt = Infinity;
  let trail = [];
  let acts = [];
  let actAt = 0;
  let breathAt = 0;
  let breathLen = 4.6;
  let gazeAt = 0;
  let plan = null;
  let before = -1;
  let askedAt = -9;
  let warmUntil = -9;
  let keenUntil = -9;
  let aim = { look: 0, tilt: 0, at: -9 };
  let heard = 0;
  let quiet = 0;
  let nodAt = -9;
  let energy = 0;

  // Mostly every three or four seconds, sometimes much longer: an even beat looks like a machine.
  // One that comes too soon after the early blink is left out, but keeps its place in the plan, so the rest stays the same.
  const blink = () => {
    if (t - plannedAt <= BLINK_GAP) return;
    plannedAt = t;
    blinkAt = t + 2.3 + 6.5 * random() ** 1.9;
    if (t - blinkFrom > BLINK_GAP) blinkFrom = t;
  };
  const lookAway = (x, y, long) => { gazeAt = t + long; s.gazeX.to = (random() < 0.5 ? -1 : 1) * x; s.gazeY.to = y; };
  const nod = (size, len = 0.42, at = t) => nods.push({ at, len, size });
  const brow = (size, len = 0.6, at = t) => brows.push({ at, len, size });
  // While listening a turn is held for a moment, then the head drifts back to the middle.
  const drifts = () => kind === 'listen' || (steady && kind === 'talk');
  const settle = () => {
    if (Math.abs(s.look.to) <= 0.012) return;
    aim = { look: s.look.to, tilt: s.tilt.to, at: t + 0.7 };
    if (even) poseAt = aim.at + 2.8 + between(0.1, 1.9);
  };
  // Back in the middle, and rested there for a moment.
  const centred = () => Math.abs(s.look.to) <= 0.012 && t > aim.at + 2.8;
  const pose = (fresh = false) => {
    const { hold } = POSE[kind];
    const size = POSE[kind].size * (steady && kind === 'talk' ? 0.42 : 1);
    poseAt = t + between(...hold);
    posedAt = t;
    const was = s.look.to;
    // From the side mostly back to facing the user, never straight across to the other side: that looks like swaying.
    const aside = Math.abs(was) > 0.03;
    const chance = random();
    const facing = even && drifts() && !fresh ? false : chance < (aside ? 0.75 : 0.4);
    const either = random() < 0.5 ? -1 : 1;
    const way = aside ? Math.sign(was) : either;
    const look = way * (facing ? between(0, 0.025) : between(0.055, 0.13)) * size;
    s.nod.to = between(-0.03, 0.045) * size;
    const tilt = (facing ? between(-0.02, 0.02) : -way * between(0, 0.05)) * size;
    // A listener who is still turned away is already on the way back.
    if (!drifts() || centred()) { s.look.to = look; s.tilt.to = tilt; } else if (even) poseAt = Math.min(poseAt, aim.at + 2.9);
    settle();
    s.forward.to = kind === 'talk' ? between(0.6, 1.8) : kind === 'listen' ? between(1.4, 2.2) : between(-0.3, 0.3);
    if (kind !== 'talk' && Math.abs(s.look.to - was) > 0.05 && random() < 0.4) blink();
  };

  // One round of signs of interest, last one first. A change of face at least every third time, so no expression stays for long.
  const round = () => {
    const mix = (list) => list.map((a) => [random(), a]).sort((a, b) => a[0] - b[0]).map(([, a]) => a);
    const [face1, face2] = mix(['smile', 'keen']); const [a, b, c] = mix(['nod', 'brow', 'away']);
    return [a, face1, b, face2, c];
  };

  /** now: seconds into the line being said, or null. plan: from planSpeech. level (0 to 1): how loud the user is. */
  return function step(since, { mode = 'idle', now = null, plan: next = null, level = 0 } = {}) {
    // The first picture can carry an earlier time than the one before it. Time only goes forward here.
    const dt = Math.max(0, since);
    t += dt;
    const talking = now !== null && Boolean(next);
    if (next !== plan) { plan = next; before = -1; }
    const want = talking ? 'talk' : mode === 'listening' ? 'listen' : mode === 'thinking' ? 'think' : 'idle';
    if (want !== kind) {
      // Not always after the same time, and without using up a random number, so nothing else changes.
      if (early && kind === 'idle') firstAt = t + 2.2 + ((t * 7.3) % 1) * 0.8;
      // The user has finished: a slow nod and a small smile, before thinking about it.
      if (kind === 'listen' && want === 'think') { nod(0.06, 0.8); warmUntil = t + 1.3; }
      kind = want; heard = 0; quiet = 0; acts = ['brow', 'smile', 'keen', 'nod', 'away']; actAt = t + 1.2; pose(true);
    }

    let mood = kind;
    if (talking) {
      const passed = (x) => x > before && x <= now;
      const sentence = plan.sentences.find((p) => now < p.to) || plan.sentences.at(-1);
      mood = sentence.tone;
      plan.phrases.forEach((p) => {
        if (passed(p.from - 0.12) && p.to - p.from > 0.5) {
          if (t - posedAt > 2.8) pose();
          // People look away for a moment to find their words, and come back before the end.
          if (p.to - p.from > 1.5 && random() < 0.35) lookAway(between(0.08, 0.13), between(0.02, 0.07), between(0.45, 0.8));
        }
        if (passed(p.to) && t > blinkAt + 1.2) blink();
      });
      if (plan.stops.some((x) => passed(x - 0.04)) && random() < 0.85) blink();
      plan.beats.forEach((b) => {
        if (!passed(b - 0.06)) return;
        if (random() < 0.7) nod(between(0.016, 0.032));
        if (random() < 0.5) brow(between(0.4, 0.85));
        s[random() < 0.5 ? 'left' : 'right'].v += between(1.6, 3);
      });
      // The end of a question: face the user, brows up, and wait like that for the answer.
      if (sentence.asks && passed(plan.end - 0.6)) { askedAt = t; pose(); poseAt = t + 2.4; if (steady) aim = { look: 0, tilt: 0, at: -9 }; s.look.to = 0; s.tilt.to = (random() < 0.5 ? -1 : 1) * between(0.03, 0.05); s.nod.to = 0.01; s.gazeX.to = 0; s.gazeY.to = 0; gazeAt = t + 1.5; }
      before = now;
    } else if (kind === 'listen') {
      if (level > 0.12) { heard += dt; quiet = 0; } else quiet += dt;
      // A clear nod when the user pauses. A small nod just before may delay it a moment, but never replaces it.
      if (t - nodAt > 0.55 && heard > 1.4 && quiet > 0.3) {
        nodAt = t; heard = 0;
        nod(between(0.068, 0.082), 0.7); if (random() < 0.6) nod(0.04, 0.5, t + 0.5);
        if (random() < 0.35 && t > keenUntil) warmUntil = t + 1.6;
      }
      // In between, one small sign of interest at a time, in a new order each round, so the face is never empty.
      if (t > actAt) {
        if (!acts.length) acts = round();
        const a = acts.pop();
        actAt = t + between(1.5, 2.9);
        if (a === 'nod') { if (t - nodAt > 1.4 && (heard < 1.4 || level > 0.12)) { nodAt = t; nod(between(0.035, 0.044), 0.62); } else actAt = t; }
        if (a === 'brow') brow(between(0.6, 0.9), between(0.9, 1.3));
        // The head goes a little way with the eyes, unless it is still coming back from the last turn.
        if (a === 'away') { lookAway(between(0.3, 0.38), between(0.04, 0.12), between(0.8, 1.1)); if (centred()) { s.look.to = Math.sign(s.gazeX.to) * between(0.033, 0.045); settle(); } }
        if (a === 'smile') warmUntil = t + between(1.7, 2.4);
        // Following closely: the smile goes and the brows draw in a little.
        if (a === 'keen') { keenUntil = t + between(1.8, 2.6); warmUntil = -9; }
      }
    }
    if (t > poseAt) pose();
    if (drifts() && t > aim.at && t < aim.at + 2.1) { const left = clamp(1 - (t - aim.at) / 2); s.look.to = aim.look * left; s.tilt.to = aim.tilt * left; }
    if (t > firstAt && t - blinkFrom > BLINK_GAP) { blinkFrom = t; firstAt = Infinity; }
    // In the middle of a sentence a blink waits for the end, but not for ever.
    if (t > blinkAt + (talking ? 3.4 : 0)) blink();

    // The eyes rest on the user, with tiny jumps. Thinking takes them up and away.
    if (t > gazeAt) {
      gazeAt = t + between(0.7, 2.3);
      const up = kind === 'think' && random() < 0.75;
      s.gazeX.to = up ? between(0.09, 0.15) : between(-0.016, 0.016);
      s.gazeY.to = up ? between(-0.08, -0.03) : between(-0.008, 0.008);
    }

    // The body follows the head: later, slower and less.
    trail.push([t, s.look.x, out.nod || 0]);
    while (trail.length > 1 && trail[1][0] <= t - BODY_LATE) trail.shift();
    // While listening the head turns less, so the shoulders go along with more of each turn.
    const along = kind === 'talk' ? 1 : 1.4;
    s.twist.to = trail[0][1] * 1.05 * along;
    s.side.to = trail[0][1] * 10 * along;
    // A nod takes the shoulders down a little.
    s.dip.to = clamp(trail[0][2] * 2.5, -0.1, 0.2);
    // Small steps keep the movement steady when the browser drops frames.
    const parts = Math.max(1, Math.ceil(dt / 0.012));
    s.left.to = 0; s.right.to = 0;
    for (let i = 0; i < parts; i += 1) Object.keys(s).forEach((k) => { out[k] = s[k].step(dt / parts); });
    nods = nods.filter((n) => t < n.at + n.len);
    brows = brows.filter((n) => t < n.at + n.len);
    out.nod += nods.reduce((sum, n) => sum + n.size * lift((t - n.at) / n.len), 0);

    const goal = t < warmUntil ? { ...FACE[mood], smile: 0.55, rest: 0, browDown: 0 } : kind === 'listen' && t < keenUntil ? FACE.keen : FACE[mood];
    Object.keys(face).forEach((k) => { face[k] += (goal[k] - face[k]) * (1 - Math.exp(-dt * 3.2)); out[k] = face[k]; });
    const asked = clamp((t - askedAt) / 0.2) * clamp((askedAt + 1.7 - t) / 0.5) * 0.6;
    energy = Math.max(asked, ...brows.map((n) => n.size * lift((t - n.at) / n.len)));
    out.browUp = clamp(energy);
    const p = (t - blinkFrom) / BLINK;
    out.lid = p >= 1 ? 0 : p < 0.32 ? p / 0.32 : p < 0.45 ? 1 : (1 - (p - 0.45) / 0.55) ** wake;

    // In faster than out. Talking takes shorter breaths.
    breathAt += dt / breathLen;
    if (breathAt >= 1) { breathAt -= 1; breathLen = (kind === 'talk' ? 3.7 : 4.8) * between(0.88, 1.14); }
    const b = breathAt;
    const chest = b < 0.38 ? Math.sin((b / 0.38) * Math.PI * 0.5) : 0.5 + 0.5 * Math.cos(((b - 0.38) / 0.62) * Math.PI);
    out.breath += (chest - out.breath) * (1 - Math.exp(-dt * 6));
    return out;
  };
}
