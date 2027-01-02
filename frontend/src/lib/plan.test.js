import { expect, it } from 'vitest';
import { TIMES, doneOf, focusName, partAt, partsOf, sectionsOf, timeLeft, usualTime } from './plan';

const setup = { interviewRound: 'technical', interviewContext: 'SQL Focus', useResume: true };

it('suggests a time that fits the level, never more than 90 minutes', () => {
  expect(['fresher', 'junior', 'mid', 'senior', 'lead', 'director'].map(usualTime)).toEqual([30, 30, 60, 60, 90, 90]);
});

it('fills exactly the chosen time', () => {
  for (const minutes of TIMES) expect(partsOf({ ...setup, minutes }).reduce((n, p) => n + p.minutes, 0)).toBe(minutes);
  expect(partsOf(setup)).toBe(null);
});

it('names the parts after the setup', () => {
  expect(partsOf({ ...setup, minutes: 60 }).map((p) => p.label)).toEqual(['Hello', 'Your resume', 'SQL', 'Hard case', 'Your questions']);
  expect(partsOf({ ...setup, minutes: 60, useResume: false })[1].label).toBe('Your work');
  expect([focusName('hr', 'Leadership'), focusName('technical', 'FAANG'), focusName('technical', 'Startup PM'), focusName('hr')]).toEqual(['Leadership', 'Core skills', 'Core skills', 'People and teamwork']);
});

it('follows the clock and ends in time', () => {
  const parts = partsOf({ ...setup, minutes: 30 });
  expect([0, 1.9, 2, 9.9, 10, 22, 27, 29.4].map((m) => partAt(parts, m))).toEqual([0, 0, 1, 1, 2, 3, 4, 4]);
  expect(partAt(parts, 29.5)).toBe(-1);
  expect(partAt(parts, 400)).toBe(-1);
  expect(doneOf(parts, 6)).toEqual([1, 0.5, 0, 0, 0]);
  expect([timeLeft(parts, 0), timeLeft(parts, 28.5), timeLeft(parts, 29.2), timeLeft(parts, 33)]).toEqual(['30 min left', '2 min left', 'Last minute', 'Last minute']);
});

it('puts every answer in one part, the hello with the resume', () => {
  const answers = [['hello', 1], ['resume', 2], ['resume', 3], ['focus', 4], ['yours', 5]].map(([part, n]) => ({ part, n }));
  const sections = sectionsOf(partsOf({ ...setup, minutes: 30 }), answers);
  expect(sections.map((s) => [s.id, s.answers.map((a) => a.n)])).toEqual([['resume', [1, 2, 3]], ['focus', [4]], ['yours', [5]]]);
});
