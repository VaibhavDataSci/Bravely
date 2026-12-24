"use client";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Mic, PhoneCall, PhoneOff, Square } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder, audioForm } from '@/lib/useRecorder';
import { InterviewerOrb } from '@/components/practice/InterviewerOrb';
import { rememberProgress } from '@/lib/celebrate';
import styles from './Conversation.module.css';

// Scripted for now: the coach asks a fixed set of friendly prompts per theme.
const THEMES = {
  everyday: { label: 'Everyday chat', prompts: [
    'Hi! How has your day been so far?',
    'What is something you are looking forward to this week?',
    'Tell me about a place you love to spend time. What makes it special?',
    'If you had a free afternoon tomorrow, how would you spend it?',
  ] },
  work: { label: 'Work and study', prompts: [
    'Hi! What are you working on or studying at the moment?',
    'What part of it do you enjoy most, and why?',
    'Tell me about something that was harder than you expected recently.',
    'What would you like to get better at in the next few months?',
  ] },
  opinions: { label: 'Opinions', prompts: [
    'Hi! Is it better to read the book or watch the film first? Why?',
    'Should phones be allowed in classrooms? Give me your view.',
    'What is one change that would make your city a better place to live?',
    'Is it more important to be good at many things or great at one?',
  ] },
};

const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function AiConversationPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [theme, setTheme] = useState('everyday');
  const [started, setStarted] = useState(false);
  const [turn, setTurn] = useState(0);
  const [log, setLog] = useState([]);
  const [phase, setPhase] = useState('idle');
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState(null);
  const processRef = useRef(null);
  const logRef = useRef(null);
  const recorder = useRecorder({ onAutoStop: (rec) => processRef.current?.(rec) });
  const prompts = THEMES[theme].prompts;
  const myTurns = log.filter((m) => m.from === 'me');
  const finished = started && turn >= prompts.length;

  const say = useCallback((text) => {
    setLog((l) => [...l, { from: 'ai', text }]);
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.98;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, []);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }); }, [log]);

  const start = () => { setStarted(true); setTurn(0); setLog([]); say(prompts[0]); };

  const process = useCallback(async (rec) => {
    if (!rec) { setPhase('idle'); return; }
    setPhase('processing');
    setError(null);
    try {
      const r = await api('/api/ai/transcribe', { method: 'POST', body: audioForm(rec.blob) });
      setLog((l) => [...l, { from: 'me', text: r.transcript, durationSec: rec.durationSec, wpm: r.metrics?.wpm }]);
      setPhase('idle');
      const next = turn + 1;
      setTurn(next);
      if (next < prompts.length) setTimeout(() => say(prompts[next]), 400);
      else setTimeout(() => say('Thanks, that was a great chat. Save it to see your report.'), 400);
    } catch (err) {
      setError(messageFor(err));
      setPhase('idle');
    }
  }, [turn, prompts, say]);
  useEffect(() => { processRef.current = process; }, [process]);

  const toggleMic = async () => {
    setError(null);
    if (phase === 'recording') return process(await recorder.stop());
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    if (await recorder.start()) setPhase('recording');
  };

  const save = async () => {
    setPhase('saving');
    try {
      const transcript = myTurns.map((m) => m.text).join(' ');
      const durationSec = Math.round(myTurns.reduce((s, m) => s + (m.durationSec || 0), 0));
      const { session, progress } = await api('/api/sessions', { method: 'POST', body: { transcript, mode: 'daily', topic: 'Call with AI', durationSec } });
      rememberProgress(progress);
      await refreshUser();
      router.push(`/report?id=${session.id}`);
    } catch (err) {
      setError(`${messageFor(err)} Your conversation is still here.`);
      setPhase('idle');
    }
  };

  const recording = phase === 'recording';
  const busy = phase === 'processing' || phase === 'saving';
  const orbState = recording ? 'listening' : busy ? 'thinking' : speaking ? 'speaking' : 'idle';
  const status = recording ? `Listening · ${fmt(recorder.seconds)}` : phase === 'processing' ? 'Catching that…' : phase === 'saving' ? 'Saving…' : speaking ? 'Coach speaking' : finished ? 'Call finished' : started ? 'Your turn' : 'Ready when you are';

  return (
    <div className="bv-page">
      <div>
        <Link href="/daily-practice" className="bv-btn bv-btn--ghost bv-btn--sm" style={{ paddingLeft: 0 }}><ArrowLeft size={14} aria-hidden="true" /> Daily practice</Link>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <h1 className="bv-h1">Call with AI</h1>
          <span className="bv-badge" data-tone="warning">Preview</span>
        </div>
        <p className="bv-sub" style={{ marginTop: 6 }}>A relaxed back-and-forth to build quick, natural replies. In this preview the coach follows a short script.</p>
      </div>

      <div className={styles.layout}>
        <section className={styles.call} aria-label="Conversation">
          <div className={styles.stage}>
            <InterviewerOrb state={orbState} level={recorder.level} size={170} label="AI coach" />
            <span className={styles.state} data-state={orbState} role="status" aria-live="polite"><i aria-hidden="true" />{status}</span>
          </div>

          {!started ? (
            <div className={styles.intro}>
              <p className="bv-sub">Pick a theme, then start the call. Answer each question out loud.</p>
              <div className={styles.themes} role="group" aria-label="Conversation theme">
                {Object.entries(THEMES).map(([id, t]) => (
                  <button key={id} type="button" className={styles.theme} aria-pressed={theme === id} onClick={() => setTheme(id)}>{t.label}</button>
                ))}
              </div>
              <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" onClick={start}><PhoneCall size={18} aria-hidden="true" /> Start call</button>
            </div>
          ) : (
            <>
              <div className={styles.log} ref={logRef} aria-live="polite" aria-label="Conversation transcript">
                {log.map((m, i) => (
                  <div key={i} className={`${styles.msg} ${m.from === 'ai' ? styles.ai : styles.me}`}>
                    <span className="sr-only">{m.from === 'ai' ? 'Coach: ' : 'You: '}</span>{m.text}
                    {m.from === 'me' && m.wpm ? <span className={styles.meMeta}>{m.wpm} words per minute</span> : null}
                  </div>
                ))}
              </div>
              {error && <p className="bv-alert bv-alert--error" role="alert" style={{ margin: '0 20px 12px', display: 'flex', gap: 8 }}><AlertCircle size={16} aria-hidden="true" />{error}</p>}
              <div className={styles.dock}>
                {!finished ? (
                  <>
                    <button type="button" className="bv-btn bv-btn--ghost" onClick={() => { window.speechSynthesis?.cancel(); setStarted(false); setLog([]); }} disabled={busy}>
                      <PhoneOff size={16} aria-hidden="true" /> End
                    </button>
                    <button type="button" className={styles.mic} data-recording={recording} onClick={toggleMic} disabled={busy}
                      aria-pressed={recording} aria-label={recording ? 'Stop and send your reply' : 'Reply'}>
                      {recording ? <Square size={22} fill="currentColor" aria-hidden="true" /> : <Mic size={26} aria-hidden="true" />}
                    </button>
                    <span className="bv-caption bv-num" style={{ minWidth: 64 }}>{Math.min(turn + 1, prompts.length)} of {prompts.length}</span>
                  </>
                ) : (
                  <button type="button" className="bv-btn bv-btn--primary" onClick={save} disabled={busy || !myTurns.length}>
                    {phase === 'saving' ? 'Saving…' : <><Check size={16} aria-hidden="true" /> Save and see report</>}
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        <aside style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="bv-card">
            <h2 className="bv-h2" style={{ marginBottom: 8 }}>Tips for a natural call</h2>
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: 1.5, color: 'var(--bv-t2)' }}>
              {['Answer in two or three sentences, like a real chat.', 'Add one detail or example to each answer.', 'It is fine to pause and think. Silence beats "um".'].map((t) => (
                <li key={t} style={{ display: 'flex', gap: 8 }}><Check size={15} aria-hidden="true" style={{ color: 'var(--bv-brand)', flexShrink: 0, marginTop: 2 }} />{t}</li>
              ))}
            </ul>
          </div>
          <div className="bv-card">
            <h2 className="bv-h2" style={{ marginBottom: 6 }}>About this preview</h2>
            <p className="bv-sub">Your replies are transcribed and scored like other sessions. Live, adaptive replies from the coach are coming next.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
