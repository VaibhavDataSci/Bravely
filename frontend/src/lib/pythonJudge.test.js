// @vitest-environment node
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadPyodide } from 'pyodide';
import { beforeAll, describe, expect, it } from 'vitest';
import { PROBLEMS, languagesFor } from '@/app/(app)/solo-session/codingProblems';
import { PYTHON_JUDGE } from './pythonJudge';
import { answerName, readCases } from './runCode';

const ANSWERS = {
  'two-sum': 'def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return (i, seen[target - n])\n        seen[n] = i',
  'valid-parens': 'def is_valid(s):\n    pairs, st = {")": "(", "]": "[", "}": "{"}, []\n    for c in s:\n        if c in pairs:\n            if not st or st.pop() != pairs[c]: return False\n        else: st.append(c)\n    return not st',
  'max-subarray': 'def max_sub_array(nums):\n    best = cur = nums[0]\n    for n in nums[1:]:\n        cur = max(n, cur + n)\n        best = max(best, cur)\n    return best',
  'lru-cache': 'from collections import OrderedDict\nclass LRUCache:\n    def __init__(self, capacity):\n        self.c, self.m = capacity, OrderedDict()\n    def get(self, key):\n        if key not in self.m: return -1\n        self.m.move_to_end(key)\n        return self.m[key]\n    def put(self, key, value):\n        self.m[key] = value\n        self.m.move_to_end(key)\n        if len(self.m) > self.c: self.m.popitem(last=False)',
  'merge-intervals': 'def merge(intervals):\n    out = []\n    for a, b in sorted(intervals):\n        if out and a <= out[-1][1]: out[-1][1] = max(out[-1][1], b)\n        else: out.append([a, b])\n    return out',
  'longest-substring': 'def length_of_longest_substring(s):\n    best, start, seen = 0, 0, {}\n    for i, c in enumerate(s):\n        if seen.get(c, -1) >= start: start = seen[c] + 1\n        seen[c] = i\n        best = max(best, i - start + 1)\n    return best',
  'cycle-detection': 'def has_cycle(n, edges):\n    deg = [0] * n\n    for _, b in edges: deg[b] += 1\n    q, k = [i for i in range(n) if not deg[i]], 0\n    while q:\n        a = q.pop(); k += 1\n        for x, b in edges:\n            if x == a:\n                deg[b] -= 1\n                if not deg[b]: q.append(b)\n    return k < n',
  'min-window': 'from collections import Counter\ndef min_window(s, t):\n    best = ""\n    for i in range(len(s)):\n        for j in range(i + 1, len(s) + 1):\n            if not Counter(t) - Counter(s[i:j]) and (not best or j - i < len(best)): best = s[i:j]\n    return best',
};
let judge;
const run = (problem, code) => {
  const said = [];
  judge(code, answerName(problem, 'python'), JSON.stringify(readCases(problem)), Boolean(problem.anyOrder), (m) => said.push(JSON.parse(m)));
  return said;
};
beforeAll(async () => { const py = await loadPyodide({ indexURL: path.dirname(createRequire(import.meta.url).resolve('pyodide')) }); py.runPython(PYTHON_JUDGE); judge = py.globals.get('judge'); }, 30000);

describe('Python answers', () => {
  it.each(PROBLEMS)('$title: a right answer passes, the empty starter does not', (problem) => {
    expect(run(problem, ANSWERS[problem.id]).filter((m) => 'test' in m).map((m) => m.pass)).toEqual(problem.testCases.map(() => true));
    expect(run(problem, problem.starterCode.python).some((m) => m.pass)).toBe(false);
  });
  it('reports the line of an error, a renamed answer and printed text', () => {
    expect(run(PROBLEMS[0], 'def two_sum(nums, target)\n    pass')[0].error).toMatch(/^Line 1: SyntaxError/);
    expect(run(PROBLEMS[0], 'def two_sum(nums, target):\n    return x')[0].error).toBe("Line 2: NameError: name 'x' is not defined");
    expect(run(PROBLEMS[0], 'def other(): pass')[0].error).toMatch(/Keep the name two_sum/);
    expect(run(PROBLEMS[0], 'def two_sum(nums, target):\n    print("n", nums)')[0].log).toBe('n [2, 7, 11, 15]');
  });
});

describe('languagesFor', () => {
  it('always starts with Python, then what the role is asked for, and lists each language once', () => {
    expect(languagesFor('swe').slice(0, 4).map((l) => l.id)).toEqual(['python', 'java', 'cpp', 'javascript']);
    expect(languagesFor('mob').slice(0, 3).map((l) => l.id)).toEqual(['python', 'kotlin', 'swift']);
    expect(new Set(languagesFor('de').map((l) => l.id)).size).toBe(17);
  });
});
