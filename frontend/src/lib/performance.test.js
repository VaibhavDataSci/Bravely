import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cuesForText } from './lipSync';
import { createPerformance, planSpeech, toneOf } from './performance';
import { greeting, QUESTIONS } from './script';
import { lineKey, unpack } from './voice';

const seeded = (n = 7) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
const DEG = 180 / Math.PI;
const book = JSON.parse(readFileSync('public/interviewers/meera/lines.json', 'utf8'));
const lines = Object.values(QUESTIONS).flat().map(([text]) => text);

/** Says the recorded questions one after another for a minute or so and keeps every frame. */
function talk({ dt = 1 / 60, seed = 7, steady = false } = {}) {
  const act = createPerformance(seeded(seed), { steady }); const frames = [];
  lines.forEach((text) => {
    const plan = planSpeech(unpack(book[lineKey(text)]), text);
    for (let now = 0; now < plan.end + 0.2; now += dt) frames.push({ ...act(dt, { mode: 'speaking', now, plan }) });
  });
  return frames;
}
function wait(mode, { seconds = 60, dt = 1 / 60, level = () => 0, seed = 7 } = {}) {
  const act = createPerformance(seeded(seed)); const frames = [];
  for (let t = 0; t < seconds; t += dt) frames.push({ ...act(dt, { mode, level: level(t) }) });
  return frames;
}
const speeds = (frames, dt = 1 / 60) => frames.slice(1).map((f, i) => (Math.hypot(f.look - frames[i].look, f.nod - frames[i].nod, f.tilt - frames[i].tilt) * DEG) / dt);
const spread = (frames, key) => { const v = frames.map((f) => f[key]).sort((a, b) => a - b); return v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)]; };
// The average of several runs: how far one run goes is partly chance.
const SEEDS = [3, 7, 11, 19, 23, 31];
const usual = (run, key) => SEEDS.reduce((sum, seed) => sum + spread(run(seed), key), 0) / SEEDS.length;
const starts = (frames, key, over) => frames.filter((f, i) => i && f[key] > over && frames[i - 1][key] <= over).length;

describe('while talking', () => {
  const frames = talk(); const minutes = frames.length / 3600;
  it('turns the head like a person: real turns, with stillness in between', () => {
    const v = speeds(frames);
    const turn = usual((seed) => talk({ seed }), 'look') * DEG;
    // Not more: the shoulders carry part of the turn.
    expect(turn).toBeGreaterThan(5);
    expect(turn).toBeLessThan(12);
    const still = v.filter((x) => x < 6).length / v.length;
    expect(still).toBeGreaterThan(0.5);
    expect(still).toBeLessThan(0.85);
  });
  it('keeps the body steady, so it never sways', () => {
    expect(Math.max(...frames.map((f) => Math.abs(f.side)))).toBeLessThan(1.1);
    expect(Math.max(...frames.map((f) => Math.abs(f.look))) * DEG).toBeLessThan(9);
    expect(Math.max(...speeds(frames))).toBeLessThan(60);
  });
  it('turns back as calmly as it turns away, however far it has to go', () => {
    [3, 7, 11, 19].forEach((seed) => {
      const look = talk({ seed }).map((f) => f.look); const v = look.slice(1).map((x, i) => (x - look[i]) * 60);
      const away = Math.max(...v.map((x, i) => (Math.sign(x) === Math.sign(look[i]) ? Math.abs(x) : 0))); const back = Math.max(...v.map((x, i) => (Math.sign(x) !== Math.sign(look[i]) ? Math.abs(x) : 0)));
      expect(back).toBeLessThan(0.19);
      expect(back / away).toBeLessThan(1.35);
    });
  });
  it('can be steady: in every run the head stays near the middle and always comes back', () => {
    for (let seed = 3; seed < 43; seed += 1) {
      let aside = 0; let longest = 0;
      talk({ seed, dt: 1 / 30, steady: true }).forEach((f) => { expect(Math.abs(f.look)).toBeLessThan(0.05); aside = Math.abs(f.look) > 0.015 ? aside + 1 / 30 : 0; longest = Math.max(longest, aside); });
      expect(longest).toBeLessThan(3.3);
    }
  });
  it('can be even too: never far, no lean held for more than a second, never still for ten seconds', () => {
    SEEDS.forEach((seed) => {
      const act = createPerformance(seeded(seed), { steady: true, even: true }); const look = [];
      lines.forEach((text) => {
        const plan = planSpeech(unpack(book[lineKey(text)]), text);
        for (let now = 0; now < plan.end + 0.3; now += 1 / 30) look.push(act(1 / 30, { mode: 'speaking', now, plan }).look);
        for (let t = 0; t < 8; t += 1 / 30) look.push(act(1 / 30, { mode: 'listening', level: t % 4 < 3 ? 0.4 : 0 }).look);
      });
      expect(Math.max(...look.map(Math.abs))).toBeLessThan(0.05);
      let hold = 0; let longest = 0;
      look.forEach((x, i) => { hold = i && Math.abs(x) > 0.015 && Math.abs(x - look[i - 1]) * 30 < 0.005 ? hold + 1 / 30 : 0; longest = Math.max(longest, hold); });
      expect(longest).toBeLessThan(1);
      for (let a = 60; a + 300 < look.length; a += 60) { const part = look.slice(a, a + 300); expect(Math.max(...part) - Math.min(...part)).toBeGreaterThan(0.012); }
    });
  });
  it('never swings from one side straight to the other', () => {
    // One long speech, because every question ends facing the user anyway.
    const text = 'We start with your work so far, then we look at one problem together, and after that you can take a short break. '.repeat(12);
    const { cues } = cuesForText(text); const plan = planSpeech(cues, text); const across = [];
    SEEDS.forEach((seed) => {
      const act = createPerformance(seeded(seed)); let side = 0; let left = 0;
      for (let now = 0; now < plan.end; now += 1 / 60) {
        const x = act(1 / 60, { mode: 'speaking', now, plan }).look * DEG;
        if (Math.abs(x) > 2.5) { if (side && Math.sign(x) !== side) across.push(now - left); side = Math.sign(x); left = now; }
      }
    });
    expect(across.length).toBeGreaterThan(5);
    expect(Math.min(...across)).toBeGreaterThan(1.8);
  });
  it('lifts the brows on some stressed words, and blinks as often as people do', () => {
    expect(starts(frames, 'browUp', 0.3) / minutes).toBeGreaterThan(7);
    expect(starts(frames, 'browUp', 0.3) / minutes).toBeLessThan(56);
    expect(starts(frames, 'lid', 0.9) / minutes).toBeGreaterThan(10);
    expect(starts(frames, 'lid', 0.9) / minutes).toBeLessThan(26);
  });
  it('stays inside the same limits on a slow computer', () => {
    const slow = talk({ dt: 0.1 });
    expect(Math.max(...slow.map((f) => Math.abs(f.look))) * DEG).toBeLessThan(9);
    expect(Math.max(...slow.map((f) => Math.abs(f.nod))) * DEG).toBeLessThan(8);
  });
});

describe('blinks', () => {
  // Every blink of twelve long talks, and the times the sentences really end. One talk alone can be even by chance.
  const blinks = []; const stops = []; const gaps = []; let t = 0;
  for (let seed = 3; seed < 15; seed += 1) {
    const act = createPerformance(seeded(seed)); let lid = 0; let last = null;
    lines.forEach((text) => {
      const plan = planSpeech(unpack(book[lineKey(text)]), text);
      stops.push(...plan.stops.map((x) => t + x));
      for (let now = 0; now < plan.end + 0.8; now += 1 / 60) { t += 1 / 60; const f = act(1 / 60, { mode: 'speaking', now: now < plan.end + 0.3 ? now : null, plan }); if (f.lid > 0.5 && lid <= 0.5) { blinks.push(t); if (last) gaps.push(t - last); last = t; } lid = f.lid; }
    });
  }
  it('never come close together, and never on an even beat', () => {
    expect(Math.min(...gaps)).toBeGreaterThan(2);
    const mean = gaps.reduce((a, b) => a + b) / gaps.length;
    expect(Math.sqrt(gaps.reduce((s, g) => s + (g - mean) ** 2, 0) / gaps.length) / mean).toBeGreaterThan(0.2);
    expect(60 / mean).toBeGreaterThan(10);
    expect(60 / mean).toBeLessThan(26);
  });
  it('can come early: always in the first three and a half seconds, and still never two close together', () => {
    for (let seed = 3; seed < 43; seed += 1) {
      ['speaking', 'listening'].forEach((mode) => {
        const act = createPerformance(seeded(seed), { early: true }); const text = lines[seed % lines.length]; const plan = planSpeech(unpack(book[lineKey(text)]), text); const at = []; let lid = 0;
        for (let t = 0; t < seed / 9; t += 1 / 30) lid = act(1 / 30, { mode: 'idle' }).lid;
        for (let t = 0; t < 12; t += 1 / 30) { const f = act(1 / 30, { mode, now: mode === 'speaking' && t < plan.end ? t : null, plan: mode === 'speaking' ? plan : null }); if (f.lid > 0.5 && lid <= 0.5) at.push(t); lid = f.lid; }
        expect(at[0]).toBeLessThan(3.5);
        at.slice(1).forEach((x, i) => expect(x - at[i]).toBeGreaterThan(2));
      });
    }
  });
  it('can open the eyes sooner, in the same time overall', () => {
    const lids = (wake) => { const act = createPerformance(seeded(), { wake }); return Array.from({ length: 1200 }, () => act(1 / 60, { mode: 'idle' }).lid); };
    const plain = lids(1); const awake = lids(1.9);
    expect(awake.filter((x) => x > 0).length).toBe(plain.filter((x) => x > 0).length);
    expect(awake.filter((x) => x > 0.3).length).toBeLessThan(plain.filter((x) => x > 0.3).length);
  });
  it('mostly come at the end of a sentence', () => {
    const near = blinks.filter((b) => stops.some((x) => b - x > -0.2 && b - x < 0.4)).length;
    expect(near / blinks.length).toBeGreaterThan(0.6);
  });
});

describe('the body', () => {
  it('follows the head a little later, and goes much less far', () => {
    const frames = talk(); const look = frames.map((f) => f.look); const twist = frames.map((f) => f.twist);
    const match = (lag) => look.reduce((s, x, i) => s + x * (twist[i + lag] ?? 0), 0);
    const lags = Array.from({ length: 60 }, (_, i) => i); const best = lags.reduce((a, b) => (match(b) > match(a) ? b : a)) / 60;
    expect(best).toBeGreaterThan(0.15);
    expect(best).toBeLessThan(0.75);
    expect(spread(frames, 'twist') / spread(frames, 'look')).toBeGreaterThan(0.2);
    expect(spread(frames, 'twist') / spread(frames, 'look')).toBeLessThan(1.1);
  });
  it('goes along with the head while listening too, without swaying', () => {
    const f = wait('listening');
    expect(spread(f, 'side')).toBeGreaterThan(0.35);
    expect(Math.max(...f.map((x) => Math.abs(x.side)))).toBeLessThan(1.1);
  });
  it('sinks a little with a nod', () => {
    const f = wait('listening', { level: (t) => (t % 6 < 4.5 ? 0.4 : 0) });
    expect(Math.max(...f.map((x) => x.dip))).toBeGreaterThan(0.05);
    expect(Math.max(...f.map((x) => x.dip))).toBeLessThan(0.21);
  });
  it('has lashes and round lips in both faces', () => {
    ['meera', 'arjun'].forEach((who) => {
      const face = JSON.parse(readFileSync(`public/interviewers/${who}/head/face.json`, 'utf8')); const lash = face.parts.find((p) => p.name === 'lash');
      expect(face.morphs).toContain('round');
      // The lashes hang on the lid, so they need its blink.
      expect(lash.M.blink).toHaveLength(2);
      expect(readFileSync(`public/interviewers/${who}/head/lash.webp`).length).toBeGreaterThan(1000);
    });
  });
  it('breathes slowly', () => {
    const f = wait('listening', { seconds: 60 }); const breaths = starts(f, 'breath', 0.5);
    expect(breaths).toBeGreaterThanOrEqual(10);
    expect(breaths).toBeLessThanOrEqual(16);
  });
});

describe('while listening', () => {
  it('is much stiller than when talking', () => {
    const v = speeds(wait('listening'));
    expect(v.filter((x) => x < 6).length / v.length).toBeGreaterThan(0.78);
    expect(usual((seed) => wait('listening', { seed }), 'look')).toBeLessThan(usual((seed) => talk({ seed }), 'look') * 0.85);
  });
  it('is never an empty face: a nod, raised brows, a glance away and a soft smile keep coming', () => {
    const f = wait('listening', { level: (t) => (t % 6 < 4.5 ? 0.4 : 0) }).slice(60); const at = { nod: [], brow: [], away: [], smile: [], keen: [] };
    f.forEach((x, i) => { const b = f[i - 1]; if (!b) return; const t = i / 60;
      if (x.browUp > 0.25 && b.browUp <= 0.25) at.brow.push(t); if (Math.abs(x.gazeX) > 0.06 && Math.abs(b.gazeX) <= 0.06) at.away.push(t);
      if (x.browDown > 0.2 && b.browDown <= 0.2) at.keen.push(t); if (x.smile > 0.22 && b.smile <= 0.22) at.smile.push(t); if (x.nod - b.nod > 0.002 && f[i - 2] && b.nod - f[i - 2].nod <= 0.002) at.nod.push(t); });
    Object.entries(at).forEach(([, times]) => expect(times.length).toBeGreaterThanOrEqual(4));
    const all = Object.values(at).flat().sort((a, b) => a - b);
    expect(Math.max(...all.slice(1).map((x, i) => x - all[i]))).toBeLessThan(4.5);
    // Glances are short.
    expect(f.filter((x) => Math.abs(x.gazeX) > 0.06).length / f.length).toBeLessThan(0.25);
  });
  it('does not hold one smile: in any ten seconds the face relaxes, follows closely and smiles', () => {
    const f = wait('listening', { level: (t) => (t % 6 < 4.5 ? 0.4 : 0) });
    expect(f.filter((x) => x.smile > 0.2).length / f.length).toBeLessThan(0.45);
    for (let a = 60; a + 660 < f.length; a += 300) {
      const part = f.slice(a, a + 660);
      expect(Math.max(...part.map((x) => x.rest)) - Math.min(...part.map((x) => x.rest))).toBeGreaterThan(0.25);
    }
    expect(starts(f, 'browDown', 0.15)).toBeGreaterThanOrEqual(3);
  });
  it('never keeps the head to one side: it is back near the middle within about three seconds', () => {
    SEEDS.forEach((seed) => {
      let aside = 0; let longest = 0;
      wait('listening', { seed, level: (t) => (t % 4 < 3 ? 0.4 : 0) }).forEach((f) => { aside = Math.abs(f.look) > 0.015 ? aside + 1 / 60 : 0; longest = Math.max(longest, aside); });
      expect(longest).toBeGreaterThan(1);
      expect(longest).toBeLessThan(3.3);
    });
  });
  it('answers every pause with a clear nod, also when a small one came just before', () => {
    let pauses = 0; let answered = 0;
    SEEDS.forEach((seed) => {
      const nod = wait('listening', { seed, level: (t) => (t % 4 < 3 ? 0.4 : 0) }).map((f) => f.nod);
      for (let a = 3; a + 1.7 < 60; a += 4) { const part = nod.slice(a * 60, (a + 1.7) * 60); pauses += 1; if (Math.max(...part) - Math.min(...part) > 0.056) answered += 1; }
    });
    expect(answered).toBe(pauses);
  });
  it('nods clearly when the user pauses, not in the middle of a sentence', () => {
    const spoken = wait('listening', { seconds: 24, level: (t) => (t % 6 < 4.5 ? 0.4 : 0) });
    const dips = spoken.map((f, i) => [f.nod, (i / 60) % 6]).filter(([n]) => n > 0.066);
    expect(dips.length).toBeGreaterThan(0);
    dips.forEach(([, at]) => expect(at > 4.5 || at < 0.6).toBe(true));
  });
});

describe('the first picture', () => {
  it('has a number for everything, also when no time has passed yet', () => {
    const act = createPerformance(seeded()); act(0, { mode: 'idle' });
    Object.values(act(1 / 60, { mode: 'listening' })).forEach((x) => expect(Number.isFinite(x)).toBe(true));
  });
  it('stays in place when the first time step runs backwards, as it can in a browser', () => {
    const act = createPerformance(seeded()); act(-0.05, { mode: 'idle' });
    const f = act(1 / 60, { mode: 'idle' });
    ['look', 'nod', 'tilt', 'side', 'twist', 'dip'].forEach((k) => expect(Math.abs(f[k])).toBeLessThan(0.05));
  });
});

describe('the face', () => {
  const faceAfter = (text) => { const act = createPerformance(seeded()); const { cues } = cuesForText(text); const plan = planSpeech(cues, text); let f; for (let now = 0; now < plan.end * 0.8; now += 1 / 60) f = act(1 / 60, { mode: 'speaking', now, plan }); return { ...f }; };
  it('smiles for a hello and drops the smile for a hard question', () => {
    const hello = faceAfter(greeting('Meera')); const hard = faceAfter('Tell me about a time you failed and what you learned.');
    expect(hello.smile).toBeGreaterThan(0.3);
    expect(hard.smile).toBeLessThan(0.05);
    expect(hard.rest).toBeGreaterThan(0.6);
    expect(hard.browDown).toBeGreaterThan(0.2);
  });
  it('ends a question facing the user with raised brows', () => {
    const text = 'Where do you see your career in 5 years?'; const plan = planSpeech(unpack(book[lineKey(text)]), text); const act = createPerformance(seeded());
    let f; for (let now = 0; now < plan.end + 0.25; now += 1 / 60) f = act(1 / 60, { mode: 'speaking', now, plan });
    expect(f.browUp).toBeGreaterThan(0.4);
    expect(Math.abs(f.look) * DEG).toBeLessThan(2.5);
  });
  it('knows the feeling of a sentence', () => {
    expect(['Thank you. ', 'How do you handle conflicts with a team member?', 'Where do you see yourself?', 'Your turn.'].map(toneOf)).toEqual(['warm', 'serious', 'asking', 'plain']);
  });
});

describe('a line with no recording', () => {
  it('is planned at about the speed people speak', () => {
    const ratio = lines.map((text) => cuesForText(text).cues.at(-1)[2] / unpack(book[lineKey(text)]).at(-1)[2]);
    expect(ratio.reduce((a, b) => a + b, 0) / ratio.length).toBeGreaterThan(0.9);
    expect(ratio.reduce((a, b) => a + b, 0) / ratio.length).toBeLessThan(1.15);
  });
  it('knows where each word starts', () => {
    const { words } = cuesForText('Tell me more, please.');
    expect(words.map(([at]) => at)).toEqual([0, 5, 8, 14]);
    words.slice(1).forEach(([, t], i) => expect(t).toBeGreaterThan(words[i][1]));
  });
});
