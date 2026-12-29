import { expect, it } from 'vitest';
import { around, follow, LEAVE, movement, placeAt, readWalk, stepAt } from './walk';

it('starts at the door, never goes backwards and ends on the paper', () => {
  const seat = [0.38, 0.39];
  expect(placeAt(-1, seat)).toBe(0);
  expect(placeAt(0, seat)).toBe(0);
  expect(placeAt(9, seat)).toBe(1);
  let before = 0;
  for (let s = 0; s < 4; s += 0.02) {
    const at = placeAt(s, seat);
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at - before).toBeLessThan(0.03); // no sudden jump anywhere on the way
    before = at;
  }
});

it('brings in the question first and the three lines after it, with time to read the last one', () => {
  expect([0, 0.8, 1, 1.2, 1.5].map(stepAt)).toEqual([0, 1, 2, 3, 4]);
  let all = 0;
  while (stepAt(all) < 4) all += 0.01;
  expect(LEAVE - all).toBeGreaterThan(0.6);
});

const run = (hz, seconds) => { let at = 0; let speed = 0; let most = 0; for (let i = 0; i < hz * seconds; i += 1) { [at, speed] = follow(at, speed, 1, 1 / hz); most = Math.max(most, at); } return { at, most }; };

it('moves the same on every screen and never goes too far', () => {
  expect(run(60, 0.25).at).toBeCloseTo(run(144, 0.25).at, 3);
  expect(run(30, 0.3).at).toBeCloseTo(run(60, 0.3).at, 3);
  expect(run(60, 2).at).toBeCloseTo(1, 4);
  expect(run(60, 2).most).toBeLessThanOrEqual(1);
});

it('finds the two pictures around the camera among those that are ready', () => {
  const places = [0, 0.1, 0.3, 0.6, 1];
  expect(around(places, [], 0.5)).toBeNull();
  expect(around(places, [0, 2, 3, 4], 0.45)).toMatchObject({ lo: 2, hi: 3, part: expect.closeTo(0.5) });
  expect(around(places, [0, 4], 0.45)).toMatchObject({ lo: 0, hi: 4 });
  expect(around(places, [3], 0.2)).toEqual({ lo: 3, hi: 3, part: 0 });
  expect(around(places, [0, 4], 1)).toMatchObject({ lo: 4, hi: 4 });
});

it('adds up the movement when a picture in between is missing', () => {
  const walk = { cells: 1, moves: new Int8Array([10, -2, 5, 4]), scale: [1, 2] };
  expect([...movement(walk, 0, 1)]).toEqual([10, -2]);
  expect([...movement(walk, 0, 2)]).toEqual([20, 6]);
});

const pack = (pictures) => {
  const head = new TextEncoder().encode(JSON.stringify({ w: 4, h: 2, last: 2, order: pictures.map(([i, b]) => [i, b.length]) }));
  const all = [...new Uint8Array(new Uint32Array([head.length]).buffer), ...head, ...pictures.flatMap(([, b]) => b)];
  return new Uint8Array(all);
};
const slowly = (bytes, size) => { let at = 0; return { read: async () => { if (at >= bytes.length) return { done: true }; const value = bytes.slice(at, at + size); at += size; return { done: false, value }; } }; };

it('unpacks pictures that arrive in small, uneven pieces', async () => {
  const got = [];
  let head;
  await readWalk(slowly(pack([[0, [1, 2, 3]], [2, [4]], [1, [5, 6]]]), 5), { onHead: (h) => { head = h; }, onPicture: (i, b) => got.push([i, [...b]]) });
  expect(head.last).toBe(2);
  expect(got).toEqual([[0, [1, 2, 3]], [2, [4]], [1, [5, 6]]]);
});

it('says so when the file is cut short, after giving what did arrive', async () => {
  const got = [];
  await expect(readWalk(slowly(pack([[0, [1, 2, 3]], [2, [4, 5]]]).slice(0, -1), 7), { onHead: () => {}, onPicture: (i) => got.push(i) })).rejects.toThrow('early');
  expect(got).toEqual([0]);
});
