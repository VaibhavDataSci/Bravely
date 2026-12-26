// The server's own copy of the problems it judges. tests/coding.test.js checks it against the frontend's bank,
// so a change there that is not copied here fails the build. Types are what Java and C++ need to call an answer.
const solution = (id, method, params, returns, cases, extra = {}) =>
  ({ id, className: 'Solution', method, params, returns, cases, ...extra });
const test = (input, expected) => ({ input, expected });

export const PROBLEMS = [
  solution('two-sum', 'twoSum', ['int[]', 'int'], 'int[]', [
    test('[2,7,11,15], 9', '[0,1]'),
    test('[3,2,4], 6', '[1,2]'),
    test('[3,3], 6', '[0,1]'),
  ], { anyOrder: true }),
  solution('valid-parens', 'isValid', ['string'], 'bool', [
    test('"()"', 'true'),
    test('"()[]{}"', 'true'),
    test('"(]"', 'false'),
    test('"([)]"', 'false'),
  ]),
  solution('max-subarray', 'maxSubArray', ['int[]'], 'int', [
    test('[-2,1,-3,4,-1,2,1,-5,4]', '6'),
    test('[1]', '1'),
    test('[5,4,-1,7,8]', '23'),
  ]),
  {
    id: 'lru-cache', className: 'LRUCache', params: ['int'],
    methods: { get: { params: ['int'], returns: 'int' }, put: { params: ['int', 'int'], returns: 'void' } },
    cases: [
      test('LRUCache(2); put(1,1); put(2,2); get(1)', '1'),
      test('LRUCache(2); put(1,1); put(2,2); get(1); put(3,3); get(2)', '-1'),
    ],
  },
  solution('merge-intervals', 'merge', ['int[][]'], 'int[][]', [
    test('[[1,3],[2,6],[8,10],[15,18]]', '[[1,6],[8,10],[15,18]]'),
    test('[[1,4],[4,5]]', '[[1,5]]'),
  ]),
  solution('longest-substring', 'lengthOfLongestSubstring', ['string'], 'int', [
    test('"abcabcbb"', '3'),
    test('"bbbbb"', '1'),
    test('"pwwkew"', '3'),
  ]),
  solution('cycle-detection', 'hasCycle', ['int', 'int[][]'], 'bool', [
    test('4, [[0,1],[1,2],[2,3]]', 'false'),
    test('4, [[0,1],[1,2],[2,0]]', 'true'),
  ]),
  solution('min-window', 'minWindow', ['string', 'string'], 'string', [
    test('"ADOBECODEBANC", "ABC"', '"BANC"'),
    test('"a", "a"', '"a"'),
    test('"a", "aa"', '""'),
  ]),
];

export const findProblem = (id) => PROBLEMS.find((p) => p.id === id);

/** A written test as arguments, or as calls on a class such as LRUCache. */
export function readCase(input) {
  if (!/^\w+\(/.test(input)) return { args: JSON.parse(`[${input}]`) };
  return { calls: [...input.matchAll(/(\w+)\(([^)]*)\)/g)].map(([, name, args]) => [name, JSON.parse(`[${args}]`)]) };
}
