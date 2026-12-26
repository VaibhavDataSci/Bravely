import { afterEach, expect, it, vi } from 'vitest';
import { askNext, writtenQuestions } from './nextTurn';
import { askedInOrder, judgeAndSave, saveSession } from './saveSession';
import { QUESTIONS } from './script';

afterEach(() => vi.unstubAllGlobals());
const answer = (status, body) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

it('picks written questions by round first, then by role', () => {
  expect(writtenQuestions({ interviewRound: 'hr', roleId: 'da' })).toBe(QUESTIONS.hr);
  expect(writtenQuestions({ interviewRound: 'system_design', roleId: 'pm' })).toBe(QUESTIONS.sd);
  expect(writtenQuestions({ interviewRound: 'technical', roleId: 'mle' })).toBe(QUESTIONS.da);
  expect(writtenQuestions({ interviewRound: 'technical', roleId: 'devops' })).toBe(QUESTIONS.se);
  expect(writtenQuestions()).toBe(QUESTIONS.se);
});

it('gives null instead of an error when the AI cannot answer', async () => {
  answer(503, { code: 'ai_unavailable' });
  expect(await askNext({})).toBe(null);
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  expect(await askNext({})).toBe(null);
});

it('finds the session when an earlier save had already worked', async () => {
  answer(409, { code: 'already_saved', sessionId: 's1' });
  expect(await saveSession({ takes: ['t'] })).toBe('s1');
  answer(400, { code: 'bad_take', error: 'Record again.' });
  await expect(saveSession({ takes: ['t'] })).rejects.toThrow('Record again.');
});

it('has every answer judged against its question before saving, and still saves without the AI', async () => {
  const calls = [];
  const server = (judge) => vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    calls.push([String(url).split('/api')[1], JSON.parse(init.body)]);
    return String(url).endsWith('/evaluate') ? judge() : new Response(JSON.stringify({ session: { id: 's9' } }), { status: 201 });
  }));
  const answerGiven = { takes: ['t'], question: 'Why?', mode: 'daily', topic: 'Topic' };
  server(() => new Response(JSON.stringify({ judgement: 'signed' })));
  expect(await judgeAndSave(answerGiven)).toBe('s9');
  expect(calls[0]).toEqual(['/ai/evaluate', { takes: ['t'], question: 'Why?', mode: 'daily' }]);
  expect(calls[1]).toEqual(['/sessions', { ...answerGiven, judgement: 'signed' }]);
  server(() => new Response('{}', { status: 429 }));
  expect(await judgeAndSave(answerGiven)).toBe('s9');
  expect(calls[3][1].judgement).toBe(null);
});

it('fits any number of questions into what the server takes', () => {
  expect(askedInOrder(['One?', 'Two?'])).toBe('1. One? 2. Two?');
  expect(askedInOrder(Array(8).fill('x'.repeat(300))).length).toBeLessThanOrEqual(1000);
});
