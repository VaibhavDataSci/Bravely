import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.GROQ_API_KEY = 'test-key';

const { LINES, SHEETS, goalFor, improvedFrom, measure, metGoal, placeAfter } = await import('../src/modules/play/answer.js');
const { pickInCode, tidy } = await import('../src/ai/bestLine.js');
const { analyzeSpeech } = await import('../src/ai/metrics.js');

const counted = (text) => measure(text, analyzeSpeech(text, { durationSec: 20 }));

test('every sheet has one question and six things to say, and asks for a number and a reason where it counts them', () => {
  for (const { question, asks } of SHEETS) {
    assert.match(question, /[.?]$/);
    assert.equal(asks.length, LINES);
    for (const [i, ask] of asks.entries()) {
      assert.match(ask, /\.$/);
      if (goalFor(i + 1) === 'number') assert.match(ask, /number/);
    }
  }
});

test('lines are filled from the top, then comes the next sheet', () => {
  assert.deepEqual(placeAfter(undefined), { sheet: 0, place: 1 });
  assert.deepEqual(placeAfter({ sheet: 0, place: 3 }), { sheet: 0, place: 4 });
  assert.deepEqual(placeAfter({ sheet: 0, place: LINES + 1 }), { sheet: 1, place: 1 });
});

test('what one try counts', () => {
  const m = counted('Um, we cut it from nine seconds to 2 because, you know, people left. We’re proud. I did one thing.');
  assert.deepEqual([m.fillers, m.number, m.because, m.own], [2, 2, 1, 2]);
  // "One thing" is not a number, and "well" is not "we'll".
  assert.deepEqual([counted('one thing went well').number, counted('one thing went well').own], [0, 0]);
});

test('goals are met on the number alone, and something not measured is never called met', () => {
  assert.equal(metGoal('fillers', 0), true);
  assert.equal(metGoal('fillers', 1), false);
  assert.equal(metGoal('number', 0), false);
  assert.equal(metGoal('number', 3), true);
  assert.deepEqual([100, 110, 140, 170, 180].map((n) => metGoal('pace', n)), [false, true, true, true, false]);
  assert.equal(metGoal('pauses', null), null);
});

test('an earlier number is shown only when this one is better', () => {
  assert.equal(improvedFrom('fillers', 6, 1), 6);
  assert.equal(improvedFrom('fillers', 1, 6), null);
  assert.equal(improvedFrom('fillers', 1, 1), null);
  assert.equal(improvedFrom('pace', 210, 150), 210);
  assert.equal(improvedFrom('pace', 140, 150), null);
  assert.equal(improvedFrom('number', 0, 2), 0);
  assert.equal(improvedFrom('fillers', null, 0), null);
});

test('the best line is something that was said, cleaned of "um" and kept short', () => {
  assert.equal(tidy('um, I cut the, uh, loading time.'), 'I cut the, loading time.');
  assert.equal(tidy('My umbrella and her erm plan'), 'My umbrella and her plan.');
  assert.equal(pickInCode('It was fine. I cut the loading time from 9 seconds to 2. Yes.'), 'I cut the loading time from 9 seconds to 2.');
  const long = pickInCode(Array.from({ length: 60 }, (_, i) => `word${i}`).join(' '));
  assert.equal(long.split(' ').length, 24);
  assert.ok(long.endsWith('…'));
});

test('the line that is kept has what was asked for', () => {
  const text = 'I like this work because people trust the numbers. I also run the whole reporting tool for the sales team here. It saved us 400 hours.';
  assert.match(pickInCode(text, 'because'), /because/);
  assert.match(pickInCode(text, 'number'), /400/);
});
