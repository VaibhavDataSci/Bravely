import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LINES, asTitle, chairConfig, noteFor, slipFor } from './answer';
import { writtenQuestions } from './nextTurn';
import { OPENINGS } from './script';
import { LINES as SERVER_LINES, SHEETS, goalFor, improvedFrom, metGoal } from '../../../server/src/modules/play/answer.js';

const note = (goal, value, was = null) => noteFor({ goal, value, met: metGoal(goal, value) === true, before: improvedFrom(goal, was, value) });

describe('your answer', () => {
  it('has the table in both themes, wide and tall', () => ['day', 'night', 'day-m', 'night-m'].forEach((n) => expect(existsSync(`public/play/table/${n}.webp`)).toBe(true)));

  it('agrees with the server on the sheet, and every question has a recording', () => {
    expect(LINES).toBe(SERVER_LINES);
    expect(SHEETS.map((s) => s.question)).toEqual(OPENINGS);
  });

  it('says something short about every goal, met or not', () => {
    for (let place = 1; place <= LINES; place += 1) {
      [0, 1, 3, 60, 140, 220].forEach((value) => {
        const text = note(goalFor(place), value);
        expect(text.length).toBeGreaterThan(8);
        expect(text.length).toBeLessThan(60);
        expect(text).toMatch(/\.$/);
      });
    }
  });

  it('counts in plain words', () => {
    expect(note('pauses', 1)).toBe('1 long pause. Try it in one go.');
    expect(note('pace', 200)).toBe('200 words a minute. Slow down a little.');
    expect(note('pace', 80)).toBe('80 words a minute. Go a little faster.');
    expect(note('own', 2)).toBe('You said “we” twice. Say what you did.');
    expect(note('number', 1)).toBe('A real number. People remember those.');
  });

  it('shows the earlier number only when today is better, and stays silent when nothing was measured', () => {
    expect(note('fillers', 1, 4)).toBe('1 filler word. Pause instead. Last time it was 4.');
    expect(note('fillers', 4, 1)).not.toMatch(/Last time/);
    expect(note('number', 1, 0)).not.toMatch(/Last time/);
    expect(note('pace', null)).toBe('');
  });

  it('writes the yellow note', () => {
    const [dev, asha, kiran] = ['Dev', 'Asha', 'Kiran'].map((name) => ({ name, today: true }));
    expect(slipFor([])).toBeNull();
    expect(slipFor([dev])).toBe('Dev spoke today.');
    expect(slipFor([{ ...dev, today: false }])).toBe('Dev is waiting.');
    expect(slipFor([dev, asha])).toBe('Dev and Asha spoke today.');
    expect(slipFor([dev, asha, { ...kiran, today: false }])).toBe('Dev and 2 others are waiting.');
  });

  it('turns a question into a heading', () => expect(['Tell me about yourself.', 'Why this job?'].map(asTitle)).toEqual(['Tell me about yourself', 'Why this job?']));

  it('opens the real interview with the question, and never asks it twice', () => {
    OPENINGS.forEach((question) => {
      const asked = writtenQuestions(chairConfig(question, { role: 'Nurse', roleId: 'x', interviewRound: 'coding' })).map(([q]) => q);
      expect(asked).toHaveLength(3);
      expect(asked[0]).toBe(question);
      expect(new Set(asked).size).toBe(3);
      expect(asked.filter((q) => /(5|five) years/.test(q)).length).toBeLessThan(2);
    });
    expect(chairConfig('Q', { role: 'Nurse' }).role).toBe('Nurse');
    expect(chairConfig('Q', null).role).toBe('Any job');
  });
});
