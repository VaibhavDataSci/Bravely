// Sends programs to a Piston-compatible sandbox and reads the answers. This server never runs user code.
import { randomBytes } from 'node:crypto';
import { CODE_RUNNER_URL } from '../../config/env.js';
import { buildProgram } from './harness.js';

const CACHE_MS = 60 * 1000;
const MB = 1024 * 1024;
// Java's run time includes compiling, because Piston runs it straight from source.
const LIMITS = { java: { run: 8000 }, cpp: { run: 3000 } };
const COMPILE_TIMEOUT = 10000;
const MAX_LOGS = 50;
const MAX_LINE = 500;

export class RunnerUnavailableError extends Error {}

let cache;
/** Drops the remembered runtime list, so the next request asks again. */
export const forgetRuntimes = () => { cache = undefined; };

async function fetchRuntimes() {
  const found = {};
  if (!CODE_RUNNER_URL) return found;
  try {
    const res = await fetch(`${CODE_RUNNER_URL}/runtimes`, { signal: AbortSignal.timeout(2000) });
    const list = res.ok ? await res.json() : [];
    for (const r of list) {
      const names = [r.language, ...(r.aliases ?? [])];
      if (names.includes('java')) found.java = { language: r.language, version: r.version };
      if (names.includes('c++') || names.includes('cpp')) found.cpp = { language: r.language, version: r.version };
    }
  } catch { /* An unreachable runner means no server languages. */ }
  return found;
}

export function runtimes() {
  if (!cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), list: fetchRuntimes() };
  return cache.list;
}

async function execute(runtime, lang, file, stdin) {
  const runTimeout = LIMITS[lang].run;
  try {
    const res = await fetch(`${CODE_RUNNER_URL}/execute`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...runtime,
        files: [{ name: file.name, content: file.content }],
        stdin,
        compile_timeout: COMPILE_TIMEOUT,
        run_timeout: runTimeout,
        compile_memory_limit: 512 * MB,
        run_memory_limit: 256 * MB,
      }),
      signal: AbortSignal.timeout(COMPILE_TIMEOUT + runTimeout + 10000),
    });
    const body = res.ok ? await res.json() : null;
    if (!body?.run) throw new Error(`runner answered ${res.status}`);
    return body;
  } catch (err) {
    forgetRuntimes();
    throw new RunnerUnavailableError('The code runner did not answer.', { cause: err });
  }
}

const trimError = (lines) => {
  const text = lines.slice(0, 20).join('\n').trim();
  return text.length > 2000 ? `${text.slice(0, 2000)}…` : text;
};

const NAMES_HINT = 'Keep the class and method names from the starting code.';

/** Compiler output with line numbers counted from the top of the user's own code. */
function compileError(text, lang, file) {
  let inTests = false;
  let lines = text.split('\n').filter((line) => line !== 'error: compilation failed');
  if (lang === 'cpp') {
    lines = lines.map((line) => line.replace(/^solution\.cpp:(\d+):(?:\d+:)?/, 'Line $1:'));
    inTests = lines.find((line) => /\berror:/.test(line))?.startsWith('harness.cpp') ?? false;
  } else {
    let first = true;
    lines = lines.map((line) => line.replace(/^.*?\.java:(\d+):/, (_, n) => {
      const own = Number(n) - file.userLine + 1;
      if (first) inTests = own < 1;
      first = false;
      return own < 1 ? 'In the test code:' : `Line ${own}:`;
    }));
  }
  if (inTests) lines.unshift(NAMES_HINT);
  return trimError(lines) || 'Your code did not compile.';
}

/** Why the program ended before every test had run. */
function stopReason(run, lang) {
  if (run.status === 'OL' || run.status === 'EL') return 'Stopped because your code printed too much.';
  if (run.status === 'TO' || run.signal === 'SIGKILL') {
    return `Stopped after ${LIMITS[lang].run / 1000} seconds or for using too much memory. Is there a loop that never ends?`;
  }
  if (run.signal) return `Your code crashed (${run.signal}).`;
  return 'Your code stopped before the tests finished.';
}

const plain = (value, anyOrder) => JSON.stringify(anyOrder && Array.isArray(value) ? [...value].sort() : value);

function judge(problem, test, status, payload) {
  let value;
  try { value = JSON.parse(payload); } catch { value = undefined; }
  if (status === 'err') test.error = String(value ?? payload).slice(0, MAX_LINE);
  else {
    test.pass = value !== undefined && plain(value, problem.anyOrder) === plain(JSON.parse(test.expected), problem.anyOrder);
    test.got = payload.slice(0, MAX_LINE);
  }
}

/** Resolves to the same shape the browser's runner returns: { error, logs, tests }. */
export async function runCode(problem, lang, code) {
  const runtime = (await runtimes())[lang];
  if (!runtime) throw new RunnerUnavailableError('The code runner is not available.');
  const file = buildProgram(problem, lang, code);
  const marker = `bv-${randomBytes(16).toString('hex')}`;
  const { compile, run } = await execute(runtime, lang, file, `${marker}\n`);
  const out = { error: null, logs: [], tests: problem.cases.map(({ input, expected }) => ({ input, expected, pass: false })) };

  if (compile && compile.code !== 0) {
    out.error = compile.signal ? 'Your code took too long to compile.' : compileError(compile.stderr || compile.output || '', lang, file);
    return out;
  }

  let started = false;
  const done = new Set();
  const log = (line) => { if (out.logs.length < MAX_LOGS) out.logs.push(line.slice(0, MAX_LINE)); };
  const lines = String(run.stdout ?? '').split('\n');
  if (lines.at(-1) === '') lines.pop();
  for (const line of lines) {
    const at = line.indexOf(marker);
    if (at === -1) { log(line); continue; }
    if (at > 0) log(line.slice(0, at));
    const [, index, status, payload] = line.slice(at + marker.length).match(/^ (?:start|done|(\d+) (ok|err) (.*))$/) ?? [];
    started = true;
    const test = out.tests[index];
    if (test && !done.has(index)) { done.add(index); judge(problem, test, status, payload); }
  }

  // Java compiles as part of the run, so its compile errors arrive here.
  if (!started && lang === 'java' && run.code && /error: compilation failed/.test(run.stderr ?? '')) {
    out.error = compileError(run.stderr, lang, file);
    return out;
  }
  const unfinished = out.tests.filter((_, i) => !done.has(String(i)));
  unfinished.forEach((test, i) => { test.error = i ? 'Not run' : stopReason(run, lang); });
  return out;
}
