import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeStreak, practisedToday } from './progress';
import { chartRange, lastSevenDays, trendChange, trendStory, whenWas } from './dashboard';

const points = (...scores) => scores.map((score, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, score }));

describe('lastSevenDays', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('ends today on the person\'s own clock and marks only practised days', () => {
    // 01:00 in India on the 25th, while London is still on the 24th.
    vi.stubEnv('TZ', 'Asia/Kolkata');
    const days = lastSevenDays([{ day: '2026-12-23', sessions: 2 }, { day: '2026-12-10', sessions: 1 }], new Date('2026-12-25T01:00:00+05:30'));
    expect(days.map((d) => d.day)).toEqual(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
    expect(days.filter((d) => d.done).map((d) => d.day)).toEqual(['2026-12-23']);
    expect(days.at(-1).today).toBe(true);
  });
  it('shows seven different days when the clocks change', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const days = lastSevenDays([], new Date('2026-11-02T00:30:00-05:00')).map((d) => d.day);
    expect(days).toEqual(['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
  });
  it('knows early this morning is today', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    const streak = { current: 3, lastDay: '2026-12-25' };
    expect(practisedToday(streak, new Date('2026-12-25T05:10:00+05:30'))).toBe(true);
    expect(practisedToday(streak, new Date('2026-12-26T00:05:00+05:30'))).toBe(false);
    expect(activeStreak(streak, new Date('2026-12-26T23:00:00+05:30'))).toBe(3);
    expect(practisedToday(undefined)).toBe(false);
  });
  it('handles a new user', () => {
    expect(lastSevenDays(undefined).every((d) => !d.done)).toBe(true);
  });
});

describe('trendChange', () => {
  it('makes no claim with fewer than ten days', () => {
    expect(trendChange(points(50, 60, 70, 80, 90, 95, 96, 97, 98))).toBeNull();
  });
  it('compares the newest five days with the oldest five', () => {
    expect(trendChange(points(50, 50, 50, 50, 50, 99, 60, 60, 60, 60, 60))).toEqual({ now: 60, change: 10, days: 5 });
  });
  it('reports a fall honestly', () => {
    expect(trendChange(points(70, 70, 70, 70, 70, 60, 60, 60, 60, 60)).change).toBe(-10);
  });
});

describe('chartRange', () => {
  it('holds every score and never covers less than 40', () => {
    expect(chartRange(points(58, 78))).toEqual([50, 90]);
    expect(chartRange(points(70, 71))).toEqual([60, 100]);
    expect(chartRange(points(98, 100))).toEqual([60, 100]);
    expect(chartRange(points(0, 95))).toEqual([0, 100]);
  });
});

describe('trendStory', () => {
  it('says where a person is until there are enough days to compare', () => {
    expect(trendStory([])).toBeNull();
    expect(trendStory(points(70)).text).toBe('You are at 70.');
    expect(trendStory(points(50, 78)).text).toBe('You are at 78.');
  });
  it('says rise, fall and no change as they are', () => {
    const five = (n) => Array(5).fill(n);
    expect(trendStory(points(...five(58), ...five(78))).text).toBe('Your average went from 58 to 78.');
    expect(trendStory(points(...five(78), ...five(70))).text).toBe('Your average slipped from 78 to 70.');
    expect(trendStory(points(...five(70), ...five(70))).text).toBe('Your average is holding at 70.');
  });
});

describe('whenWas', () => {
  const now = new Date(2026, 11, 25, 1, 0);
  it('counts calendar days, not hours', () => {
    expect(whenWas(new Date(2026, 11, 25, 0, 5).toISOString(), now)).toBe('Today');
    expect(whenWas(new Date(2026, 11, 24, 23, 50).toISOString(), now)).toBe('Yesterday');
    expect(whenWas(new Date(2026, 11, 22, 9, 0).toISOString(), now)).toMatch(/day$/);
    expect(whenWas(new Date(2026, 11, 1, 9, 0).toISOString(), now)).toMatch(/1/);
  });
});
