"use client";
import { useRouter } from 'next/navigation';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ArrowRight, RotateCcw, Video, VideoOff, Volume2, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder, audioForm } from '@/lib/useRecorder';
import { AnswerBar } from '@/components/practice/AnswerBar';
import { InterviewerChoice } from '@/components/practice/InterviewerChoice';
import { Words } from '@/components/motion/Words';
import { InterviewerStage } from '@/components/practice/InterviewerStage';
import { SelfView } from '@/components/practice/SelfView';
import { SessionNotice } from '@/components/practice/SessionNotice';
import { markFillers, PACE_WORDS } from '@/lib/coaching';
import { savedInterviewer } from '@/lib/interviewers';
import { askNext, writtenQuestions } from '@/lib/nextTurn';
import { askedInOrder, judgeAndSave } from '@/lib/saveSession';
import { greeting } from '@/lib/script';
import { useInterviewerVoice } from '@/lib/useInterviewerVoice';
import styles from './SoloSession.module.css';

// How to shape each kind of answer, shown under the question.
const HINTS = {
  story: 'Say what was happening, what you did, and how it ended.',
  explain: 'Give the short answer first, then one example.',
  design: 'Start with the goal, then the main parts, then one trade-off.',
};

const TOTAL = 3;
const DEFAULT_CONFIG = { role: 'Software Engineer', roleId: 'se', interviewRound: 'technical' };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
// The recording itself is the problem, so sending it again cannot help.
const UNUSABLE = ['no_speech', 'too_short', 'too_large', 'no_file'];

async function microphoneAllowed() {
  try { return (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { return false; }
}

/** Asks before throwing away an answer that is still being recorded. */
function LeaveDialog({ onStay, onLeave }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal?.(); }, []);
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby="leave-h" onCancel={onStay}>
      <h2 id="leave-h">Leave while you’re recording?</h2>
      <p>This answer hasn’t been sent, so it will be lost.</p>
      <div>
        <button type="button" className="bv-btn bv-btn--primary" onClick={onStay}>Keep recording</button>
        <button type="button" className="bv-btn bv-btn--ghost" onClick={onLeave}>Leave without this answer</button>
      </div>
    </dialog>
  );
}

function Result({ answer }) {
  const m = answer.metrics;
  const short = answer.fluency?.score == null && answer.fluency?.reason;
  return (
    <section className={`${styles.result} bv-rise`} aria-label="Your answer in numbers">
      <dl>
        <div><dt>Words a minute</dt><dd>{m?.wpm || 'Not measured'}{m?.wpm > 0 && PACE_WORDS[m.pace] && <small>{PACE_WORDS[m.pace]}</small>}</dd></div>
        <div><dt>Filler words</dt><dd>{m?.fillers?.counted ? `${m.fillers.counted} or more` : 'None heard'}</dd></div>
        <div><dt>Long pauses</dt><dd>{m?.longPauses || 'None'}</dd></div>
      </dl>
      {short && <p>{short}</p>}
    </section>
  );
}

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
  // What the interviewer has asked so far: { reaction, question, kind }. Filled one at a time.
  const [asked, setAsked] = useState([]);
  // choose -> ask (only when the browser has not allowed the microphone yet) -> interview
  const [stage, setStage] = useState('choose');
  // idle -> recording -> processing -> reviewed, or unsent when the answer could not be uploaded
  const [phase, setPhase] = useState('idle');
  const [answers, setAnswers] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [interviewer, setInterviewer] = useState(() => savedInterviewer());
  // A take that is recorded but not sent: the upload failed, or "Start again" was pressed.
  const [heldTake, setHeldTake] = useState(null);
  const processRef = useRef(null);
  const recorder = useRecorder({ onAutoStop: (rec) => processRef.current?.(rec) });
  const turn = asked[qIndex];
  const question = turn?.question;

  // Questions from the resume: the interviewer looks down at it first, and only then asks.
  const [reading, setReading] = useState(false);
  const [shownFor, setShownFor] = useState(-1);
  const waitForLook = Boolean(turn?.fromResume) && shownFor !== qIndex;

  const { say, stop: hush, speaking, face } = useInterviewerVoice(interviewer);

  // Works out the next question. It is asked for as soon as an answer arrives, so it is usually ready before it is needed.
  // If the AI cannot answer, the written question for this place is used and the interview goes on.
  const prepared = useRef({ key: null, promise: null });
  const prepare = useCallback((index, before, given) => {
    const history = before.slice(0, index).flatMap((t, i) => [
      { from: 'ai', text: t.question },
      { from: 'me', text: given.find((a) => a.index === i)?.transcript || '(no answer)' },
    ]);
    const key = `${interviewer.id}|${index}|${history.at(-1)?.text ?? ''}`;
    if (prepared.current.key !== key) {
      const [written, kind] = writtenQuestions(config)[index];
      const promise = index === 0 && config.opening ? Promise.resolve({ reaction: '', question: written, kind }) : askNext({
        mode: 'interview', name: interviewer.name, role: roleName, history,
        round: config.interviewRound, level: config.levelName || config.experienceLevel, context: config.interviewContext, useResume: config.useResume === true,
      }).then((t) => (t ? { reaction: t.reaction, question: t.question, kind: t.answerKind, fromResume: t.fromResume === true } : { reaction: '', question: written, kind }));
      prepared.current = { key, promise };
    }
    return prepared.current.promise;
  }, [config, interviewer, roleName]);

  useEffect(() => {
    if (stage !== 'interview' || question) return undefined;
    let gone = false;
    prepare(qIndex, asked, answers).then((t) => { if (!gone) setAsked((list) => [...list.slice(0, qIndex), t]); });
    return () => { gone = true; };
  }, [stage, question, qIndex, asked, answers, prepare]);

  // The question is always on the screen too, so nothing is lost with the sound off.
  useEffect(() => {
    if (stage !== 'interview' || !turn) return undefined;
    // The eyes come up as the first word is said, so "reading" ends a moment after the question appears.
    let up;
    const show = () => { setShownFor(qIndex); up = setTimeout(() => setReading(false), 350); };
    const look = turn.fromResume && (async () => { setReading(true); await new Promise((r) => { setTimeout(r, LOOK_MS); }); show(); });
    say(...[qIndex === 0 && greeting(interviewer.name), turn.reaction, look, turn.question].filter(Boolean));
    // A device without a voice must still get the question.
    const late = look && setTimeout(show, 12000);
    return () => { clearTimeout(late); clearTimeout(up); setReading(false); hush(); };
  }, [stage, turn, qIndex, interviewer, say, hush]);

  // Closing the tab would lose answers that are not in a report yet.
  const unsaved = !saving && (answers.length > 0 || phase === 'recording' || phase === 'unsent');
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const begin = async (person) => {
    setInterviewer(person);
    setStage(await microphoneAllowed() ? 'interview' : 'ask');
  };

  const askForMicrophone = async () => {
    setAsking(true);
    const ok = await recorder.prepare();
    setAsking(false);
    if (ok) setStage('interview');
  };

  const processRecording = useCallback(async (rec) => {
    if (!rec) { setPhase('idle'); return; }
    setPhase('processing');
    setError(null);
    setHeldTake(null);
    try {
      const result = await api('/api/ai/transcribe', { method: 'POST', body: audioForm(rec.blob) });
      const answer = { index: qIndex, question, transcript: result.transcript, durationSec: rec.durationSec, metrics: result.metrics, fluency: result.fluency, take: result.take };
      // Re-recording a question replaces the earlier answer to it.
      const all = [...answers.filter((a) => a.index !== qIndex), answer].sort((a, b) => a.index - b.index);
      setAnswers(all);
      setPhase('reviewed');
      if (qIndex < TOTAL - 1) prepare(qIndex + 1, asked, all);
    } catch (err) {
      setError(messageFor(err));
      if (UNUSABLE.includes(err?.code)) { setPhase('idle'); return; }
      setHeldTake(rec);
      setPhase('unsent');
    }
  }, [question, qIndex, answers, asked, prepare]);

  useEffect(() => { processRef.current = processRecording; }, [processRecording]);

  const startAnswer = async () => {
    setError(null);
    setHeldTake(null);
    hush();
    if (await recorder.start()) setPhase('recording');
  };

  const finishAnswer = async () => processRecording(await recorder.stop());

  const startAgain = async () => {
    setHeldTake(await recorder.stop());
    setPhase('idle');
  };

  const nextQuestion = () => { setPhase('idle'); setError(null); setQIndex((i) => Math.min(i + 1, TOTAL - 1)); };

  const leave = async () => {
    setLeaving(false);
    if (phase === 'recording') { await recorder.stop(); setPhase('idle'); }
    hush();
    if (!answers.length) { router.push('/solo-select'); return; }
    setSaving(true);
    setError(null);
    const takes = answers.map((a) => a.take);
    const question = askedInOrder(answers.map((a) => a.question));
    try {
      const id = await judgeAndSave({ takes, question, mode: 'interview', topic: roleName });
      await refreshUser();
      router.push(`/report?id=${id}`);
    } catch (err) {
      setError(`${messageFor(err)} Your answers are still on this page, so you can try again.`);
      setSaving(false);
    }
  };

  const recording = phase === 'recording';
  const processing = phase === 'processing';
  const current = answers.find((a) => a.index === qIndex);
  const reviewed = Boolean(current) && !recording && !processing;
  const isLast = qIndex === TOTAL - 1;
  const limit = recorder.maxSeconds;
  const micProblem = !recording && recorder.errorCode;

  // What is happening, and what to do about it.
  const [title, hint] = saving ? ['Preparing your report', 'This takes a few seconds']
    : processing ? ['Writing down what you said', 'This takes a few seconds']
      : recording ? ['Listening', recorder.seconds >= limit / 2 ? 'You can finish when you are ready' : 'Press when you are done']
        : !question ? [`${interviewer.name} is thinking`, 'Your question is on its way']
          : reading ? [`${interviewer.name} is reading your resume`, 'Your question is next']
          : waitForLook ? [`${interviewer.name} is talking`, 'Your question is next']
          : speaking ? [`${interviewer.name} is asking`, 'Press when you are ready'] : ['Your turn', 'Press and answer out loud'];
  // Spoken by screen readers at useful moments, not every second.
  const spokenTime = !recording ? '' : recorder.seconds >= limit - 15 ? '15 seconds left' : recorder.seconds >= limit / 2 ? 'One minute. You can finish when you are ready.' : '';

  const header = (
    <header className={styles.top}>
      <strong>{roleName}</strong>
      {stage === 'interview' && (
        <span className={styles.count}>Question {qIndex + 1} of {TOTAL}</span>
      )}
      <div className={styles.right}>
        {stage === 'interview' && (
          <button type="button" className="bv-icon-btn" onClick={() => setCamOn((c) => !c)} aria-pressed={camOn} aria-label="Show my camera" title="Show my camera. Only you see it.">
            {camOn ? <Video size={19} strokeWidth={1.75} aria-hidden="true" /> : <VideoOff size={19} strokeWidth={1.75} aria-hidden="true" />}
          </button>
        )}
        <button type="button" className="bv-btn bv-btn--ghost" onClick={() => (recording ? setLeaving(true) : leave())} disabled={saving || processing}>
          <X size={18} aria-hidden="true" /><span className={styles.wide}>{answers.length ? 'Finish early' : 'Leave'}</span>
          <span className={`${styles.narrow} sr-only`}>{answers.length ? 'Finish early' : 'Leave'}</span>
        </button>
      </div>
    </header>
  );

  const retry = { label: 'Try again', onClick: stage === 'ask' ? askForMicrophone : startAnswer, disabled: asking };
  let screen = null;
  if (stage === 'choose') screen = <InterviewerChoice questionCount={TOTAL} onStart={begin} />;
  else if (micProblem) screen = <SessionNotice kind={micProblem} primary={retry} secondary={{ label: 'Leave', onClick: leave }} />;
  else if (stage === 'ask') {
    screen = <SessionNotice kind="ask" primary={{ label: 'Turn on microphone', onClick: askForMicrophone, disabled: asking }} secondary={{ label: 'Not now', onClick: () => setStage('choose') }} />;
  } else if (phase === 'unsent' && heldTake) {
    screen = (
      <SessionNotice
        kind="unsent"
        body={`${error} Your ${clock(heldTake.durationSec)} answer is still on this page, so you don’t need to say it again.`}
        primary={{ label: 'Send again', onClick: () => processRecording(heldTake) }}
        secondary={{ label: 'Record a new answer', onClick: () => { setHeldTake(null); setError(null); setPhase(current ? 'reviewed' : 'idle'); } }}
      />
    );
  }
  if (screen) return <div className={styles.root}>{header}<main className={styles.plain}>{screen}</main></div>;

  return (
    <div className={styles.root}>
      {header}
      <main className={styles.main} data-reviewed={reviewed}>
        <InterviewerStage
          person={interviewer} face={face} level={recorder.level} wide className={styles.face}
          paper={Boolean(turn?.fromResume) && !recording && (reading || speaking)}
          mode={recording ? 'listening' : reading ? 'reading' : processing || saving || !question ? 'thinking' : speaking ? 'speaking' : 'idle'}
        />
        {camOn && <SelfView className={styles.cam} offClassName={styles.camOff} />}
        <div className={styles.words}>
          {turn?.reaction && !reviewed && <p key={`r${qIndex}`} className={`${styles.reaction} bv-rise`}>{turn.reaction}</p>}
          {question && !waitForLook ? <h1 key={question} data-long={question.length > 72}><Words text={question} delay={turn.reaction ? 420 : 80} /></h1> : <p className={styles.waiting}>One moment.</p>}
          {reviewed ? (
            <div className={`${styles.said} bv-rise`} tabIndex={0} role="region" aria-label="What you said">
              <h2>What you said</h2>
              <p>{markFillers(current.transcript).map((s, i) => (s.kind === 'filler' ? <mark key={i} className="bv-sweep" style={{ '--d': `${Math.min(1600, 260 + i * 70)}ms` }}>{s.text}</mark> : s.text))}</p>
            </div>
          ) : (
            <>
              <p key={`h${qIndex}`} className={`${styles.hint} bv-fadein`} style={{ '--d': question ? '900ms' : '0ms' }}>{!waitForLook && HINTS[turn?.kind]}</p>
              {question && !waitForLook && !recording && !processing && (
                <button type="button" className={styles.repeat} onClick={() => say(question)}><Volume2 size={18} aria-hidden="true" />Hear it again</button>
              )}
            </>
          )}
        </div>
      </main>

      <footer className={styles.panel}>
        {heldTake && phase === 'idle' && (
          <p className={styles.toast} role="status">Recording removed<button type="button" onClick={() => processRecording(heldTake)}>Send it instead</button></p>
        )}
        <span className="sr-only" role="status">{spokenTime}</span>
        {reviewed ? (
          <div className={styles.done}>
            {error ? <p className={styles.error} role="alert">{error}</p> : <Result answer={current} />}
            <button type="button" className="bv-btn bv-btn--ghost" onClick={startAnswer} disabled={saving}><RotateCcw size={18} aria-hidden="true" />Say it again</button>
            {isLast
              ? <button type="button" className="bv-btn bv-btn--primary" onClick={leave} disabled={saving}>{saving ? 'Preparing your report' : <>See my report <ArrowRight size={20} aria-hidden="true" /></>}</button>
              : <button type="button" className="bv-btn bv-btn--primary" onClick={nextQuestion} disabled={saving}>Next question <ArrowRight size={20} aria-hidden="true" /></button>}
          </div>
        ) : (
          <AnswerBar
            recorder={recorder} recording={recording} disabled={!question || waitForLook || processing || saving || recorder.status === 'requesting'}
            onPress={recording ? finishAnswer : startAnswer} startLabel="Start answer" stopLabel="Finish answer" title={title} hint={hint}
            problem={error && <p className={styles.error} role="alert">{error}</p>}
          >
            {recording && <button type="button" className={`bv-btn bv-btn--ghost ${styles.again}`} onClick={startAgain}><RotateCcw size={18} aria-hidden="true" /> Start again</button>}
          </AnswerBar>
        )}
      </footer>
      {leaving && <LeaveDialog onStay={() => setLeaving(false)} onLeave={leave} />}
    </div>
  );
}
