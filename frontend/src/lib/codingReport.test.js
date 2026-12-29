import { describe, expect, it } from 'vitest';
import { codeLines, inWords, lineOf, nextStep, resultToSave } from './codingReport';

const base = { problemId: 'two-sum', lang: 'python', hints: 1, code: 'def f():\n    pass', total: 3 };
const title = (id) => ({ a: 'Two Sum', b: 'Maximum Subarray' })[id];

describe('resultToSave', () => {
  it('keeps the code and what each failed test returned', () => {
    const out = { tests: [{ pass: true, got: '[0, 1]' }, { pass: false, got: 'nothing (None)' }, { pass: false, error: 'Line 2: KeyError: 4' }], logs: [] };
    expect(resultToSave({ ...base, out })).toEqual({ ...base, passed: 1, misses: [{ i: 1, got: 'nothing (None)' }, { i: 2, error: 'Line 2: KeyError: 4' }] });
  });
  it('keeps only the error when the code never ran, and leaves out code that is too long', () => {
    const saved = resultToSave({ ...base, code: 'x'.repeat(20001), out: { error: 'e'.repeat(900), tests: [] } });
    expect(saved).toEqual({ problemId: 'two-sum', lang: 'python', hints: 1, total: 3, passed: 0, error: 'e'.repeat(300) });
  });
});

describe('nextStep', () => {
  it('points at the open problem that is closest to done', () => {
    const problems = [{ problemId: 'a', passed: 0, total: 3, hints: 0 }, { problemId: 'b', passed: 2, total: 3, hints: 0 }];
    expect(nextStep(problems, title)).toEqual({ text: 'Fix Maximum Subarray. 1 test still fails.', retry: problems[1] });
  });
  it('asks for running code first when it stopped with an error', () => {
    expect(nextStep([{ problemId: 'a', passed: 0, total: 3, hints: 0, error: 'Line 1: SyntaxError' }], title).text).toBe('Get Two Sum to run.');
  });
  it('opens a clean page when a hint was used', () => {
    const { text, retry } = nextStep([{ problemId: 'a', passed: 3, total: 3, hints: 1, code: 'x' }], title);
    expect(text).toBe('Solve Two Sum again without a hint.');
    expect(retry.code).toBeUndefined();
  });
  it('has nothing to repeat after a clean round', () => {
    expect(nextStep([{ problemId: 'a', passed: 3, total: 3, hints: 0 }], title).retry).toBeNull();
  });
});

it('splits coloured code into lines, also through a long comment', () => {
  const lines = codeLines('/* one\ntwo */\nreturn 1;\n\n', 'javascript');
  expect(lines).toHaveLength(3);
  expect(lines[1]).toEqual({ indent: '', parts: [['note', 'two */']] });
  expect(codeLines('def f():\n    x = 1', 'python')[1]).toEqual({ indent: '    ', parts: [[null, 'x = '], ['number', '1']] });
});
it('reads the line out of an error and speaks Python', () => {
  expect(lineOf('Line 12: KeyError: 4')).toBe(12);
  expect(lineOf('TypeError: x')).toBe(0);
  expect(inWords('true', 'python')).toBe('True');
  expect(inWords('true', 'javascript')).toBe('true');
});
