"use client";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, PhoneCall, PhoneOff, Video, VideoOff } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder, audioForm } from '@/lib/useRecorder';
import { AnswerBar } from '@/components/practice/AnswerBar';
import { Blank } from '@/components/practice/Blank';
import { InterviewerStage } from '@/components/practice/InterviewerStage';
import { Words } from '@/components/motion/Words';
import { SelfView } from '@/components/practice/SelfView';
import { INTERVIEWERS, saveInterviewer, savedInterviewer } from '@/lib/interviewers';
import { CALL_END, CALL_THEMES as THEMES, callGreeting } from '@/lib/script';
import { useInterviewerVoice } from '@/lib/useInterviewerVoice';
import { askNext } from '@/lib/nextTurn';
import { askedInOrder, judgeAndSave } from '@/lib/saveSession';
import styles from './Conversation.module.css';

// A live call can go on longer than the written one.
const LIVE_TURNS = 8;
const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');

// The choices before a call, worded to be read inside the sentence.
const COACHES = [[null, INTERVIEWERS.map((p) => ({ id: p.id, name: p.name }))]];
const SUBJECTS = [[null, [
  { id: 'everyday', name: 'everyday life', desc: 'Your day, your plans, places you like' },
  { id: 'work', name: 'work and study', desc: 'What you do and what is hard about it' },
  { id: 'opinions', name: 'opinions', desc: 'Pick a side and say why' },
]]];
const WAYS = [[null, [{ id: 'video', name: 'video', desc: 'You see each other if you turn your camera on' }, { id: 'voice', name: 'voice', desc: 'Like a phone call' }]]];
const pickFrom = (groups, id) => groups[0][1].find((o) => o.id === id);

export default function AiConversationPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [coach, setCoach] = useState(() => savedInterviewer());
  const [view, setView] = useState('video');
  const [camOn, setCamOn] = useState(false);
  const { say: speak, stop: hush, speaking, face } = useInterviewerVoice(coach);
  const [theme, setTheme] = useState('everyday');
  const [started, setStarted] = useState(false);
  const [turn, setTurn] = useState(0);
  const [log, setLog] = useState([]);
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState(null);
  // Whether the AI is thinking of replies, or the written prompts are used.
  const [live, setLive] = useState(false);
  const processRef = useRef(null);
  const [open, setOpen] = useState(null);
  // Rises whenever a call starts or ends, so a slow answer from an old call is dropped.
  const callId = useRef(0);
  const nextLine = useRef(null);
  const recorder = useRecorder({ onAutoStop: (rec) => processRef.current?.(rec) });
  const prompts = THEMES[theme].prompts;
  const myTurns = log.filter((m) => m.from === 'me');
  const turns = live ? LIVE_TURNS : prompts.length;
  const [finished, setFinished] = useState(false);

  const say = useCallback((...lines) => {
    setLog((l) => [...l, { from: 'ai', text: lines.join(' ') }]);
    speak(...lines);
  }, [speak]);

  const askCoach = (history) => askNext({ mode: 'call', name: coach.name, theme: THEMES[theme].label, history: history.map(({ from, text }) => ({ from, text })) });

  const start = async () => {
    setStarted(true); setFinished(false); setTurn(0); setLog([]); setError(null); setPhase('thinking'); callId.current += 1;
    const mine = callId.current;
    const first = await askCoach([]);
    if (mine !== callId.current) return;
    setLive(Boolean(first));
    setPhase('idle');
    say(callGreeting(coach.name), first?.question ?? prompts[0]);
  };
  const end = () => {
    callId.current += 1;
    clearTimeout(nextLine.current);
    hush();
    setStarted(false); setFinished(false); setCamOn(false); setLog([]); setPhase('idle');
  };
  useEffect(() => () => { callId.current += 1; clearTimeout(nextLine.current); }, []);

  const process = async (rec) => {
    if (!rec) { setPhase('idle'); return; }
    setPhase('processing');
    setError(null);
    const mine = callId.current;
    try {
      const r = await api('/api/ai/transcribe', { method: 'POST', body: audioForm(rec.blob) });
      if (mine !== callId.current) return;
      const reply = { from: 'me', text: r.transcript, durationSec: rec.durationSec, wpm: r.metrics?.wpm, take: r.take };
      setLog((l) => [...l, reply]);
      const next = turn + 1;
      setTurn(next);
      if (next >= turns) { setFinished(true); setPhase('idle'); say(CALL_END); return; }
      const answer = live ? await askCoach([...log, reply]) : null;
      if (mine !== callId.current) return;
      setPhase('idle');
      if (answer) { say(...[answer.reaction, answer.question].filter(Boolean)); return; }
      // Mid-call the AI may stop answering. The written prompts carry on, as far as there are any left.
      if (!prompts[next]) { setFinished(true); say(CALL_END); return; }
      nextLine.current = setTimeout(() => say(prompts[next]), live ? 0 : 400);
    } catch (err) {
      if (mine !== callId.current) return;
      setError(messageFor(err));
      setPhase('idle');
    }
  };
  useEffect(() => { processRef.current = process; });

  const toggleMic = async () => {
    setError(null);
    if (phase === 'recording') return process(await recorder.stop());
    hush();
    if (await recorder.start()) setPhase('recording');
  };

  const save = async () => {
    hush();
    setPhase('saving');
    try {
      // What the coach had just said before each reply.
      const question = askedInOrder(log.flatMap((m, i) => (m.from === 'me' ? [log[i - 1]?.text ?? ''] : [])));
      const id = await judgeAndSave({ takes: myTurns.map((m) => m.take), question, mode: 'daily', topic: 'Call with AI' });
      await refreshUser();
      router.push(`/report?id=${id}`);
    } catch (err) {
      setError(`${messageFor(err)} Your conversation is still here.`);
      setPhase('idle');
    }
  };

  const recording = phase === 'recording';
  const busy = phase === 'processing' || phase === 'saving' || phase === 'thinking';
  const callState = recording ? 'listening' : busy ? 'thinking' : speaking ? 'speaking' : 'idle';
  const [title, hint] = phase === 'saving' ? ['Saving your call', 'This takes a few seconds']
    : recording ? ['Listening', 'Press when you are done']
      : busy ? [`${coach.name} is thinking`, 'One moment']
        : speaking ? [`${coach.name} is speaking`, 'Press when you are ready'] : ['Your turn', 'Press and reply out loud'];
  const line = log.findLast((m) => m.from === 'ai')?.text;
  const mine = log.findLast((m) => m.from === 'me')?.text;
  const openers = useMemo(() => Object.fromEntries(['coach', 'theme', 'view'].map((g) => [g, (on) => setOpen((now) => (on ? g : now === g ? null : now))])), []);
  const gap = (name, groups, id, set) => ({ groups, value: pickFrom(groups, id), open: open === name, onOpen: openers[name], onPick: (o) => { set(o.id); setOpen(null); } });

  return (
    <div className={styles.call} data-started={started}>
      <section className={styles.room} aria-label="Conversation">
        {view === 'video' ? (
          <InterviewerStage person={coach} face={face} role="AI coach" mode={callState} level={recorder.level} wide className={styles.stage} />
        ) : (
          <div className={styles.voice}>
            <p>{coach.name}, AI coach</p>
            <div className={styles.bars} data-state={callState} style={{ '--level': recording ? Math.min(1, recorder.level * 1.4) : 0 }} aria-hidden="true">
              {Array.from({ length: 28 }, (_, i) => <i key={i} style={{ '--n': i, '--h': 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) }} />)}
            </div>
          </div>
        )}
        {camOn && <SelfView className={styles.cam} offClassName={styles.camOff} />}

        <div className={styles.words}>
          {!started ? (
            <>
              <Link href="/daily-practice" className="bv-btn bv-btn--ghost bv-back"><ArrowLeft size={16} aria-hidden="true" /> Daily practice</Link>
              <h1 className="sr-only">Call with AI</h1>
              <div className={styles.sentence}>
                Call <Blank label="AI coach" {...gap('coach', COACHES, coach.id, (id) => { setCoach(INTERVIEWERS.find((p) => p.id === id)); saveInterviewer(id); })} />{' '}
                to talk about <Blank label="Subject" {...gap('theme', SUBJECTS, theme, setTheme)} />{' '}
                by <Blank label="Kind of call" {...gap('view', WAYS, view, setView)} />
              </div>
              <div className={styles.go}>
                <button type="button" className="bv-btn bv-btn--primary" onClick={start}><PhoneCall size={20} aria-hidden="true" /> Start call</button>
              </div>
            </>
          ) : (
            <>
              <h1 className="sr-only">Call with {coach.name}</h1>
              {mine && <p key={mine} className={`${styles.mine} bv-rise`}><span>You said</span><q>{mine}</q></p>}
              <div aria-live="polite">{line ? <p key={line} className={styles.line} data-long={line.length > 90}><Words text={line} /></p> : <p className={styles.line}>Calling {coach.name}.</p>}</div>
              {!live && line && !finished && <p className={styles.script}>{coach.name} is following a short script today. Your answers are scored the same way.</p>}
            </>
          )}
        </div>
      </section>

      {started && (finished ? (
        <div className={styles.done}>
          <p>{error ? <span role="alert">{error}</span> : <><b>That was the whole call.</b> {myTurns.length} answers, ready for your report.</>}</p>
          <button type="button" className="bv-btn bv-btn--primary" onClick={save} disabled={busy || !myTurns.length}>{phase === 'saving' ? 'Saving…' : <>Get my report <ArrowRight size={20} aria-hidden="true" /></>}</button>
        </div>
      ) : (
        <AnswerBar
          recorder={recorder} recording={recording} disabled={busy} onPress={toggleMic} startLabel="Reply" stopLabel="Stop and send your reply" title={title} hint={hint}
          problem={(error || recorder.error) && <p className={styles.error} role="alert">{error || recorder.error}</p>}
        >
          <div className={styles.tools}>
            {view === 'video' && (
              <button type="button" className="bv-icon-btn" onClick={() => setCamOn((c) => !c)} aria-pressed={camOn} aria-label="Show my camera" title="Show my camera. Only you see it.">
                {camOn ? <Video size={20} aria-hidden="true" /> : <VideoOff size={20} aria-hidden="true" />}
              </button>
            )}
            <button type="button" className="bv-btn bv-btn--secondary" onClick={myTurns.length ? save : end} disabled={busy || recording}><PhoneOff size={18} aria-hidden="true" /> {myTurns.length ? 'End and save' : 'End'}</button>
          </div>
        </AnswerBar>
      ))}
    </div>
  );
}
