import { describe, expect, it } from 'vitest';
import { AWAY, ON, UNSEEN, joined, lookOf, onScreen, strip, usual } from './look';

const still = { seen: true, turn: 6, nod: -8, smile: 0.1, lean: 1 };
/** Four readings a second: [seconds, what is different]. */
const film = (...scenes) => { const out = []; for (const [sec, more] of scenes) for (let i = 0; i < sec * 4; i += 1) out.push({ ...still, ...more, at: out.length * 250 }); return out; };
const base = usual(film([5]));

describe('what the camera saw', () => {
  it('needs to see how somebody usually sits before it says anything', () => {
    expect(usual(film([1]))).toBeNull();
    expect(usual(film([4, { seen: false }]))).toBeNull();
    expect(base).toEqual({ turn: 6, nod: -8, smile: 0.1, lean: 1 });
  });
  it('counts looking away, but not blinks and glances', () => {
    const look = lookOf(film([6], [0.5, { nod: -40 }], [4], [5, { turn: 45 }], [5]), base);
    expect(look.runs.map(([, s]) => s)).toEqual([ON, AWAY, ON]);
    expect(onScreen(look)).toBe(76);
  });
  it('measures from the person’s own usual direction, not from the camera', () => {
    const aside = film([10, { turn: -30, nod: 20 }]);
    expect(onScreen(lookOf(aside, usual(aside)))).toBe(100);
  });
  it('says nothing when the face was hidden, and does not call that looking away', () => {
    expect(lookOf(film([3], [20, { seen: false }]), base)).toBeNull();
    expect(lookOf(film([3]), base)).toBeNull();
    const look = lookOf(film([9], [3, { seen: false }]), base);
    expect(look.runs[1][1]).toBe(UNSEEN);
    expect(onScreen(look)).toBe(100);
  });
  it('knows which side somebody leaned to, and leaves out short moves', () => {
    const look = lookOf(film([4], [1, { lean: 20 }], [4], [6, { lean: 15 }], [3], [3, { lean: -14 }]), base);
    expect([look.left, look.right]).toEqual([6, 3]);
  });
  it('works when the shoulders were never in the picture', () => {
    const bust = film([10, { lean: null }]);
    expect(lookOf(bust, usual(bust))).toMatchObject({ left: 0, right: 0 });
  });
  it('counts smiles once each, and not a face that always looks like that', () => {
    expect(lookOf(film([4], [1, { smile: 0.8 }], [4], [2, { smile: 0.7 }], [2], [0.25, { smile: 0.9 }], [2]), base).smiles).toBe(2);
    const cheerful = film([10, { smile: 0.6 }]);
    expect(lookOf(cheerful, usual(cheerful)).smiles).toBe(0);
  });
  it('does not count the time a sleeping computer was away', () => {
    const cut = film([10]); cut.slice(20).forEach((r) => { r.at += 600000; });
    expect(lookOf(cut, base).runs.reduce((n, [s]) => n + s, 0)).toBeLessThan(13);
  });
  it('keeps the total time when it draws a long answer with fewer pieces', () => {
    const many = Array.from({ length: 200 }, (_, i) => [i % 5 === 0 ? 3 : 1, i % 2]);
    const few = strip(many, 40);
    expect(few.length).toBeLessThanOrEqual(40);
    expect(few.reduce((n, [s]) => n + s, 0)).toBeCloseTo(280);
  });
  it('puts the answers of one part together', () => {
    const a = lookOf(film([10]), base), b = lookOf(film([5], [5, { turn: 50 }]), base);
    expect(onScreen(joined([a, null, b]))).toBe(75);
    expect(joined([null, null])).toBeNull();
  });
});
