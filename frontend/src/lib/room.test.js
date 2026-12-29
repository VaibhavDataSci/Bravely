import { describe, expect, it } from 'vitest';
import { newInRoom, nextForRoom, ROOM, roomStage } from './room';

describe('the room that grows', () => {
  it('starts with the chair and changes only on a milestone', () => {
    expect([undefined, 0, 1, 2, 3, 6, 7, 13, 14, 30, 50, 99, 100, 400].map((d) => roomStage(d))).toEqual([0, 0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 5, 6, 6]);
  });
  it('names the next thing until the room is complete', () => {
    expect(nextForRoom(0).days).toBe(3);
    expect(nextForRoom(3).days).toBe(7);
    expect(nextForRoom(99).item).toBe('Two pictures');
    expect(nextForRoom(100)).toBeNull();
  });
  it('says what a milestone day adds', () => {
    expect(newInRoom(14).item).toBe('A rug');
    expect(newInRoom(15)).toBeNull();
    expect(ROOM).toHaveLength(7);
  });
});
