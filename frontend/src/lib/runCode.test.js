import { describe, expect, it } from 'vitest';
import { PROBLEMS } from '@/app/(app)/solo-session/codingProblems';
import { answerName, judge, readCases } from './runCode';
import { pieces } from './highlight';

const ANSWERS = {
  'two-sum': 'function twoSum(n, t) { const m = new Map(); for (let i = 0; i < n.length; i++) { if (m.has(t - n[i])) return [i, m.get(t - n[i])]; m.set(n[i], i); } }',
  'valid-parens': "function isValid(s) { const st = []; const p = { ')': '(', ']': '[', '}': '{' }; for (const c of s) { if (p[c]) { if (st.pop() !== p[c]) return false; } else st.push(c); } return !st.length; }",
  'max-subarray': 'function maxSubArray(n) { let b = -Infinity, c = 0; for (const x of n) { c = Math.max(x, c + x); b = Math.max(b, c); } return b; }',
  'lru-cache': 'class LRUCache { constructor(c) { this.c = c; this.m = new Map(); } get(k) { if (!this.m.has(k)) return -1; const v = this.m.get(k); this.m.delete(k); this.m.set(k, v); return v; } put(k, v) { this.m.delete(k); this.m.set(k, v); if (this.m.size > this.c) this.m.delete(this.m.keys().next().value); } }',
  'merge-intervals': 'const merge = (a) => { a.sort((x, y) => x[0] - y[0]); const o = []; for (const i of a) { const l = o.at(-1); if (l && i[0] <= l[1]) l[1] = Math.max(l[1], i[1]); else o.push(i); } return o; }',
  'longest-substring': 'function lengthOfLongestSubstring(s) { let b = 0, w = ""; for (const c of s) { w = w.slice(w.indexOf(c) + 1) + c; b = Math.max(b, w.length); } return b; }',
  'cycle-detection': 'function hasCycle(n, e) { const d = Array(n).fill(0); e.forEach(([, b]) => d[b]++); const q = [...Array(n).keys()].filter((i) => !d[i]); let k = 0; while (q.length) { const a = q.pop(); k++; e.forEach(([x, b]) => { if (x === a && !--d[b]) q.push(b); }); } return k < n; }',
  'min-window': 'function minWindow(s, t) { let best = ""; const ok = (w) => { const a = [...w]; return [...t].every((c) => { const i = a.indexOf(c); if (i < 0) return false; a.splice(i, 1); return true; }); }; for (let i = 0; i < s.length; i++) for (let j = i + 1; j <= s.length; j++) { const w = s.slice(i, j); if (ok(w) && (!best || w.length < best.length)) best = w; } return best; }',
};
const run = (problem, code) => {
  const said = [];
  judge({ code, name: answerName(problem, 'javascript'), cases: readCases(problem), anyOrder: problem.anyOrder }, (m) => said.push(m));
  return said;
};

describe.each(PROBLEMS)('$title', (problem) => {
  it('passes a right answer and fails the empty starter', () => {
    const good = run(problem, ANSWERS[problem.id]).filter((m) => 'test' in m);
    expect(good.map((m) => m.pass)).toEqual(problem.testCases.map(() => true));
    const empty = run(problem, problem.starterCode.javascript).filter((m) => 'test' in m);
    expect(empty.some((m) => m.pass)).toBe(false);
  });
});

describe('judge', () => {
  it('reports broken code, a renamed answer, a crash and console output', () => {
    expect(run(PROBLEMS[0], 'function twoSum( {')[0].error).toMatch(/SyntaxError/);
    expect(run(PROBLEMS[0], 'function other() {}')[0].error).toMatch(/Keep the name twoSum/);
    expect(run(PROBLEMS[0], 'function twoSum() { null.x }')[0].error).toMatch(/TypeError/);
    expect(run(PROBLEMS[0], 'function twoSum(n) { console.log("n", n) }')[0].log).toBe('n [2,7,11,15]');
  });
});

describe('pieces', () => {
  it('keeps every character, and colours words, strings and notes', () => {
    const code = "function solve(s) {\n  // a 'note'\n  return s === 'if' ? 10 : \"open\n}";
    const got = pieces(code, 'javascript');
    expect(got.map(([, t]) => t).join('')).toBe(code);
    expect(got).toContainEqual(['word', 'function']);
    expect(got).toContainEqual(['call', 'solve']);
    expect(got).toContainEqual(['note', "// a 'note'"]);
    expect(got).toContainEqual(['text', "'if'"]);
    expect(pieces('# hi\nx', 'python')[0]).toEqual(['note', '# hi']);
  });
});
