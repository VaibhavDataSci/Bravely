"use client";
import { useRouter } from 'next/navigation';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Check, Video, VideoOff, Volume2, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { audioForm } from '@/lib/useRecorder';
import { useCamera } from '@/lib/useCamera';
import { useListener } from '@/lib/useListener';
import { hearOut } from '@/lib/turns';
import { TalkBar } from '@/components/practice/TalkBar';
import { PartsBar } from '@/components/practice/PartsBar';
import { InterviewerChoice } from '@/components/practice/InterviewerChoice';
import { Words } from '@/components/motion/Words';
import { InterviewerStage } from '@/components/practice/InterviewerStage';
import { SelfView } from '@/components/practice/SelfView';
import { SessionNotice } from '@/components/practice/SessionNotice';
import { INTERVIEWERS, savedInterviewer } from '@/lib/interviewers';
import { askNext, spareQuestion, writtenQuestions } from '@/lib/nextTurn';
import { partAt, partsOf, sectionsOf, timeLeft } from '@/lib/plan';
import { askedInOrder, judge, judgeAndSave, saveSession } from '@/lib/saveSession';
import { CALL_END, TALK, greeting } from '@/lib/script';
import { forgetAnswers, keepAnswers, keptAnswers } from '@/lib/unfinished';
import { prepareLine } from '@/lib/voice';
import { useInterviewerVoice } from '@/lib/useInterviewerVoice';
import styles from './SoloSession.module.css';

// How to shape each kind of answer, shown under the question.
const HINTS = {
  story: 'Say what was happening, what you did, and how it ended.',
  explain: 'Give the short answer first, then one example.',
  design: 'Start with the goal, then the main parts, then one trade-off.',
  ask: 'Ask about the work, the team or the next step.',
};

// A talk without a set length, such as the one after Play, has three questions.
const TOTAL = 3;
// A jump this long between two looks at the clock means the computer was asleep.
const ASLEEP = 120000;
const DEFAULT_CONFIG = { role: 'Software Engineer', roleId: 'se', interviewRound: 'technical' };
const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
// The recording itself is the problem, so sending it again cannot help.
const UNUSABLE = ['no_speech', 'too_short', 'too_large', 'no_file'];

async function microphoneAllowed() {
  try { return (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { return false; }
}

/** Asks before throwing away an answer that is still being given. */
function LeaveDialog({ onStay, onLeave, answered }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal?.(); }, []);
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby="leave-h" onCancel={onStay}>
      <h2 id="leave-h">End the interview now?</h2>
      <p>{answered ? 'You get a report about the answers you have finished. What you are saying now is not in it.' : 'You have not finished an answer yet, so there is no report.'}</p>
      <div>
        <button type="button" className="bv-btn bv-btn--primary" onClick={onStay}>Go on with the interview</button>
        <button type="button" className="bv-btn bv-btn--ghost" onClick={onLeave}>End it</button>
      </div>
    </dialog>
  );
}

// What the camera saw during each answer, or nothing when it was off the whole time.
const seenBy = (given) => (given.some((a) => a.look) ? given.map((a) => a.look ?? null) : undefined);

// How long the interviewer looks at the resume before asking about it.
const LOOK_MS = 2600;

export default function SoloSessionPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [config] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_CONFIG;
    try {
      const saved = sessionStorage.getItem('aia_session_config');
      return saved ? JSON.parse(saved) : DEFAULT_CONFIG;
    } catch {
      return DEFAULT_CONFIG;
    }
  });

  useEffect(() => {
    if (config?.interviewRound === 'coding') router.replace('/coding');
  }, [config?.interviewRound, router]);

  const roleName = config.role || DEFAULT_CONFIG.role;
  const [qIndex, setQIndex] = useState(0);
  // The question being asked: { reaction, question, kind, fromResume }.
  const [turn, setTurn] = useState(null);
  // An interview that a reload cut off, with its answers.
  const [stopped, setStopped] = useState(() => { const kept = typeof window === 'undefined' ? null : keptAnswers(); return kept && JSON.stringify(kept.config) === JSON.stringify(config) ? kept : null; });
  // stopped (only after a reload) -> choose -> ask (only when the browser has not allowed the microphone yet) -> interview
  const [stage, setStage] = useState(stopped ? 'stopped' : 'choose');
  // thinking (no question yet) -> asking -> listening -> sending -> the next question, and at the end saving
  const [phase, setPhase] = useState('thinking');
  const [answered, setAnswered] = useState(0);
  const [asking, setAsking] = useState(false);
  const [since, setSince] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [interviewer, setInterviewer] = useState(() => savedInterviewer());
  // Something only the person can decide: { kind, body, resolve }. The interview waits for it.
  const [problem, setProblem] = useState(null);
  // The interviewer looks down at the resume first, and only then asks.
  const [reading, setReading] = useState(false);
  const [shown, setShown] = useState(false);

  // An interview with a set length goes by the clock: { from, lost }. Time in which it had to wait for the person is not counted.
  const parts = useMemo(() => (config.opening ? null : partsOf(config)), [config]);
  const clock = useRef(null);
  const [spent, setSpent] = useState(0);
  const minutesSpent = () => (clock.current ? (Date.now() - clock.current.from - clock.current.lost) / 60000 : 0);
  useEffect(() => {
    if (!parts || stage !== 'interview') return undefined;
    let last = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      if (now - last > ASLEEP) clock.current.lost += now - last;
      last = now;
      if (!clock.current.waiting) setSpent(minutesSpent());
    }, 1000);
    return () => clearInterval(t);
  }, [parts, stage]);
  // Judgements of the parts that are over, by part and number of answers. They are made while the talk goes on.
  const judged = useRef(new Map());

  const mic = useListener(parts ? { maxSeconds: 300, silentAfter: 60000 } : undefined);
  const { say, stop: hush, speaking, face } = useInterviewerVoice(interviewer);
  const camera = useCamera();
  const { note: noteCamera } = camera;
  const heardWords = phase === 'listening' && Boolean(mic.answer?.started);
  // While the interviewer asks, the camera learns how the person usually sits. While they answer, it looks for what changes.
  useEffect(() => { noteCamera(stage !== 'interview' ? null : heardWords ? 'answer' : phase === 'asking' ? 'asking' : null); }, [noteCamera, stage, phase, heardWords]);
  const answers = useRef([]);
  // Rises when the interview starts, ends or is left, so nothing late from before can act.
  const run = useRef(0);
  useEffect(() => () => { run.current += 1; }, []);

  // Closing the tab would lose answers that are not in a report yet.
  const unsaved = stage === 'interview' && phase !== 'done' && (answered > 0 || phase === 'listening' || phase === 'sending');
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const decide = (kind, body) => new Promise((resolve) => {
    const since = Date.now();
    if (clock.current) clock.current.waiting = true;
    setProblem({ kind, body, resolve: (what) => {
      if (clock.current) { clock.current.lost += Date.now() - since; clock.current.waiting = false; }
      setProblem(null);
      resolve(what);
    } });
  });

  const historyOf = (asked, given) => asked.flatMap((q, i) => [{ from: 'ai', text: q.question }, { from: 'me', text: given[i].transcript.slice(0, 6000) }]);

  /** The next question of a long interview, or { over } when it ends: 'time', 'done' (they have no more questions) or 'empty'. */
  const thinkByClock = async (person, asked, given) => {
    const at = partAt(parts, minutesSpent());
    const before = asked.at(-1)?.part;
    if (at < 0 && before !== 'yours') return { over: 'time' };
    const part = at < 0 ? 'yours' : parts[at].id;
    const about = { mode: 'interview', name: person.name, role: roleName, round: config.interviewRound, part, history: historyOf(asked, given).slice(-12) };
    if (part === 'yours') {
      if (before !== 'yours') return { part, reaction: '', question: TALK.yours, kind: 'ask' };
      const t = await askNext(about);
      if (!t) return { over: 'empty' };
      if (t.finished) return { over: 'done' };
      prepareLine(person, t.reaction);
      return at < 0 ? { over: 'time', reaction: t.reaction } : { part, reaction: t.reaction, question: TALK.more, kind: 'ask' };
    }
    const t = await askNext({
      ...about, level: config.levelName || config.experienceLevel, context: config.interviewContext, useResume: config.useResume === true,
      fresh: part !== before, asked: asked.map((q) => q.question.slice(0, 300)),
    });
    if (t) {
      [t.reaction, t.question].forEach((line) => prepareLine(person, line));
      return { part, reaction: t.reaction, question: t.question, kind: t.answerKind, fromResume: t.fromResume === true };
    }
    const spare = spareQuestion(config, part, asked.map((q) => q.question));
    return spare ? { part, reaction: '', question: spare[0], kind: spare[1] } : { over: 'empty' };
  };

  /** Judges one part once. Asking again for the same answers gives the same promise, unless it failed. */
  const judgeSection = (section) => {
    const key = `${section.id} ${section.answers.length}`;
    if (!judged.current.has(key)) {
      judged.current.set(key, judge({ takes: section.answers.map((a) => a.take), question: askedInOrder(section.answers.map((a) => a.question)), mode: 'interview' })
        .then((note) => { if (!note) judged.current.delete(key); return note; }));
    }
    return judged.current.get(key);
  };

  const saveParts = async (given) => {
    const sections = [];
    // One after the other, because the AI service takes only so many words a minute.
    for (const s of sectionsOf(parts, given)) {
      const judgement = s.id === 'yours' ? null : await judgeSection(s) ?? await judgeSection(s);
      sections.push({ id: s.id, label: s.label, takes: s.answers.length, question: askedInOrder(s.answers.map((a) => a.question)), judgement });
    }
    return saveSession({ camera: seenBy(given), takes: given.map((a) => a.take), question: askedInOrder(given.map((a) => a.question)), mode: 'interview', topic: roleName, minutes: Math.min(120, Math.max(1, Math.round(minutesSpent()))), parts: sections });
  };

  // The next question. If the AI cannot answer, the written question for this place is used and the interview goes on.
  const think = async (person, index, asked, given) => {
    if (parts) return thinkByClock(person, asked, given);
    if (index >= TOTAL) return { over: 'last' };
    const [written, kind] = writtenQuestions(config)[index];
    if (index === 0 && config.opening) return { reaction: '', question: written, kind };
    const t = await askNext({
      mode: 'interview', name: person.name, role: roleName, history: historyOf(asked, given),
      round: config.interviewRound, level: config.levelName || config.experienceLevel, context: config.interviewContext, useResume: config.useResume === true,
    });
    if (t) [t.reaction, t.question].forEach((line) => prepareLine(person, line));
    return t ? { reaction: t.reaction, question: t.question, kind: t.answerKind, fromResume: t.fromResume === true } : { reaction: '', question: written, kind };
  };

  /** Saves what was answered and opens the report. goodbye: what is said first. */
  const finish = async (...goodbye) => {
    run.current += 1;
    const mine = run.current;
    mic.close();
    setPhase('saving');
    const given = answers.current;
    const said = goodbye.length ? say(...goodbye) : hush();
    for (;;) {
      try {
        const id = parts ? await saveParts(given) : await judgeAndSave({ camera: seenBy(given), takes: given.map((a) => a.take), question: askedInOrder(given.map((a) => a.question)), mode: 'interview', topic: roleName });
        forgetAnswers();
        await refreshUser();
        await said;
        if (mine !== run.current) return;
        setPhase('done');
        router.push(`/report?id=${id}`);
        return;
      } catch (err) {
        if (mine !== run.current) return;
        await decide('unsaved', `${messageFor(err)} Your answers are still on this page.`);
      }
    }
  };

  /** The whole interview: ask, listen, think, ask again. The person only talks. */
  const interview = async (person, kept) => {
    run.current += 1;
    const mine = run.current;
    const over = () => mine !== run.current;
    answers.current = kept?.answers ?? [];
    setAnswered(answers.current.length);
    clock.current = { from: Date.now() - (kept?.spent ?? 0) * 60000, lost: 0, waiting: false };
    setSpent(kept?.spent ?? 0);
    judged.current = new Map();
    const asked = answers.current.map(({ question, part }) => ({ question, part }));
    const first = asked.length;
    let next = think(person, first, asked, answers.current);
    let now;

    for (let i = first; ; i += 1) {
      setQIndex(i); setShown(false); setPhase('thinking');
      now = await next;
      if (over()) return;
      if (now.over) break;
      asked.push(now);
      const topic = now;
      setTurn(now);
      const look = now.fromResume && (async () => {
        setReading(true);
        await new Promise((r) => { setTimeout(r, LOOK_MS); });
        // The eyes come up as the first word is said, so "reading" ends a moment after the question appears.
        setShown(true);
        setTimeout(() => setReading(false), 350);
      });
      if (!look) setShown(true);
      let lines = [i === first ? greeting(person.name) : now.reaction || TALK.next, look, now.question].filter(Boolean);

      const send = async (recording, signal) => {
        const r = await api('/api/ai/transcribe', { method: 'POST', body: audioForm(recording.blob), signal });
        const answer = { question: topic.question, part: topic.part, transcript: r.transcript, take: r.take };
        const given = [...answers.current, answer];
        // Thinking up the next question belongs to the same moment, so there is only one wait.
        return { answer, following: await think(person, i + 1, asked, given) };
      };

      let heard = null;
      for (let misses = 0; !heard;) {
        setPhase('asking');
        camera.take();
        await say(...lines);
        if (over()) return;
        const r = await hearOut({ ear: mic.ear, send, onState: setPhase });
        if (over()) return;
        lines = [now.question];
        if (r?.value) heard = r.value;
        else if (r?.error && UNUSABLE.includes(r.error.code)) {
          misses += 1;
          if (misses < 3) { lines = [TALK.again]; continue; }
          mic.close();
          await decide('unheard');
          misses = 0;
        } else if (r?.error) {
          let failed = r;
          while (failed && await decide('unsent', `${messageFor(failed.error)} Your answer is still on this page, so you don’t need to say it again.`) === 'send') {
            if (over()) return;
            setPhase('sending');
            try { heard = await send(failed.recording); failed = null; } catch (error) { failed = { ...failed, error }; }
          }
        } else if (r?.silent) { mic.close(); await decide('away'); } else if (!r) await decide('gone');
        if (over()) return;
        // The microphone is closed while the interview waits for the person.
        if (!heard) while (!(await mic.open())) { await decide('gone'); if (over()) return; }
      }
      const seen = camera.take();
      answers.current = [...answers.current, seen ? { ...heard.answer, look: seen } : heard.answer];
      setAnswered(answers.current.length);
      next = heard.following;
      if (parts) {
        keepAnswers({ config, person: person.id, answers: answers.current, spent: minutesSpent() });
        // A part that is over is judged now, so the report does not have to wait for it.
        const own = sectionsOf(parts, answers.current).at(-1);
        const following = next.over ? null : sectionsOf(parts, [next])[0].id;
        if (own.id !== 'yours' && own.id !== following) judgeSection(own);
      }
    }
    finish(...{ time: [now.reaction, TALK.over], done: [CALL_END] }[now.over]?.filter(Boolean) ?? [TALK.end]);
  };

  const start = async (person) => {
    setAsking(true);
    const ok = await mic.open();
    setAsking(false);
    if (!ok) return;
    setStage('interview');
    setSince(Date.now());
    interview(person, stopped);
  };
  const begin = async (person) => {
    setInterviewer(person);
    // The voice belongs to the person who was picked, so the interview starts once the page knows them.
    setStage(await microphoneAllowed() ? 'ready' : 'ask');
  };
  const startRef = useRef(null);
  useEffect(() => { startRef.current = start; });
  useEffect(() => { if (stage === 'ready') startRef.current(interviewer); }, [stage, interviewer]);

  const leave = () => {
    setLeaving(false);
    if (answers.current.length) { finish(); return; }
    run.current += 1;
    mic.close();
    hush();
    router.push('/solo-select');
  };

  const saving = phase === 'saving' || phase === 'done';
  const listening = phase === 'listening';
  const started = heardWords;
  const waitForLook = Boolean(turn) && !shown;
  const question = phase === 'thinking' ? null : turn?.question;

  // Whose turn it is, and what to do. Nothing has to be pressed.
  const [title, hint] = saving ? ['That was the interview', 'Your report opens by itself']
    : phase === 'sending' ? [`${interviewer.name} is thinking`, 'Not finished? Just go on']
      : started ? ['Listening', mic.answer.quiet > 0.4 ? 'Take your time, or stay quiet to finish' : 'Stop talking when you are done']
        : listening ? ['Your turn', mic.answer?.seconds >= 9 ? 'Take your time' : 'Just talk']
          : !question ? [`${interviewer.name} is thinking`, 'Your question is on its way']
            : reading ? [`${interviewer.name} is reading your resume`, 'Your question is next']
              : waitForLook ? [`${interviewer.name} is talking`, 'Your question is next'] : [`${interviewer.name} is asking`, 'You are next'];

  const header = (
    <header className={styles.top}>
      <strong>{roleName}</strong>
      {stage === 'interview' && <span className={styles.count}>{saving ? 'Finished' : parts ? timeLeft(parts, spent) : `Question ${qIndex + 1} of ${TOTAL}`}</span>}
      <div className={styles.right}>
        {stage === 'interview' && !problem && (
          <button type="button" className="bv-icon-btn" onClick={camera.on ? camera.close : camera.open} aria-pressed={camera.on} aria-label="Camera feedback" title="Camera feedback. Your picture never leaves this device.">
            {camera.on ? <Video size={19} strokeWidth={1.75} aria-hidden="true" /> : <VideoOff size={19} strokeWidth={1.75} aria-hidden="true" />}
          </button>
        )}
        <button type="button" className="bv-btn bv-btn--ghost" onClick={() => (started || phase === 'sending' ? setLeaving(true) : leave())} disabled={saving && !problem}>
          <X size={18} aria-hidden="true" /><span className={styles.wide}>{answered ? 'End interview' : 'Leave'}</span>
          <span className={`${styles.narrow} sr-only`}>{answered ? 'End interview' : 'Leave'}</span>
        </button>
      </div>
    </header>
  );

  const again = { label: 'Try again', onClick: stage === 'interview' ? () => problem?.resolve() : () => start(interviewer), disabled: asking };
  const out = { label: answered ? 'End interview' : 'Leave', onClick: leave };
  let screen = null;
  if (stage === 'stopped') {
    screen = <SessionNotice kind="stopped" body={`You have ${stopped.answers.length} ${stopped.answers.length === 1 ? 'answer' : 'answers'}, and ${timeLeft(parts, stopped.spent).replace(' left', '').replace('Last', 'the last')} left.`}
      primary={{ label: 'Go on', onClick: () => begin(INTERVIEWERS.find((p) => p.id === stopped.person) ?? interviewer), disabled: asking }}
      secondary={{ label: 'Start again', onClick: () => { forgetAnswers(); setStopped(null); setStage('choose'); } }} />;
  } else if (stage === 'choose') screen = <InterviewerChoice questionCount={TOTAL} minutes={parts && config.minutes} camera={camera} onStart={begin} />;
  else if (mic.errorCode && (stage !== 'interview' || problem?.kind === 'gone')) screen = <SessionNotice kind={mic.errorCode} primary={again} secondary={out} />;
  else if (stage === 'ask') {
    screen = <SessionNotice kind="ask" primary={{ label: 'Turn on microphone', onClick: () => start(interviewer), disabled: asking }} secondary={{ label: 'Not now', onClick: () => setStage(stopped ? 'stopped' : 'choose') }} />;
  } else if (problem) {
    screen = {
      unsent: <SessionNotice kind="unsent" body={problem.body} primary={{ label: 'Send again', onClick: () => problem.resolve('send') }} secondary={{ label: 'Answer again', onClick: () => problem.resolve('again') }} />,
      unsaved: <SessionNotice kind="unsaved" body={problem.body} primary={{ label: 'Try again', onClick: () => problem.resolve() }} secondary={{ label: 'Leave without a report', onClick: () => { run.current += 1; forgetAnswers(); router.push('/solo-select'); } }} />,
      away: <SessionNotice kind="away" primary={{ label: 'I’m here', onClick: () => problem.resolve() }} secondary={out} />,
      unheard: <SessionNotice kind="unheard" primary={again} secondary={out} />,
      gone: <SessionNotice kind="missing" primary={again} secondary={out} />,
    }[problem.kind];
  }
  if (screen) return <div className={styles.root}>{header}<main className={styles.plain}>{screen}</main></div>;

  return (
    <div className={styles.root}>
      {header}
      <main className={styles.main}>
        <InterviewerStage
          person={interviewer} face={face} level={mic.level} wide className={styles.face}
          paper={Boolean(turn?.fromResume) && phase === 'asking' && (reading || speaking)}
          mode={listening ? 'listening' : reading ? 'reading' : saving && !speaking ? 'thinking' : speaking ? 'speaking' : 'thinking'}
        />
        {camera.on && <SelfView className={styles.cam} stream={camera.stream} />}
        {(camera.state === 'blocked' || camera.state === 'missing') && <p className={styles.camOff} role="status">Your camera isn’t available.</p>}
        <div className={styles.words}>
          {saving ? <h1 key="end"><Words text="Thank you." delay={80} /></h1> : (
            <>
              {question && turn.reaction && <p key={`r${qIndex}`} className={`${styles.reaction} bv-rise`}>{turn.reaction}</p>}
              {question && !waitForLook ? <h1 key={question} data-long={question.length > 60}><Words text={question} delay={turn.reaction ? 420 : 80} /></h1> : <p className={styles.waiting}>One moment.</p>}
              <p key={`h${qIndex}`} className={`${styles.hint} bv-fadein`} style={{ '--d': question ? '900ms' : '0ms' }}>{question && !waitForLook && HINTS[turn.kind]}</p>
            </>
          )}
        </div>
      </main>

      <footer className={styles.panel}>
        {parts && <PartsBar parts={parts} spent={spent} now={saving ? parts.length : Math.max(0, parts.findIndex((p) => p.id === turn?.part))} />}
        <TalkBar listening={listening} level={mic.level} title={title} hint={hint} since={since} clock={!parts}>
          {listening && !started && <button type="button" className="bv-btn bv-btn--ghost" onClick={mic.repeat}><Volume2 size={18} aria-hidden="true" />Hear it again</button>}
          {started && <button type="button" className="bv-btn bv-btn--ghost" onClick={mic.finish}><Check size={18} aria-hidden="true" />I’m finished</button>}
        </TalkBar>
      </footer>
      {leaving && <LeaveDialog answered={answered > 0} onStay={() => setLeaving(false)} onLeave={leave} />}
    </div>
  );
}
