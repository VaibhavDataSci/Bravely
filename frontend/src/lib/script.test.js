import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CODING_AI_MESSAGES, PROBLEMS } from '@/app/(app)/solo-session/codingProblems';
import { INTERVIEWERS } from './interviewers';
import { VISEMES } from './lipSync';
import { CALL_END, CALL_THEMES, CODING_LINES, OPENINGS, QUESTIONS, SPARE, TALK, callGreeting, greeting } from './script';
import { lineKey, unpack } from './voice';

describe.each(INTERVIEWERS)('$name', (person) => {
  const folder = `public/interviewers/${person.id}`;
  const book = JSON.parse(readFileSync(`${folder}/lines.json`, 'utf8'));
  const lines = [
    greeting(person.name), callGreeting(person.name), CALL_END, ...Object.values(TALK),
    ...[QUESTIONS, SPARE].flatMap((pool) => Object.values(pool).flat()).map(([q]) => q), ...OPENINGS, ...Object.values(CALL_THEMES).flatMap((t) => t.prompts),
    ...Object.values(CODING_LINES).flat(), ...Object.values(CODING_AI_MESSAGES).flat(), ...PROBLEMS.flatMap((p) => p.hints),
  ];
  it('says it is an AI first', () => [greeting, callGreeting].forEach((g) => expect(g(person.name)).toMatch(/your AI (interviewer|coach)/)));
  it('has a recording and mouth shapes for every line', () => {
    expect(lines.filter((l) => !book[lineKey(l)] || !existsSync(`${folder}/${lineKey(l)}.mp3`))).toEqual([]);
  });
  it('has mouth shapes in time order', () => {
    Object.values(book).map(unpack).forEach((cues) => {
      expect(cues.length).toBeGreaterThan(5);
      cues.forEach(([shape, start, end], i) => {
        expect(VISEMES[shape]).toBeDefined();
        expect(end).toBeGreaterThanOrEqual(start);
        if (i) expect(start).toBeGreaterThanOrEqual(cues[i - 1][1]);
      });
    });
  });
});
