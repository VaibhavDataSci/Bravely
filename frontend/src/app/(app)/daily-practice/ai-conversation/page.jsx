"use client";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, PhoneCall, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { audioForm } from '@/lib/useRecorder';
import { useListener } from '@/lib/useListener';
import { hearOut } from '@/lib/turns';
import { TalkBar } from '@/components/practice/TalkBar';
import { Blank } from '@/components/practice/Blank';
import { InterviewerStage } from '@/components/practice/InterviewerStage';
import { Words } from '@/components/motion/Words';
import { SelfView } from '@/components/practice/SelfView';
import { INTERVIEWERS, saveInterviewer, savedInterviewer } from '@/lib/interviewers';
import { CALL_END, CALL_THEMES as THEMES, TALK, callGreeting } from '@/lib/script';
import { useInterviewerVoice } from '@/lib/useInterviewerVoice';
import { askNext } from '@/lib/nextTurn';
import { askedInOrder, judgeAndSave } from '@/lib/saveSession';
import styles from './Conversation.module.css';

// A live call can go on longer than the written one.
const LIVE_TURNS = 8;
// The recording itself is the problem, so it is asked for again.
const UNUSABLE = ['no_speech', 'too_short', 'too_large', 'no_file'];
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
  // What was said, in order. The ref is what the call works with; the state is what the screen shows.
  const talk = useRef([]);
  const [log, setLog] = useState([]);
  // idle (before the call) -> thinking -> talking -> listening -> sending -> talking again, and at the end saving
  const [phase, setPhase] = useState('idle');
  // Something only the person can decide: { text, label, resolve }. The call waits for it.
  const [problem, setProblem] = useState(null);
  // Whether the AI is thinking of replies, or the written prompts are used.
  const [live, setLive] = useState(false);
  const [open, setOpen] = useState(null);
  // Rises whenever a call starts or ends, so nothing late from an old call can act.
  const run = useRef(0);
  const mic = useListener();
  const prompts = THEMES[theme].prompts;
  const myTurns = log.filter((m) => m.from === 'me');

  const add = (entry) => { talk.current = [...talk.current, entry]; setLog(talk.current); };
  const decide = (text, label) => new Promise((resolve) => { setProblem({ text, label, resolve: () => { setProblem(null); resolve(); } }); });
  const askCoach = (history) => askNext({ mode: 'call', name: coach.name, theme: THEMES[theme].label, history: history.map(({ from, text }) => ({ from, text })) });

  /** Saves the call and opens its report. */
  const save = async (goodbye) => {
    run.current += 1;
    const mine = run.current;
    mic.close();
    setPhase('saving');
    const said = goodbye ? speak(CALL_END) : hush();
    const all = talk.current;
    for (;;) {
      try {
        // What the coach had just said before each reply.
        const question = askedInOrder(all.flatMap((m, i) => (m.from === 'me' ? [all[i - 1]?.text ?? ''] : [])));
        const id = await judgeAndSave({ takes: all.filter((m) => m.from === 'me').map((m) => m.take), question, mode: 'daily', topic: 'Call with AI' });
        await refreshUser();
        await said;
        if (mine === run.current) router.push(`/report?id=${id}`);
        return;
      } catch (err) {
        if (mine !== run.current) return;
        await decide(`${messageFor(err)} Your conversation is still here.`, 'Try again');
      }
    }
  };

  const end = () => {
    run.current += 1;
    mic.close();
    hush();
    talk.current = [];
    setProblem(null); setStarted(false); setCamOn(false); setLog([]); setPhase('idle');
  };
  useEffect(() => () => { run.current += 1; }, []);

  /** The whole call: the coach speaks, listens and answers. Nothing has to be pressed to talk. */
  const start = async () => {
    run.current += 1;
    const mine = run.current;
    const over = () => mine !== run.current;
    talk.current = [];
    setStarted(true); setLog([]); setProblem(null); setPhase('thinking');
    const listen = async () => { while (!over() && !(await mic.open())) await decide(null, 'Try again'); return !over(); };
    if (!await listen()) return;
    const first = await askCoach([]);
    if (over()) return;
    let ai = Boolean(first);
    setLive(ai);
    let lines = [callGreeting(coach.name), first?.question ?? prompts[0]];

    for (let done = 0; ;) {
      add({ from: 'ai', text: lines.join(' ') });
      const last = lines.at(-1);
      const send = async (recording, signal) => {
        const r = await api('/api/ai/transcribe', { method: 'POST', body: audioForm(recording.blob), signal });
        const reply = { from: 'me', text: r.transcript, take: r.take };
        const more = done + 1 < (ai ? LIVE_TURNS : prompts.length);
        return { reply, more, answer: ai && more ? await askCoach([...talk.current, reply]) : null };
      };
      let heard = null;
      while (!heard) {
        setPhase('talking');
        await speak(...lines);
        if (over()) return;
        const r = await hearOut({ ear: mic.ear, send, onState: setPhase });
        if (over()) return;
        lines = [last];
        if (r?.value) heard = r.value;
        else if (r?.error && UNUSABLE.includes(r.error.code)) lines = [TALK.again];
        else if (r?.error) {
          for (let failed = r.error; failed;) {
            await decide(`${messageFor(failed)} Your reply is still here.`, 'Send again');
            if (over()) return;
            setPhase('sending');
            try { heard = await send(r.recording); failed = null; } catch (err) { failed = err; }
          }
        } else if (r?.silent) { mic.close(); await decide('It was quiet for a while, so the microphone is off.', 'I’m here'); }
        if (over() || (!heard && !await listen())) return;
      }
      add(heard.reply);
      done += 1;
      if (!heard.more) break;
      if (heard.answer) lines = [heard.answer.reaction, heard.answer.question].filter(Boolean);
      else {
        // Mid-call the AI may stop answering. The written prompts carry on, as far as there are any left.
        ai = false;
        if (!prompts[done]) break;
        lines = [prompts[done]];
      }
    }
    save(true);
  };

  const listening = phase === 'listening';
  const speakingNow = started && listening && mic.answer?.started;
  const callState = listening ? 'listening' : speaking ? 'speaking' : phase === 'idle' || phase === 'talking' ? 'idle' : 'thinking';
  const [title, hint] = phase === 'saving' ? ['That was the call', 'Your report opens by itself']
    : phase === 'sending' ? [`${coach.name} is thinking`, 'Not finished? Just go on']
      : speakingNow ? ['Listening', mic.answer.quiet > 0.4 ? 'Take your time, or stay quiet to finish' : 'Stop talking when you are done']
        : listening ? ['Your turn', mic.answer?.seconds >= 9 ? 'Take your time' : 'Just talk']
          : phase === 'thinking' ? [`${coach.name} is thinking`, 'One moment'] : [`${coach.name} is speaking`, 'You are next'];
  const trouble = problem && (problem.text ?? mic.error);
  const line = log.findLast((m) => m.from === 'ai')?.text;
  const mine = log.findLast((m) => m.from === 'me')?.text;
  const openers = useMemo(() => Object.fromEntries(['coach', 'theme', 'view'].map((g) => [g, (on) => setOpen((now) => (on ? g : now === g ? null : now))])), []);
  const gap = (name, groups, id, set) => ({ groups, value: pickFrom(groups, id), open: open === name, onOpen: openers[name], onPick: (o) => { set(o.id); setOpen(null); } });

  return (
    <div className={styles.call} data-started={started}>
      <section className={styles.room} aria-label="Conversation">
        {view === 'video' ? (
          <InterviewerStage person={coach} face={face} role="AI coach" mode={callState} level={mic.level} wide className={styles.stage} />
        ) : (
          <div className={styles.voice}>
            <p>{coach.name}, AI coach</p>
            <div className={styles.bars} data-state={callState} style={{ '--level': listening ? Math.min(1, mic.level * 1.4) : 0 }} aria-hidden="true">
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
              {!live && line && phase !== 'saving' && <p className={styles.script}>{coach.name} is following a short script today. Your answers are scored the same way.</p>}
            </>
          )}
        </div>
      </section>

      {started && (
        <TalkBar listening={listening} level={mic.level} title={title} hint={hint} problem={trouble && <p className={styles.error} role="alert">{trouble}</p>}>
          {problem ? <button type="button" className="bv-btn bv-btn--primary" onClick={problem.resolve}>{problem.label}</button>
            : speakingNow ? <button type="button" className="bv-btn bv-btn--ghost" onClick={mic.finish}><Check size={18} aria-hidden="true" />I’m finished</button>
              : listening && <button type="button" className="bv-btn bv-btn--ghost" onClick={mic.repeat}><Volume2 size={18} aria-hidden="true" />Hear it again</button>}
          {view === 'video' && phase !== 'saving' && (
            <button type="button" className="bv-icon-btn" onClick={() => setCamOn((c) => !c)} aria-pressed={camOn} aria-label="Show my camera" title="Show my camera. Only you see it.">
              {camOn ? <Video size={20} aria-hidden="true" /> : <VideoOff size={20} aria-hidden="true" />}
            </button>
          )}
          {phase !== 'saving' && <button type="button" className="bv-btn bv-btn--secondary" onClick={() => (myTurns.length ? save(false) : end())}><PhoneOff size={18} aria-hidden="true" /> End call</button>}
        </TalkBar>
      )}
    </div>
  );
}
