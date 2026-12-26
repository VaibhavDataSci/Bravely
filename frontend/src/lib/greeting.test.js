import { expect, it } from 'vitest';
import { greetingFor } from './greeting';

const at = (hour, done) => greetingFor(hour, 'Asha Rao', done).text;

it.each([
  [0, 'Hello, night owl'], [3, 'Hello, night owl'], [4, 'Hello, early bird'], [6, 'Hello, early bird'],
  [7, 'Good morning, Asha'], [11, 'Good morning, Asha'], [12, 'Good afternoon, Asha'], [16, 'Good afternoon, Asha'],
  [17, 'Good evening, Asha'], [20, 'Good evening, Asha'], [21, 'Hello, night owl'], [23, 'Hello, night owl'],
])('at %i:00 says %s', (hour, text) => { expect(at(hour)).toBe(text); });

it('says good night only when practice is done', () => {
  expect(at(22, true)).toBe('Good night, Asha');
  expect(at(1, true)).toBe('Hello, night owl');
});

it('reads well without a name', () => { expect(greetingFor(9).text).toBe('Good morning'); });
