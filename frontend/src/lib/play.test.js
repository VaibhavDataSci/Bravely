import { describe, expect, it } from 'vitest';
import { daysIn, glance, timeLeft, verdict } from './play';

describe('play', () => {
  it('fills one mark a day and starts a new week after seven', () => {
    expect([0, 1, 6, 7, 8, 14, 15].map(daysIn)).toEqual([0, 1, 6, 7, 1, 7, 1]);
  });

  it('says how long is left', () => {
    const now = Date.parse('2026-12-24T00:00:00Z');
    const at = (h) => new Date(now + h * 3600000).toISOString();
    expect([72, 47, 1, 0.2, -5].map((h) => timeLeft(at(h), now))).toEqual(['3 days', '47 hours', '1 hour', '12 min', '1 min']);
  });

  it('always shows you in the short table', () => {
    const table = Array.from({ length: 8 }, (_, i) => ({ rank: i + 1, you: i === 6 }));
    expect(glance(table).map((p) => p.rank)).toEqual([1, 2, 3, 7]);
    expect(glance(table.map((p) => ({ ...p, you: p.rank === 2 }))).map((p) => p.rank)).toEqual([1, 2, 3, 4]);
    expect(glance([{ rank: 1, you: true }]).length).toBe(1);
  });

  it('calls a duel honestly', () => {
    expect(verdict({ state: 'done', points: { me: 2, them: 2 } })).toBe('A draw');
    expect(verdict({ state: 'done', points: { me: 3, them: 1 } })).toBe('You win');
    expect(verdict({ state: 'done', points: { me: 0, them: 4 } })).toBe('So close');
    expect(verdict({ state: 'expired' })).toBe('Time ran out');
    expect(verdict({ state: 'waiting' })).toBe(null);
  });
});
