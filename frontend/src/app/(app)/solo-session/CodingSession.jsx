"use client";
import React, { Fragment, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Lightbulb, Play, SendHorizontal, Volume2, VolumeX, X } from 'lucide-react';
import { api } from '@/lib/api';
import { guardLeaving } from '@/lib/leaveGuard';
import { forgetDraft, keepDraft, takeDraft } from '@/lib/codingDraft';
import { InterviewerStage } from '@/components/practice/InterviewerStage';
import { useAuth } from '@/contexts/AuthContext';
import { pieces } from '@/lib/highlight';
import { savedInterviewer } from '@/lib/interviewers';
import { inWords, resultToSave } from '@/lib/codingReport';
import { canRun, createRunner } from '@/lib/runCode';
import { CODING_LINES, greeting } from '@/lib/script';
import { useInterviewerVoice } from '@/lib/useInterviewerVoice';
import { CODING_AI_MESSAGES, getProblemsForSession, languagesFor } from './codingProblems';
import base from './SoloSession.module.css';
import s from './coding.module.css';

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const QUICK = [
  ['I would use a hash map', CODING_LINES.hashMap],
  ['It is O(n) time and O(n) space', CODING_LINES.complexity],
  ['Let me trace an example', CODING_LINES.trace],
];
const TABS = [['problem', 'Problem'], ['code', 'Code'], ['interviewer', 'Interviewer']];

/** Shows `code` marks inside a problem text. */
const Rich = ({ text }) => text.split(/`([^`]+)`/).map((part, i) => (i % 2 ? <code key={i}>{part}</code> : <Fragment key={i}>{part}</Fragment>));

function Editor({ code, lang, label, onChange }) {
  // Tab indents. After Escape it moves on instead, so the keyboard is never stuck here.
  const free = useRef(false);
  const onKeyDown = (e) => {
    const box = e.currentTarget;
    const insert = (text) => { e.preventDefault(); box.setRangeText(text, box.selectionStart, box.selectionEnd, 'end'); onChange(box.value); };
    if (e.key === 'Escape') { free.current = true; return; }
    if (e.key === 'Tab' && !e.shiftKey && !free.current) insert(lang === 'python' ? '    ' : '  ');
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      const line = box.value.slice(0, box.selectionStart).split('\n').at(-1);
      insert(`\n${line.match(/^\s*/)[0]}${/[:{[(]\s*$/.test(line) ? (lang === 'javascript' ? '  ' : '    ') : ''}`);
    }
    if (e.key !== 'Shift') free.current = false;
  };
  return (
    <div className={s.editor}>
      <div className={s.lines} aria-hidden="true">{code.split('\n').map((_, i) => <span key={i}>{i + 1}</span>)}</div>
      <div className={s.paper}>
        <pre aria-hidden="true">{pieces(code, lang).map(([kind, text], i) => (kind ? <span key={i} data-kind={kind}>{text}</span> : text))}{'\n'}</pre>
        <textarea value={code} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} aria-label={label} aria-describedby="editor-keys"
          spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" wrap="off" />
      </div>
      <p id="editor-keys" className="sr-only">Tab indents. Press Escape, then Tab, to leave the editor.</p>
    </div>
  );
}

function Tests({ problem, lang, result }) {
  return (
    <>
      {result?.error && <p className={s.broken}>{result.error}</p>}
      <ol className={s.tests}>
        {problem.testCases.map((t, i) => {
          const r = result && !result.error ? result.tests[i] : null;
          return (
            <li key={i} data-state={r ? (r.pass ? 'pass' : 'fail') : undefined}>
              <span key={r ? 'done' : 'wait'} className={`${s.mark} ${r ? 'bv-popin' : ''}`} style={{ '--i': i }}>{r ? (r.pass ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />) : i + 1}<span className="sr-only">{r ? (r.pass ? 'Passed' : 'Failed') : 'Not run'}</span></span>
              <div>
                <code>{t.input}</code>
                <p>Expected <code>{inWords(t.expected, lang)}</code>{r && !r.pass && (r.error ? <span className={s.wrong}>{r.error}</span> : <span className={s.wrong}>You returned <code>{r.got}</code></span>)}</p>
              </div>
            </li>
          );
        })}
      </ol>
      {result?.logs.length > 0 && <><h3>Printed</h3><pre className={s.logs}>{result.logs.join('\n')}</pre></>}
    </>
  );
}

export default function CodingSession({ config, resume }) {
  const router = useRouter();
  const [interviewer] = useState(() => savedInterviewer());
  const [problems] = useState(() => getProblemsForSession(config, resume));
  const [opening] = useState(() => [pick(CODING_AI_MESSAGES.intro), pick(CODING_AI_MESSAGES.askApproach)]);
  const languages = languagesFor(config?.roleId);
  const { user, refreshUser } = useAuth();
  // Browser Back leaves without asking, so this tab keeps the code and puts it back when the same round opens again.
  const round = `${user?.id}:${problems.map((p) => p.id).join(',')}`;
  const [kept] = useState(() => takeDraft(round));
  const { say, stop: hush, speaking, face } = useInterviewerVoice(interviewer);

  const [at, setAt] = useState(0);
  const [lang, setLang] = useState(() => [kept?.lang, config?.retry?.lang].find((id) => languages.some((l) => l.id === id)) ?? languages[0].id);
  // Trying one problem again starts from the answer in the report.
  const [drafts, setDrafts] = useState(() => kept?.drafts ?? (config?.retry?.code ? { [`${config.retry.problemId}:${config.retry.lang}`]: config.retry.code } : {}));
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(true);
  const [notice, setNotice] = useState('');
  const [hints, setHints] = useState(0);
  const [sent, setSent] = useState([]);
  const [finished, setFinished] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [time, setTime] = useState(0);
  const [muted, setMuted] = useState(false);
  const [tab, setTab] = useState('problem');
  // Java and C++ need the server's sandbox. Empty until it says it has one.
  const [onServer, setOnServer] = useState([]);
  const [saved, setSaved] = useState({ state: 'saving' });
  const [words, setWords] = useState('');
  const [thinking, setThinking] = useState(false);
  const [scripted, setScripted] = useState(false);
  const [roundId] = useState(() => crypto.randomUUID());
  const [chat, setChat] = useState(() => opening.map((text) => ({ text })));
  const runner = useRef(null);
  const chatRef = useRef(null);
  const leaveRef = useRef(null);

  const problem = problems[at];
  const language = languages.find((l) => l.id === lang);
  const place = `${problem.id}:${lang}`;
  const code = drafts[place] ?? problem.starterCode[lang] ?? language.starter;
  const inBrowser = canRun(lang);
  const runnable = inBrowser || onServer.includes(lang);
  const submitted = sent.length > at;
  const last = at === problems.length - 1;
  const passed = result && !result.error ? result.tests.filter((t) => t.pass).length : 0;

  useEffect(() => { say(greeting(interviewer.name), ...opening); }, [say, interviewer, opening]);
  useEffect(() => { if (finished) return undefined; const t = setInterval(() => setTime((x) => x + 1), 1000); return () => clearInterval(t); }, [finished]);
  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight }); }, [chat, tab]);
  useEffect(() => { if (leaving) leaveRef.current?.showModal(); }, [leaving]);
  useEffect(() => { if (finished) forgetDraft(); else if (Object.keys(drafts).length) keepDraft(round, lang, drafts); }, [finished, round, lang, drafts]);
  useEffect(() => {
    const made = createRunner();
    runner.current = made;
    return () => { made.dispose(); runner.current = null; };
  }, []);
  useEffect(() => {
    let gone = false;
    api('/api/coding/languages').then(({ server }) => { if (!gone) setOnServer(server); }).catch(() => {});
    return () => { gone = true; };
  }, []);
  // Get the language ready before it is needed.
  useEffect(() => {
    if (!canRun(lang)) return undefined;
    let gone = false;
    const tell = (text) => { if (!gone) { setStarting(false); setNotice(text); } };
    runner.current?.warm(lang).then(() => tell(''), () => tell(`${language.name} did not start. Check your connection, then run again.`));
    return () => { gone = true; };
  }, [lang, language.name]);

  const speak = (text) => { if (!muted) say(text); setChat((c) => [...c, { text }]); };

  const changeLanguage = (id) => { setLang(id); setResult(null); setNotice(''); setStarting(canRun(id)); };

  const run = async () => {
    setRunning(true); setNotice(''); setResult(null);
    try {
      const out = inBrowser ? await runner.current.run(problem, lang, code)
        : await api('/api/coding/run', { method: 'POST', body: { problemId: problem.id, lang, code } });
      setResult({ ...out, code });
      return out;
    } catch (err) {
      setNotice(inBrowser || !err?.status ? `${language.name} did not start. Check your connection, then run again.` : err.message);
      return null;
    } finally { setRunning(false); setStarting(false); }
  };
  const comment = (out) => {
    const lines = out.tests.every((t) => t.pass) ? CODING_AI_MESSAGES.passed : CODING_AI_MESSAGES.failed;
    // Not the same sentence twice in a row.
    speak(out.error ? CODING_LINES.broken : pick(lines.filter((text) => text !== chat.at(-1)?.text)));
  };
  const check = async () => { const out = await run(); if (out) comment(out); };

  const submit = async () => {
    let out = null;
    if (runnable) {
      out = result?.code === code ? result : await run();
      if (!out) return;
      comment(out);
    } else speak(CODING_LINES.cannotRun);
    setSent((list) => [...list, { id: problem.id, lang, title: problem.title, language: language.name, hints, total: problem.testCases.length, passed: out ? out.tests.filter((t) => t.pass).length : null, save: out && resultToSave({ problemId: problem.id, lang, hints, code, total: problem.testCases.length, out }) }]);
  };

  // Safe to repeat: the server keeps one round per id.
  const saveRound = async () => {
    const results = sent.flatMap((x) => x.save ?? []);
    if (!results.length) { setSaved({ state: 'none' }); return; }
    setSaved({ state: 'saving' });
    try {
      const { round } = await api('/api/coding/rounds', { method: 'POST', body: { clientId: roundId, durationSec: time, results } });
      setSaved({ state: 'saved', id: round.id, xp: round.xp });
      refreshUser();
    } catch { setSaved({ state: 'failed' }); }
  };

  const next = () => {
    if (last) { hush(); if (!muted) say(CODING_LINES.complete); setFinished(true); saveRound(); return; }
    setAt(at + 1); setResult(null); setHints(0); setNotice(''); setTab('problem');
    speak(CODING_LINES.next);
  };
  const hint = () => { speak(problem.hints[hints]); setHints(hints + 1); };
  const reply = (text, answer) => { setChat((c) => [...c, { me: true, text }]); speak(answer); };
  const talk = async (e) => {
    e.preventDefault();
    const text = words.trim();
    if (!text || thinking) return;
    setWords('');
    const history = [...chat, { me: true, text }];
    setChat(history);
    setThinking(true);
    try {
      const { reply: answer } = await api('/api/ai/coding', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        body: {
          name: interviewer.name, problem: problem.title, lang: language.name, code,
          tests: !result ? 'not run yet' : result.error ? 'the code stopped with an error' : `${passed} of ${result.tests.length} passed`,
          history: history.slice(-20).map((m) => ({ from: m.me ? 'me' : 'ai', text: m.text })),
        },
      });
      speak(answer);
      setScripted(false);
    } catch { setScripted(true); }
    setThinking(false);
  };
  // Where the person was going when they were asked: the dashboard, or a page from the menu.
  const goal = useRef(null);
  const toDashboard = () => { hush(); router.push('/dashboard'); };
  // Leaving through the dialog throws the code away, as the dialog says.
  const leave = () => { const go = goal.current ?? toDashboard; forgetDraft(); hush(); leaveRef.current?.close(); go(); };
  useEffect(() => (finished ? undefined : guardLeaving((go) => { goal.current = go; setLeaving(true); })), [finished]);

  const summary = running ? 'Running the tests'
    : notice || (result ? (result.error ? 'Your code stopped with an error' : `${passed} of ${result.tests.length} tests passed`)
      : !runnable ? `${language.name} can’t run here yet. Python and JavaScript can.`
        : inBrowser && starting ? `Getting ${language.name} ready` : `${problem.testCases.length} tests, not run yet`);

  const header = (
    <header className={`${base.top} ${s.top}`}>
      <strong>{config?.role || 'Coding round'}</strong>
      {!finished && (
        <div className={base.steps}>
          <div aria-hidden="true">{problems.map((p, i) => <i key={p.id} data-state={i < at ? 'done' : i === at ? 'now' : undefined} />)}</div>
          <span>{at + 1} of {problems.length}</span>
        </div>
      )}
      <div className={base.right}>
        <span className={s.time} aria-label="Time so far">{clock(time)}</span>
        {!finished && <button type="button" className="bv-btn bv-btn--ghost" onClick={() => { goal.current = null; setLeaving(true); }}><X size={18} aria-hidden="true" /><span className={base.wide}>Leave</span><span className={`${base.narrow} sr-only`}>Leave</span></button>}
      </div>
    </header>
  );

  if (finished) {
    return (
      <div className={`${base.root} ${s.root}`}>
        {header}
        <div className={s.end}>
          <h1>You finished {sent.length === 1 ? 'the problem' : `all ${sent.length} problems`}</h1>
          <p role="status">
            It took {clock(time)}.{' '}
            {{ saving: 'Saving', saved: `Saved to your reports${saved.xp ? `, +${saved.xp}\u00a0XP` : ''}.`, none: 'Nothing was run, so there is nothing to save.', failed: 'These results could not be saved.' }[saved.state]}
          </p>
          <ul>
            {sent.map((r, i) => (
              <li key={r.title} className="bv-rise" style={{ '--i': i, '--d': '120ms' }}>
                <strong>{r.title}</strong>
                <span>{r.language}{r.hints ? `, ${r.hints} ${r.hints === 1 ? 'hint' : 'hints'}` : ', no hints'}</span>
                <b>{r.passed === null ? 'Not run' : `${r.passed} of ${r.total} tests`}</b>
              </li>
            ))}
          </ul>
          <div>
            {saved.state === 'failed' ? <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" onClick={saveRound}>Save again</button>
              : saved.state !== 'none' && <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" disabled={saved.state === 'saving'} onClick={() => router.push(`/report?coding=${saved.id}`)}>See the report</button>}
            <button type="button" className={`bv-btn ${saved.state === 'none' ? 'bv-btn--primary' : 'bv-btn--ghost'} bv-btn--lg`} onClick={toDashboard}>Back to dashboard</button>
            <button type="button" className="bv-btn bv-btn--ghost bv-btn--lg" onClick={() => router.push('/solo-select')}>Set up another round</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`${base.root} ${s.root}`}>
      {header}
      <div className={s.tabs} role="tablist" aria-label="Coding round">
        {TABS.map(([id, name]) => <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls={`part-${id}`} aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>)}
      </div>

      <div className={s.columns} data-tab={tab}>
        <section className={s.problem} id="part-problem" data-part="problem" aria-label="Problem" tabIndex={-1} key={problem.id}>
          <h1>{problem.title}</h1>
          <p className={s.meta}>{problem.difficulty}, {problem.tags.map((t) => t.replace(/-/g, ' ')).join(', ')}</p>
          {problem.description.split('\n\n').map((part, i) => (part.includes('\n- ')
            ? <Fragment key={i}><p><Rich text={part.split('\n- ')[0]} /></p><ul>{part.split('\n- ').slice(1).map((li) => <li key={li}><Rich text={li} /></li>)}</ul></Fragment>
            : <p key={i}><Rich text={part} /></p>))}
          <h2>{problem.examples.length > 1 ? 'Examples' : 'Example'}</h2>
          {problem.examples.map((ex) => (
            <dl key={ex.input} className={s.example}>
              <div><dt>Input</dt><dd>{ex.input}</dd></div>
              <div><dt>Output</dt><dd>{ex.output}</dd></div>
              {ex.explanation && <p>{ex.explanation}</p>}
            </dl>
          ))}
          <h2>Limits</h2>
          <ul className={s.limits}>{problem.constraints.map((c) => <li key={c}>{c.replace(/<=/g, '≤')}</li>)}</ul>
          <h2>Aim for</h2>
          <p>{problem.expectedComplexity.time} time, {problem.expectedComplexity.space} space</p>
          <h2>Hints</h2>
          {hints > 0 && <ol className={s.hints}>{problem.hints.slice(0, hints).map((h) => <li key={h} className="bv-rise">{h}</li>)}</ol>}
          {hints < problem.hints.length
            ? <button type="button" className={s.hint} onClick={hint}><Lightbulb size={18} aria-hidden="true" /> {hints ? 'Show another hint' : 'Show a hint'}</button>
            : <p className={s.meta}>That was the last hint</p>}
        </section>

        <section className={s.work} id="part-code" data-part="code" aria-label="Your answer">
          <div className={s.bar}>
            <label>
              <span className="sr-only">Language</span>
              <select value={lang} onChange={(e) => changeLanguage(e.target.value)} disabled={running}>
                {languages.map((l) => <option key={l.id} value={l.id}>{l.name}{canRun(l.id) || onServer.includes(l.id) ? '' : ' (can’t run yet)'}</option>)}
              </select>
            </label>
            <span className={s.file}>solution{language.ext}</span>
          </div>
          <Editor code={code} lang={lang} label={`Your ${language.name} answer`} onChange={(text) => setDrafts((d) => ({ ...d, [place]: text }))} />
          <div className={s.results}><Tests problem={problem} lang={lang} result={result} /></div>
          <div className={s.dock}>
            <p role="status" data-state={!running && result ? (!result.error && passed === result.tests.length ? 'pass' : 'fail') : undefined}>{summary}</p>
            {runnable && <button type="button" className={`bv-btn ${submitted ? 'bv-btn--ghost' : 'bv-btn--secondary'}`} onClick={check} disabled={running}><Play size={17} aria-hidden="true" /> Run tests</button>}
            {submitted
              ? <button type="button" className="bv-btn bv-btn--primary" onClick={next} disabled={running}>{last ? 'See results' : 'Next problem'} <ArrowRight size={18} aria-hidden="true" /></button>
              : <button type="button" className="bv-btn bv-btn--primary" onClick={submit} disabled={running}>Submit</button>}
          </div>
        </section>

        <section className={s.side} id="part-interviewer" data-part="interviewer" aria-label="Interviewer">
          <InterviewerStage person={interviewer} face={face} className={s.stage} mode={speaking ? 'speaking' : running || thinking ? 'thinking' : 'idle'}>
            <button type="button" className={s.sound} aria-pressed={muted} aria-label="Mute the interviewer" title={muted ? 'Turn the voice on' : 'Mute the interviewer'}
              onClick={() => { setMuted(!muted); if (!muted) hush(); }}>
              {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
            </button>
          </InterviewerStage>
          <div className={s.chat} ref={chatRef} role="log" aria-label="What was said" tabIndex={0}>
            {chat.map((m, i) => <p key={i} className="bv-rise" data-me={m.me}><span className="sr-only">{m.me ? 'You: ' : `${interviewer.name}: `}</span>{m.text}</p>)}
          </div>
          <div className={s.replies}>
            <h2>Reply</h2>
            {QUICK.map(([text, answer]) => <button key={text} type="button" onClick={() => reply(text, answer)}>{text}</button>)}
            <form onSubmit={talk}>
              <input className="bv-input" value={words} onChange={(e) => setWords(e.target.value)} maxLength={600} placeholder={`Tell ${interviewer.name} your idea`} aria-label={`Message to ${interviewer.name}`} autoComplete="off" />
              <button type="submit" className={s.send} disabled={!words.trim() || thinking} aria-label="Send"><SendHorizontal size={18} aria-hidden="true" /></button>
            </form>
            {scripted && <p role="status">{interviewer.name} can’t answer that right now. Pick one of the replies above.</p>}
          </div>
        </section>
      </div>

      {leaving && (
        <dialog ref={leaveRef} className={base.dialog} aria-labelledby="leave-h" onClose={() => { goal.current = null; setLeaving(false); }}>
          <h2 id="leave-h">Leave the coding round?</h2>
          <p>Your code is not saved, so you will start again next time.</p>
          <div>
            <button type="button" className="bv-btn bv-btn--primary" onClick={() => leaveRef.current.close()}>Keep going</button>
            <button type="button" className="bv-btn bv-btn--ghost" onClick={leave}>Leave</button>
          </div>
        </dialog>
      )}
    </div>
  );
}
