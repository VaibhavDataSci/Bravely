import { expect, it } from 'vitest';
import { markAnswer, markAnswers, splitQuestions } from './markAnswer';

const text = 'So, um, the report took ten minutes, not two days. The team was happy.';

it('puts each note on the words it is about and keeps the text whole', () => {
  const pieces = markAnswer(text, [
    { quote: 'The team was happy', note: 'Which team?', good: false },
    { quote: 'report took TEN minutes', note: 'A clear number', good: true },
  ]);
  expect(pieces.map((p) => p.text).join('')).toBe(text);
  expect(pieces.filter((p) => p.note).map((p) => [p.text, p.note, p.good])).toEqual([
    ['report took ten minutes,', 'A clear number', true],
    ['The team was happy.', 'Which team?', false],
  ]);
  expect(pieces[0].parts.some((p) => p.kind === 'filler' && p.text === 'um,')).toBe(true);
});

it('leaves out notes about other words, and overlapping ones', () => {
  expect(markAnswer(text, [{ quote: 'we saved money', note: 'x', good: true }]).length).toBe(1);
  const both = markAnswer(text, [{ quote: 'ten minutes', note: 'a', good: true }, { quote: 'took ten', note: 'b', good: true }]);
  expect(both.filter((p) => p.note).map((p) => p.note)).toEqual(['a']);
  expect(markAnswer('', [])).toEqual([]);
});

it('gives every answer its question, or none when they do not match', () => {
  expect(splitQuestions('1. Why us? 2. What did you build in 2024? 3. Any questions?', 3)).toEqual(['Why us?', 'What did you build in 2024?', 'Any questions?']);
  expect(splitQuestions('Why us?', 1)).toEqual(['Why us?']);
  expect(splitQuestions('1. Why us?', 2)).toEqual([]);
  expect(splitQuestions(null, 2)).toEqual([]);
});

it('shows a note once when the same words were said twice', () => {
  const [first, second] = markAnswers([text, text], [{ quote: 'ten minutes', note: 'A clear number', good: true }]);
  expect(first.some((p) => p.note)).toBe(true);
  expect(second.some((p) => p.note)).toBe(false);
});
