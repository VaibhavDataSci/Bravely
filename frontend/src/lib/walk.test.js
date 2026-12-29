import { expect, it } from 'vitest';
import { frameAt, nearest, readWalk, stepAt } from './walk';

it('starts at the door, never goes backwards and ends on the paper', () => {
  expect(frameAt(-1)).toBe(0);
  expect(frameAt(0)).toBe(0);
  expect(frameAt(9)).toBe(1);
  let before = 0;
  for (let s = 0; s < 5; s += 0.05) { expect(frameAt(s)).toBeGreaterThanOrEqual(before); before = frameAt(s); }
});

it('brings in the question first and the three lines after it', () => {
  expect([0, 1.5, 1.9, 2.2, 3].map(stepAt)).toEqual([0, 1, 2, 3, 4]);
});

it('uses the closest picture that has arrived', () => {
  expect(nearest(new Map([[0, 1], [60, 1], [120, 1]]), 40)).toBe(60);
  expect(nearest(new Map(), 40)).toBeNull();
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
