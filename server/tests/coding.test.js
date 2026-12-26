import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const have = (cmd) => spawnSync(cmd, ['--version']).status === 0;
const noCompilers = !(have('javac') && have('java') && have('g++')) && 'javac, java and g++ are needed to run the generated programs';

// A stand-in for Piston that runs only the solutions written in this file. Like Piston, it runs Java straight
// from the first source file and compiles C++ files with a .cpp suffix added.
let down = false;
let lastRequest;
const OUTPUT_MAX = 64 * 1024;

function runProgram(cmd, args, { cwd, stdin, timeout }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd });
    const out = { stdout: '', stderr: '' };
    let status = null;
    const stop = (why) => { status = why; child.kill('SIGKILL'); };
    const timer = setTimeout(() => stop('TO'), timeout);
    for (const name of ['stdout', 'stderr']) {
      child[name].setEncoding('utf8');
      child[name].on('data', (chunk) => {
        if (out[name].length + chunk.length > OUTPUT_MAX) stop('OL');
        else out[name] += chunk;
      });
    }
    child.stdin.on('error', () => {});
    child.stdin.end(stdin);
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ ...out, code, signal, status }); });
  });
}

async function execute(body) {
  const cwd = await mkdtemp(join(tmpdir(), 'bravely-run-'));
  try {
    const [file] = body.files;
    const run = { cwd, stdin: body.stdin, timeout: body.run_timeout };
    if (body.language === 'java') {
      await writeFile(join(cwd, `${file.name}.java`), file.content);
      return { run: await runProgram('java', ['-XX:TieredStopAtLevel=1', '-Xmx256m', `${file.name}.java`], run) };
    }
    await writeFile(join(cwd, `${file.name}.cpp`), file.content);
    try {
      await promisify(execFile)('g++', ['-std=c++17', `${file.name}.cpp`, '-o', 'a.out'], { cwd, timeout: 60000 });
    } catch (err) {
      return { compile: { code: err.code ?? 1, stderr: err.stderr, signal: err.signal ?? null }, run: { stdout: '', stderr: '', code: null } };
    }
    return { compile: { code: 0 }, run: await runProgram('./a.out', [], run) };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

const fake = http.createServer((req, res) => {
  let text = '';
  req.on('data', (chunk) => { text += chunk; });
  req.on('end', async () => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (down) return send(500, {});
    if (req.url === '/api/v2/runtimes') return send(200, [{ language: 'java', version: '15.0.2', aliases: [] }, { language: 'c++', version: '10.2.0', aliases: ['cpp', 'g++'] }]);
    lastRequest = JSON.parse(text);
    try { send(200, await execute(lastRequest)); } catch (err) { send(500, { message: String(err) }); }
  });
});
await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.CODE_RUNNER_URL = `http://127.0.0.1:${fake.address().port}/api/v2`;

const { POSTGRES_URL } = await import('../src/config/env.js');
const { PROBLEMS, readCase } = await import('../src/modules/coding/problems.js');
const { forgetRuntimes } = await import('../src/modules/coding/runner.js');
const { default: buildApp } = await import('../src/app.js');

const app = await buildApp({ logger: false, checkAccounts: false });
await app.ready();
after(async () => {
  await app.close();
  fake.close();
  if (POSTGRES_URL) await (await import('../src/config/db.js')).closePool();
});

// Each request comes from its own account and address, so only the rate limit test meets the rate limit.
let caller = 0;
const address = () => `10.1.${Math.floor(caller / 250)}.${(caller++ % 250) + 1}`;
const someone = () => ({ authorization: `Bearer ${app.jwt.sign({ id: randomUUID() })}` });
const call = (method, url, payload, headers = someone(), remoteAddress = address()) =>
  app.inject({ method, url: `/api/coding${url}`, payload, headers, remoteAddress });
const run = async (problemId, lang, code) => {
  const res = await call('POST', '/run', { problemId, lang, code });
  assert.equal(res.statusCode, 200, res.body);
  return res.json();
};

test('the server bank matches the frontend bank', async () => {
  // Imported from its text: the frontend package does not mark its files as modules, which older Node needs.
  const source = await readFile(new URL('../../frontend/src/app/(app)/solo-session/codingProblems.js', import.meta.url), 'utf8');
  const front = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  const facts = (p, cases) => ({ id: p.id, anyOrder: Boolean(p.anyOrder), cases });
  assert.deepEqual(PROBLEMS.map((p) => facts(p, p.cases)), front.PROBLEMS.map((p) => facts(p, p.testCases)));
  for (const p of front.PROBLEMS) {
    const mine = PROBLEMS.find((x) => x.id === p.id);
    for (const lang of ['java', 'cpp']) {
      assert.ok(p.starterCode[lang].includes(`class ${mine.className}`), `${p.id} ${lang} class`);
      for (const name of mine.method ? [mine.method] : Object.keys(mine.methods)) assert.ok(p.starterCode[lang].includes(`${name}(`), `${p.id} ${lang} ${name}`);
    }
    for (const { input } of mine.cases) assert.ok(readCase(input));
  }
});

const java = (body) => `class Solution {\n${body}\n}`;
const cpp = (body) => `class Solution {\npublic:\n${body}\n};`;

const SOLUTIONS = {
  java: {
    'two-sum': java(`public int[] twoSum(int[] nums, int target) {
      Map<Integer, Integer> seen = new HashMap<>();
      for (int i = 0; ; i++) {
        Integer j = seen.get(target - nums[i]);
        if (j != null) return new int[] { i, j };
        seen.put(nums[i], i);
      }
    }`),
    'valid-parens': `import java.util.ArrayDeque;\n${java(`public boolean isValid(String s) {
      ArrayDeque<Character> open = new ArrayDeque<>();
      for (char c : s.toCharArray()) {
        if ("([{".indexOf(c) >= 0) open.push(c);
        else if (open.isEmpty() || "([{".indexOf(open.pop()) != ")]}".indexOf(c)) return false;
      }
      return open.isEmpty();
    }`)}`,
    'max-subarray': java(`public int maxSubArray(int[] nums) {
      int best = nums[0], here = 0;
      for (int n : nums) { here = Math.max(n, here + n); best = Math.max(best, here); }
      return best;
    }`),
    'lru-cache': `class LRUCache {
      private final LinkedHashMap<Integer, Integer> map = new LinkedHashMap<>(16, 0.75f, true);
      private final int room;
      public LRUCache(int capacity) { room = capacity; }
      public int get(int key) { return map.getOrDefault(key, -1); }
      public void put(int key, int value) {
        map.put(key, value);
        if (map.size() > room) map.remove(map.keySet().iterator().next());
      }
    }`,
    'merge-intervals': java(`public int[][] merge(int[][] intervals) {
      Arrays.sort(intervals, (a, b) -> a[0] - b[0]);
      List<int[]> out = new ArrayList<>();
      for (int[] i : intervals) {
        if (!out.isEmpty() && i[0] <= out.get(out.size() - 1)[1]) out.get(out.size() - 1)[1] = Math.max(out.get(out.size() - 1)[1], i[1]);
        else out.add(i);
      }
      return out.toArray(new int[0][]);
    }`),
    'longest-substring': java(`public int lengthOfLongestSubstring(String s) {
      int best = 0, from = 0;
      for (int i = 0; i < s.length(); i++) {
        from = Math.max(from, s.lastIndexOf(s.charAt(i), i - 1) + 1);
        best = Math.max(best, i - from + 1);
      }
      return best;
    }`),
    'cycle-detection': java(`public boolean hasCycle(int n, int[][] edges) {
      int[] in = new int[n];
      for (int[] e : edges) in[e[1]]++;
      ArrayDeque<Integer> free = new ArrayDeque<>();
      for (int i = 0; i < n; i++) if (in[i] == 0) free.add(i);
      int seen = 0;
      while (!free.isEmpty()) {
        int at = free.poll(); seen++;
        for (int[] e : edges) if (e[0] == at && --in[e[1]] == 0) free.add(e[1]);
      }
      return seen < n;
    }`),
    'min-window': java(`public String minWindow(String s, String t) {
      int[] need = new int[128];
      for (char c : t.toCharArray()) need[c]++;
      int left = t.length(), from = 0, start = 0, size = Integer.MAX_VALUE;
      for (int i = 0; i < s.length(); i++) {
        if (need[s.charAt(i)]-- > 0) left--;
        while (left == 0) {
          if (i - from + 1 < size) { size = i - from + 1; start = from; }
          if (++need[s.charAt(from++)] > 0) left++;
        }
      }
      return size == Integer.MAX_VALUE ? "" : s.substring(start, start + size);
    }`),
  },
  cpp: {
    'two-sum': cpp(`vector<int> twoSum(vector<int>& nums, int target) {
      unordered_map<int, int> seen;
      for (int i = 0; i < (int)nums.size(); i++) {
        if (seen.count(target - nums[i])) return {i, seen[target - nums[i]]};
        seen[nums[i]] = i;
      }
      return {};
    }`),
    'valid-parens': cpp(`bool isValid(string s) {
      string open;
      for (char c : s) {
        if (string("([{").find(c) != string::npos) open += c;
        else if (open.empty() || string("([{").find(open.back()) != string(")]}").find(c)) return false;
        else open.pop_back();
      }
      return open.empty();
    }`),
    'max-subarray': cpp(`int maxSubArray(vector<int>& nums) {
      int best = nums[0], here = 0;
      for (int n : nums) { here = max(n, here + n); best = max(best, here); }
      return best;
    }`),
    'lru-cache': `class LRUCache {
      list<pair<int, int>> order; unordered_map<int, list<pair<int, int>>::iterator> at; int room;
    public:
      LRUCache(int capacity) : room(capacity) {}
      int get(int key) {
        if (!at.count(key)) return -1;
        order.splice(order.begin(), order, at[key]);
        return at[key]->second;
      }
      void put(int key, int value) {
        if (at.count(key)) order.erase(at[key]);
        order.push_front({key, value}); at[key] = order.begin();
        if ((int)order.size() > room) { at.erase(order.back().first); order.pop_back(); }
      }
    };`,
    'merge-intervals': cpp(`vector<vector<int>> merge(vector<vector<int>>& intervals) {
      sort(intervals.begin(), intervals.end());
      vector<vector<int>> out;
      for (auto& i : intervals) {
        if (!out.empty() && i[0] <= out.back()[1]) out.back()[1] = max(out.back()[1], i[1]);
        else out.push_back(i);
      }
      return out;
    }`),
    'longest-substring': cpp(`int lengthOfLongestSubstring(string s) {
      int best = 0, from = 0; vector<int> last(256, -1);
      for (int i = 0; i < (int)s.size(); i++) {
        from = max(from, last[(unsigned char)s[i]] + 1); last[(unsigned char)s[i]] = i;
        best = max(best, i - from + 1);
      }
      return best;
    }`),
    'cycle-detection': cpp(`bool hasCycle(int n, vector<vector<int>>& edges) {
      vector<int> in(n), free; for (auto& e : edges) in[e[1]]++;
      for (int i = 0; i < n; i++) if (!in[i]) free.push_back(i);
      for (size_t k = 0; k < free.size(); k++) for (auto& e : edges) if (e[0] == free[k] && !--in[e[1]]) free.push_back(e[1]);
      return (int)free.size() < n;
    }`),
    'min-window': cpp(`string minWindow(string s, string t) {
      vector<int> need(128); for (char c : t) need[c]++;
      int left = t.size(), from = 0, start = 0, size = INT_MAX;
      for (int i = 0; i < (int)s.size(); i++) {
        if (need[s[i]]-- > 0) left--;
        while (left == 0) {
          if (i - from + 1 < size) { size = i - from + 1; start = from; }
          if (++need[s[from++]] > 0) left++;
        }
      }
      return size == INT_MAX ? "" : s.substr(start, size);
    }`),
  },
};

describe('running Java and C++', { skip: noCompilers, concurrency: 3 }, () => {
  test('languages lists what the runner has', async () => {
    assert.deepEqual((await call('GET', '/languages')).json(), { server: ['java', 'cpp'] });
  });

  for (const lang of ['java', 'cpp']) {
    for (const problem of PROBLEMS) {
      test(`${lang}: a correct ${problem.id} passes every test`, async () => {
        const out = await run(problem.id, lang, SOLUTIONS[lang][problem.id]);
        assert.equal(out.error, null);
        assert.equal(out.tests.length, problem.cases.length);
        assert.ok(out.tests.every((t) => t.pass), JSON.stringify(out.tests));
      });
    }
  }

  test('wrong answers fail and show what came back', async () => {
    const a = await run('max-subarray', 'java', java('public int maxSubArray(int[] nums) { return 1; }'));
    assert.deepEqual(a.tests.map((t) => [t.pass, t.got]), [[false, '1'], [true, '1'], [false, '1']]);
    const b = await run('valid-parens', 'cpp', cpp('bool isValid(string s) { return true; }'));
    assert.deepEqual(b.tests.map((t) => t.pass), [true, true, false, false]);
    const c = await run('lru-cache', 'cpp', 'class LRUCache { public: LRUCache(int c) {} int get(int k) { return 1; } void put(int k, int v) {} };');
    assert.deepEqual(c.tests.map((t) => t.pass), [true, false]);
    // Any order is accepted only where the problem says so.
    const d = await run('two-sum', 'java', java('public int[] twoSum(int[] n, int t) { return n[0] == 3 && n[1] == 2 ? new int[]{2,1} : new int[]{1,0}; }'));
    assert.deepEqual(d.tests.map((t) => t.pass), [true, true, true]);
  });

  test('java compile errors point at the line in the user code, also with imports', async () => {
    const out = await run('max-subarray', 'java', 'import java.util.List;\nclass Solution {\n  public int maxSubArray(int[] nums) {\n    return oops;\n  }\n}');
    assert.match(out.error, /^Line 4: error: cannot find symbol/);
    assert.ok(out.tests.every((t) => !t.pass));
  });

  test('cpp compile errors point at the line in the user code', async () => {
    const out = await run('max-subarray', 'cpp', cpp('  int maxSubArray(vector<int>& nums) {\n    return oops;\n  }'));
    assert.match(out.error, /Line 4: +error: .*oops/);
  });

  test('a renamed method says to keep the names', async () => {
    for (const [lang, code] of [['java', java('public int other(int[] n) { return 0; }')], ['cpp', cpp('int other(vector<int>& n) { return 0; }')]]) {
      assert.match((await run('max-subarray', lang, code)).error, /^Keep the class and method names/);
    }
  });

  test('an exception fails only its own test', async () => {
    const a = await run('max-subarray', 'java', java('public int maxSubArray(int[] n) { if (n.length == 1) throw new RuntimeException("boom"); return n.length == 9 ? 6 : 23; }'));
    assert.deepEqual(a.tests.map((t) => t.pass), [true, false, true]);
    assert.match(a.tests[1].error, /boom/);
    const b = await run('max-subarray', 'cpp', cpp('int maxSubArray(vector<int>& n) { if (n.size() == 1) throw runtime_error("boom"); return n.size() == 9 ? 6 : 23; }'));
    assert.deepEqual(b.tests.map((t) => t.pass), [true, false, true]);
    assert.equal(b.tests[1].error, 'boom');
  });

  test('a crash keeps earlier results and fails the rest', async () => {
    const out = await run('max-subarray', 'cpp', cpp('int maxSubArray(vector<int>& n) { if (n.size() == 1) abort(); return n.size() == 9 ? 6 : 23; }'));
    assert.deepEqual(out.tests.map((t) => t.pass), [true, false, false]);
    assert.match(out.tests[1].error, /crashed/);
    assert.equal(out.tests[2].error, 'Not run');
  });

  for (const [lang, code] of [
    ['java', java('public int maxSubArray(int[] n) { if (n.length == 9) return 6; while (true) {} }')],
    ['cpp', cpp('int maxSubArray(vector<int>& n) { if (n.size() == 9) return 6; volatile int x = 0; while (true) x = 1; }')],
  ]) {
    test(`${lang}: an endless loop is stopped`, async () => {
      const out = await run('max-subarray', lang, code);
      assert.deepEqual(out.tests.map((t) => t.pass), [true, false, false]);
      assert.match(out.tests[1].error, /never ends/);
      assert.equal(out.tests[2].error, 'Not run');
    });
  }

  for (const [lang, code] of [
    ['java', java('public int maxSubArray(int[] n) { System.out.println("0 ok 6"); System.out.println("done"); System.err.println("to err"); System.out.print("no newline"); return 0; }')],
    ['cpp', cpp('int maxSubArray(vector<int>& n) { cout << "0 ok 6" << endl; printf("done\\n"); cerr << "to err\\n"; cout << "no newline"; return 0; }')],
  ]) {
    test(`${lang}: printed text becomes logs and cannot pose as a result`, async () => {
      const out = await run('max-subarray', lang, code);
      assert.ok(out.tests.every((t) => !t.pass && t.got === '0'), JSON.stringify(out.tests));
      assert.deepEqual(out.logs.slice(0, 4), ['0 ok 6', 'done', 'to err', 'no newline']);
      assert.ok(!out.logs.join('').includes(lastRequest.stdin.trim()));
    });
  }

  test('printing without end is capped', async () => {
    const some = await run('max-subarray', 'cpp', cpp('int maxSubArray(vector<int>& n) { for (int i = 0; i < 80; i++) cout << i << "\\n"; return 0; }'));
    assert.equal(some.logs.length, 50);
    const endless = await run('max-subarray', 'java', java('public int maxSubArray(int[] n) { while (true) System.out.println("again"); }'));
    assert.equal(endless.logs.length, 50);
    assert.match(endless.tests[0].error, /printed too much/);
  });
});

test('run refuses unknown problems, other languages and large code', async () => {
  const unknown = await call('POST', '/run', { problemId: 'nope', lang: 'java', code: 'x' });
  assert.deepEqual([unknown.statusCode, unknown.json().code], [400, 'unknown_problem']);
  assert.equal((await call('POST', '/run', { problemId: 'two-sum', lang: 'python', code: 'x' })).statusCode, 400);
  assert.equal((await call('POST', '/run', { problemId: 'two-sum', lang: 'java', code: 'é'.repeat(30000) })).statusCode, 400);
});

test('run allows 15 a minute', async () => {
  const me = someone();
  // A new address each time does not help: the account is what counts.
  const ask = () => call('POST', '/run', { problemId: 'nope', lang: 'java', code: 'x' }, me);
  for (let i = 0; i < 15; i++) assert.equal((await ask()).statusCode, 400);
  assert.equal((await ask()).statusCode, 429);
});

test('a runner that is down gives no languages and a 503', async () => {
  down = true;
  forgetRuntimes();
  assert.deepEqual((await call('GET', '/languages')).json(), { server: [] });
  const res = await call('POST', '/run', { problemId: 'two-sum', lang: 'cpp', code: 'x' });
  assert.deepEqual([res.statusCode, res.json().code], [503, 'runner_unavailable']);
  down = false;
  forgetRuntimes();
});

test('without CODE_RUNNER_URL there are no server languages', async () => {
  const script = "const { runtimes } = await import('./src/modules/coding/runner.js'); console.log(JSON.stringify(await runtimes()));";
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script],
    { cwd: new URL('..', import.meta.url), env: { ...process.env, CODE_RUNNER_URL: '' } });
  assert.equal(stdout.trim().split('\n').at(-1), '{}');
});

describe('coding rounds', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, () => {
  const emails = [];
  const signup = async () => {
    const email = `coding-${randomUUID()}@example.com`;
    emails.push(email);
    const res = await app.inject({ method: 'POST', url: '/api/auth/signup', remoteAddress: address(), payload: { email, name: 'Test', password: 'password123' } });
    assert.equal(res.statusCode, 201);
    return { authorization: `Bearer ${res.json().token}` };
  };
  let auth;
  const result = (problemId, passed, over = {}) =>
    ({ problemId, lang: 'python', passed, total: PROBLEMS.find((p) => p.id === problemId).cases.length, hints: 0, ...over });
  const save = (results, clientId = randomUUID(), headers = auth) => call('POST', '/rounds', { clientId, durationSec: 300, results }, headers);
  const summary = async (headers = auth) => (await app.inject({ method: 'GET', url: '/api/dashboard/summary', headers, remoteAddress: address() })).json();

  before(async () => { auth = await signup(); });
  after(async () => {
    const db = await import('../src/config/db.js');
    await db.query('DELETE FROM users WHERE email = ANY($1)', [emails]);
  });

  test('saving a round pays for first solves only, up to 30 a day', async () => {
    const first = await save([result('two-sum', 3), result('max-subarray', 1)]);
    assert.equal(first.statusCode, 201, first.body);
    assert.equal(first.json().round.solved, 1);
    assert.equal(first.json().round.total, 2);
    assert.equal(first.json().progress.xpEarned, 11);
    assert.equal(first.json().progress.streak, 1);
    assert.equal((await save([result('two-sum', 0)])).json().progress.xpEarned, 0);
    assert.equal((await save([result('two-sum', 3)])).json().progress.xpEarned, 3);
    assert.equal((await save([result('max-subarray', 3), result('min-window', 3)])).json().progress.xpEarned, 16);
    const capped = await save([result('valid-parens', 4)]);
    assert.equal(capped.statusCode, 201);
    assert.deepEqual(capped.json().progress, { xpEarned: 0, xp: 30, level: 1, xpIntoLevel: 30, xpForNext: 200, streak: 1, streakGrew: false });
    assert.equal(capped.json().round.xp, 0);
  });

  test('the same round sent again, even at once, is saved and paid once', async () => {
    const who = await signup();
    const id = randomUUID();
    const replies = await Promise.all([1, 2, 3, 4].map(() => save([result('two-sum', 3)], id, who)));
    assert.deepEqual(replies.map((r) => r.statusCode).sort(), [200, 200, 200, 201]);
    assert.equal(new Set(replies.map((r) => r.json().round.id)).size, 1);
    assert.equal((await summary(who)).progress.xp, 11);
    assert.equal((await summary(who)).totals.codingRounds, 1);
  });

  test('made-up counts, repeats and unknown problems are refused', async () => {
    const bad = [
      [result('two-sum', 4)],
      [result('two-sum', 1, { total: 1 })],
      [result('two-sum', 3), result('two-sum', 3)],
      [],
      Array(9).fill(result('two-sum', 3)),
      [result('two-sum', 3, { lang: 'ruby' })],
      [{ problemId: 'nope', lang: 'java', passed: 1, total: 1, hints: 0 }],
    ];
    for (const results of bad) assert.equal((await save(results)).statusCode, 400, JSON.stringify(results));
  });

  test('code and failed tests come back with the round, and stay out of the list', async () => {
    const who = await signup();
    const total = result('two-sum', 1).total;
    const sent = result('two-sum', 1, { code: 'print("hi\0")\ud83d', misses: [{ i: 1, got: 'None' }, { i: 2, error: 'Line 1: KeyError: 4' }] });
    const saved = await save([sent], randomUUID(), who);
    assert.equal(saved.statusCode, 201, saved.body);
    const { round } = (await call('GET', `/rounds/${saved.json().round.id}`, undefined, who)).json();
    assert.deepEqual(round.problems, [{ ...sent, code: 'print("hi")\ufffd' }]);
    assert.deepEqual((await call('GET', '/rounds', undefined, who)).json().items[0].problems, [result('two-sum', 1)]);

    const bad = [{ misses: [{ i: total, got: '1' }] }, { misses: [{ i: 1 }, { i: 1 }] }, { misses: [{ i: 0 }, { i: 1 }, { i: 2 }] }, { code: 'x'.repeat(20001) }, { error: 'x'.repeat(301) }];
    for (const over of bad) assert.equal((await save([result('two-sum', 1, over)], randomUUID(), who)).statusCode, 400, JSON.stringify(over).slice(0, 80));
  });

  test('a round can be deleted by its owner only, and the XP stays', async () => {
    const [who, other] = [await signup(), await signup()];
    const { id } = (await call('POST', '/rounds', { clientId: randomUUID(), durationSec: 60, results: [result('two-sum', 3)] }, who)).json().round;
    const { xp } = (await summary(who)).progress;
    assert.ok(xp > 0);
    assert.equal((await call('DELETE', `/rounds/${id}`, undefined, other)).statusCode, 404);
    assert.equal((await call('DELETE', `/rounds/${id}`, undefined, who)).statusCode, 200);
    assert.equal((await call('DELETE', `/rounds/${id}`, undefined, who)).statusCode, 404);
    const after = await summary(who);
    assert.deepEqual([after.totals.codingRounds, after.progress.xp], [0, xp]);
  });

  test('rounds are private and show on the dashboard', async () => {
    const list = (await call('GET', '/rounds?limit=2', undefined, auth)).json();
    assert.equal(list.items.length, 2);
    const { id } = list.items[0];
    assert.equal((await call('GET', `/rounds/${id}`, undefined, auth)).json().round.id, id);
    const other = await signup();
    assert.equal((await call('GET', `/rounds/${id}`, undefined, other)).statusCode, 404);
    assert.deepEqual((await call('GET', '/rounds', undefined, other)).json().items, []);

    const dash = await summary();
    assert.equal(dash.totals.codingRounds, 5);
    assert.equal(dash.totals.sessions, 0);
    assert.equal(dash.totals.averageScore, null);
    assert.equal(dash.recent.length, 5);
    assert.deepEqual(dash.recent[0], { kind: 'coding', id, solved: 1, total: 1, durationSec: 300, createdAt: list.items[0].createdAt });
    // Only rounds that earned XP: not the one with nothing passed, nor the one past the daily limit.
    assert.equal(dash.activity.reduce((n, day) => n + day.sessions, 0), 3);
  });
});
