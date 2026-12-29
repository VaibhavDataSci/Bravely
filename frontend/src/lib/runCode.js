// Runs the user's Python or JavaScript against a problem's tests, on their own device.
// It happens in a worker, so a stuck loop cannot freeze the page. Other languages cannot run here yet.
import { PYTHON_JUDGE } from './pythonJudge';

export const canRun = (lang) => lang === 'python' || lang === 'javascript';

const TIME_LIMIT = 3000;

/** The name the answer must use, taken from the starter code. */
export const answerName = (problem, lang) => problem.starterCode[lang].match(/(?:function|class|def)\s+(\w+)/)[1];

/** Turns the written tests into arguments, or into calls for a class such as LRUCache. */
export function readCases(problem) {
  return problem.testCases.map(({ input, expected }) => ({
    input,
    expected,
    want: JSON.parse(expected),
    ...(/^\w+\(/.test(input)
      ? { calls: [...input.matchAll(/(\w+)\(([^)]*)\)/g)].map(([, name, args]) => [name, JSON.parse(`[${args}]`)]) }
      : { args: JSON.parse(`[${input}]`) }),
  }));
}

/** Runs inside the worker as text, so it must not use anything from outside itself. */
export function judge({ code, name, cases, anyOrder }, post) {
  const show = (v) => { try { return v === undefined ? 'nothing (undefined)' : JSON.stringify(v) ?? String(v); } catch { return String(v); } };
  const plain = (v) => JSON.stringify(anyOrder && Array.isArray(v) ? [...v].sort() : v);
  let logs = 0;
  const log = (...parts) => { logs += 1; if (logs <= 50) post({ log: parts.map((p) => (typeof p === 'string' ? p : show(p))).join(' ') }); };
  const fakeConsole = { log, info: log, warn: log, error: log, debug: log };
  let answer;
  try {
    answer = new Function('console', `${code}\n;return typeof ${name} === 'undefined' ? undefined : ${name};`)(fakeConsole);
    if (typeof answer !== 'function') throw new Error(`Keep the name ${name}, so the tests can find your answer.`);
  } catch (e) {
    post({ error: String(e) });
    return;
  }
  cases.forEach((c, i) => {
    try {
      let got;
      if (c.calls) {
        const made = new answer(...c.calls[0][1]);
        c.calls.slice(1).forEach(([method, args]) => { got = made[method](...args); });
      } else got = answer(...c.args);
      post({ test: i, pass: plain(got) === plain(c.want), got: show(got) });
    } catch (e) {
      post({ test: i, pass: false, error: String(e) });
    }
  });
  post({ done: true });
}

const NO_NETWORK = "for (const k of ['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','indexedDB','caches','BroadcastChannel']) { try { self[k] = undefined; } catch {} }";

const workerFrom = (source, options) => {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const worker = new Worker(url, options);
  worker.addEventListener('message', () => URL.revokeObjectURL(url), { once: true });
  return worker;
};

const startJavaScript = () => {
  const worker = workerFrom(`${NO_NETWORK}
const judge = ${judge.toString()};
onmessage = (e) => judge(e.data, (m) => postMessage(m));
postMessage({ ready: true });`);
  return { worker, ready: firstWord(worker) };
};

// Real Python (Pyodide), served by this site. About 6 MB the first time, then the browser keeps it.
const startPython = () => {
  const worker = workerFrom(`
import { loadPyodide } from ${JSON.stringify(`${window.location.origin}/python/pyodide.mjs`)};
try {
  const py = await loadPyodide({ indexURL: ${JSON.stringify(`${window.location.origin}/python/`)} });
  py.runPython(${JSON.stringify(PYTHON_JUDGE)});
  const judge = py.globals.get('judge');
  ${NO_NETWORK}
  onmessage = ({ data }) => judge(data.code, data.name, JSON.stringify(data.cases), data.anyOrder, (m) => postMessage(JSON.parse(m)));
  postMessage({ ready: true });
} catch (e) { postMessage({ broken: String(e) }); }`, { type: 'module' });
  return { worker, ready: firstWord(worker) };
};

const firstWord = (worker) => new Promise((resolve, reject) => {
  worker.addEventListener('message', ({ data }) => (data.ready ? resolve() : reject(new Error(data.broken))), { once: true });
  worker.addEventListener('error', (e) => { e.preventDefault(); reject(new Error(e.message)); }, { once: true });
});

/** Keeps one started worker per language, because Python takes a moment to start. */
export function createRunner({ limit = TIME_LIMIT } = {}) {
  const started = {};
  const get = (lang) => {
    if (!started[lang]) {
      started[lang] = lang === 'python' ? startPython() : startJavaScript();
      started[lang].ready.catch(() => { started[lang]?.worker.terminate(); delete started[lang]; });
    }
    return started[lang];
  };
  const drop = (lang) => { started[lang]?.worker.terminate(); delete started[lang]; };

  return {
    /** Starts a language early. Resolves when it can run code. */
    warm: (lang) => get(lang).ready,

    /** Resolves to { error, logs, tests: [{ input, expected, pass, got, error }] }. */
    async run(problem, lang, code) {
      const cases = readCases(problem);
      const out = { error: null, logs: [], tests: cases.map(({ input, expected }) => ({ input, expected, pass: false })) };
      const { worker, ready } = get(lang);
      await ready;
      return new Promise((resolve) => {
        let ran = 0;
        const finish = (stuck) => {
          clearTimeout(timer);
          worker.onmessage = null;
          // JavaScript answers can change the worker they ran in, so each run gets a new one.
          if (stuck || lang === 'javascript') drop(lang);
          resolve(out);
        };
        const timer = setTimeout(() => {
          out.tests.slice(ran).forEach((t, i) => { t.error = i ? 'Not run' : `Stopped after ${limit / 1000} seconds. Is there a loop that never ends?`; });
          finish(true);
        }, limit);
        worker.onmessage = ({ data }) => {
          if (data.log !== undefined) out.logs.push(data.log);
          else if (data.done) finish();
          else if (data.test === undefined) { out.error = data.error; finish(); }
          else { const { test, ...result } = data; Object.assign(out.tests[test], result); ran = test + 1; }
        };
        worker.onerror = (e) => { e.preventDefault(); out.error = e.message || 'Your code stopped with an error.'; finish(true); };
        worker.postMessage({ code, name: answerName(problem, lang), cases, anyOrder: Boolean(problem.anyOrder) });
      });
    },

    dispose: () => Object.keys(started).forEach(drop),
  };
}
