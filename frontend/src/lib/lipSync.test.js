import { describe, expect, it } from 'vitest';
import { VISEMES, cuesForWord, mouthAt, softOpen } from './lipSync';

const at = (name) => VISEMES.indexOf(name);

describe('mouthAt', () => {
  const cues = [[at('aa'), 0.2, 0.35], [at('PP'), 0.35, 0.42], [at('O'), 0.42, 0.6]];
  it('is closed before and after speech', () => {
    [0, 0.9].forEach((t) => expect(Object.values(mouthAt(cues, t)).every((v) => v === 0)).toBe(true));
  });
  it('opens for a vowel and closes the lips for "p", "b" and "m"', () => {
    const open = mouthAt(cues, 0.28).aa;
    expect(open).toBeGreaterThan(0.2);
    expect(open).toBeLessThan(0.4);
    const p = mouthAt(cues, 0.385);
    expect(p.PP).toBeGreaterThan(0.95);
    expect(p.aa + p.O).toBeLessThan(0.15);
  });
});

describe('lips', () => {
  const shape = (cues, from, to) => { const all = []; for (let t = from; t <= to; t += 0.005) all.push({ ...mouthAt(cues, t) }); return all; };
  it('press together for a short "b" between two open vowels, with nothing else left open', () => {
    const shut = shape([[at('aa'), 0.1, 0.3], [at('PP'), 0.3, 0.33], [at('aa'), 0.33, 0.55]], 0.2, 0.5).filter((m) => m.PP > 0.97 && m.aa < 0.02);
    expect(shut.length * 0.005).toBeGreaterThanOrEqual(0.06);
  });
  it('go round for "o" and "w", and not for "ah" or "ee"', () => {
    const round = (v) => mouthAt([[at(v), 0.2, 0.34]], 0.27).round;
    expect(round('O')).toBeGreaterThan(0.7);
    expect(round('U')).toBeGreaterThan(0.85);
    expect(round('aa') + round('I')).toBe(0);
  });
});

describe('cuesForWord', () => {
  it('reads letters as mouth shapes, in order, without the silent e', () => {
    const shapes = cuesForWord('Phone,').map(([i]) => VISEMES[i]);
    expect(shapes).toEqual(['FF', 'O', 'nn']);
    const cues = cuesForWord('beautiful', 1);
    expect(cues[0][1]).toBe(1);
    cues.slice(1).forEach((c, i) => expect(c[1]).toBeCloseTo(cues[i][2]));
  });
  it('gives nothing for a word with no letters', () => expect(cuesForWord('123')).toEqual([]));
});

describe('softOpen', () => {
  it('leaves small openings alone and holds back big ones', () => {
    expect(0.1 * softOpen(0.1, 0.8)).toBeCloseTo(0.1, 1);
    expect(3 * softOpen(3, 0.8)).toBeLessThan(0.8);
    expect(softOpen(-0.2, 0.8)).toBe(1);
  });
});
