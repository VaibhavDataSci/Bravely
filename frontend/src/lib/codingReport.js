// What a saved coding round says: what to send when it is saved, and what to do next when it is read.
import { pieces } from './highlight';

export const LANGUAGE_NAMES = { python: 'Python', javascript: 'JavaScript', java: 'Java', cpp: 'C++' };
export const RETRY_KEY = 'bv-coding-retry';
const MAX_CODE = 20000;
const cut = (text) => String(text).slice(0, 300);

/** One submitted answer, the way the server keeps it. */
export function resultToSave({ problemId, lang, hints, code, total, out }) {
  const tests = out.error ? [] : out.tests;
  const misses = tests.flatMap((t, i) => (t.pass ? [] : [{ i, ...(t.error ? { error: cut(t.error) } : { got: cut(t.got ?? 'nothing') }) }]));
  return {
    problemId, lang, hints, total,
    passed: tests.filter((t) => t.pass).length,
    ...(code.length <= MAX_CODE && { code }),
    ...(out.error && { error: cut(out.error) }),
    ...(misses.length && { misses }),
  };
}

/** Python writes True and False where the tests are kept as true and false. */
export const inWords = (json, lang) => (lang === 'python' ? json.replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False') : json);

/** The line an error talks about, or 0. */
export const lineOf = (error) => Number(/^Line (\d+):/.exec(error ?? '')?.[1] ?? 0);

/** Coloured pieces for each line, with its indentation on its own. */
export function codeLines(code, lang) {
  const lines = [[]];
  for (const [kind, text] of pieces(code.replace(/\s+$/, ''), lang)) {
    text.split('\n').forEach((part, i) => { if (i) lines.push([]); if (part) lines.at(-1).push([kind, part]); });
  }
  return lines.map((parts) => {
    const [kind, text] = parts[0] ?? ['', ''];
    const indent = kind ? '' : /^\s*/.exec(text)[0];
    if (!indent) return { indent, parts };
    const rest = text.slice(indent.length);
    return { indent, parts: [...(rest ? [[null, rest]] : []), ...parts.slice(1)] };
  });
}

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The single most useful thing to do after this round. `retry` is the answer to open again, if there is one. */
export function nextStep(problems, titleOf) {
  const open = problems.filter((p) => p.passed < p.total);
  // The one closest to done is the quickest win.
  const near = open.toSorted((a, b) => b.passed / b.total - a.passed / a.total)[0];
  if (near?.error) return { text: `Get ${titleOf(near.problemId)} to run.`, retry: near };
  if (near) return { text: `Fix ${titleOf(near.problemId)}. ${count(near.total - near.passed, 'test')} still ${near.total - near.passed === 1 ? 'fails' : 'fail'}.`, retry: near };
  const helped = problems.toSorted((a, b) => b.hints - a.hints)[0];
  if (helped?.hints) return { text: `Solve ${titleOf(helped.problemId)} again without a hint.`, retry: { ...helped, code: undefined } };
  return { text: 'All solved without a hint. Try a harder level.', retry: null };
}
