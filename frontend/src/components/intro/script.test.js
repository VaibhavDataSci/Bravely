import { describe, expect, it } from 'vitest';
import { END, nextStill, sceneAt, SCENES } from './script';

describe('the film’s timetable', () => {
  it('starts at zero, only moves forward and ends within forty seconds', () => {
    expect(SCENES[0].at).toBe(0);
    SCENES.forEach((s, i) => { if (i) expect(s.at).toBeGreaterThan(SCENES[i - 1].at); });
    expect(SCENES[END].at).toBeLessThan(40);
  });
  it('knows the scene and its moment', () => {
    expect(sceneAt(0)).toEqual({ scene: 0, beat: 0 });
    expect(sceneAt(6.5)).toEqual({ scene: 1, beat: 2 });
    expect(sceneAt(99)).toEqual({ scene: END, beat: 0 });
  });
  it('steps past the scene without words', () => {
    const choose = SCENES.findIndex((s) => s.name === 'choose');
    expect(SCENES[nextStill(choose).scene].name).toBe('ask');
  });
});
