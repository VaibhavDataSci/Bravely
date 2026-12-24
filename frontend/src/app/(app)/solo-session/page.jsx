"use client";
import { useRouter } from 'next/navigation';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AlertCircle, ArrowRight, Check, Clock, Mic, RotateCcw, Square, Video, VideoOff, Volume2, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder, audioForm } from '@/lib/useRecorder';
import { InterviewerOrb } from '@/components/practice/InterviewerOrb';
import { rememberProgress } from '@/lib/celebrate';
import styles from './SoloSession.module.css';

const questionBank = {
  se: [
    'Tell me about a challenging bug you fixed and how you approached it.',
    'How do you handle performance bottlenecks in a web application?',
    'Explain the difference between REST and GraphQL.',
  ],
  pm: [
    'How do you prioritize features when there are conflicting requests?',
    'Design an elevator system for a blind person.',
    'Tell me about a product you love and how you would improve it.',
  ],
  da: [
    'Explain p-value to a non-technical stakeholder.',
    'Describe how you would find the top users by engagement and what you would check first.',
    'How do you handle missing or corrupt data in a dataset?',
  ],
  hr: [
    'Tell me about a time you failed and what you learned.',
    'Where do you see your career in 5 years?',
    'How do you handle conflicts with a team member?',
  ],
  sd: [
    'How would you design a system like Twitter from scratch?',
    'Explain how a load balancer works and when you need one.',
    'Can you explain the CAP theorem and the trade-offs involved?',
  ],
};

const DEFAULT_CONFIG = { role: 'Software Engineer', roleId: 'se', interviewRound: 'technical' };
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
const STATE_LABEL = { idle: 'Your turn', speaking: 'Interviewer speaking', listening: 'Listening', thinking: 'Thinking' };

function SelfView() {
  const videoRef = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stream;
    navigator.mediaDevices?.getUserMedia({ video: true }).then((s) => {
      stream = s;
      if (videoRef.current) videoRef.current.srcObject = s;
    }).catch(() => setFailed(true));
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, []);
  if (failed) return null;
  return (
    <div className={styles.cam}>
      <video ref={videoRef} autoPlay playsInline muted aria-label="Your camera preview" />
      <span className={styles.camTag}>You</span>
    </div>
  );
}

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
  const questions = questionBank[config.roleId] || questionBank.se;

  const [qIndex, setQIndex] = useState(0);
  // idle -> recording -> processing -> reviewed
  const [phase, setPhase] = useState('idle');
  const [answers, setAnswers] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [time, setTime] = useState(0);
  // The session starts on an explicit click: browsers only allow speech after a user gesture,
  // and it gives people a moment to get ready.
  const [begun, setBegun] = useState(false);
  const processRef = useRef(null);
  const recorder = useRecorder({ onAutoStop: (rec) => processRef.current?.(rec) });

  useEffect(() => {
    if (!begun) return undefined;
    const t = setInterval(() => setTime((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [begun]);

  // The interviewer reads each question aloud with the browser's voice. Optional: the text is always shown.
  const speak = useCallback((text) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.98;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, []);

  useEffect(() => {
    if (!begun) return undefined;
    speak(questions[qIndex]);
    return () => { if (typeof window !== 'undefined') window.speechSynthesis?.cancel(); };
  }, [begun, qIndex, questions, speak]);

  const processRecording = useCallback(async (rec) => {
    if (!rec) { setPhase('idle'); return; }
    setPhase('processing');
    setError(null);
    try {
      const result = await api('/api/ai/transcribe', { method: 'POST', body: audioForm(rec.blob) });
      const answer = { index: qIndex, question: questions[qIndex], transcript: result.transcript, durationSec: rec.durationSec, metrics: result.metrics, fluency: result.fluency, notice: result.notice };
      // Re-recording a question replaces the earlier answer to it.
      setAnswers((prev) => [...prev.filter((a) => a.index !== qIndex), answer].sort((a, b) => a.index - b.index));
      setPhase('reviewed');
    } catch (err) {
      setError(messageFor(err));
      setPhase('idle');
    }
  }, [questions, qIndex]);

  useEffect(() => { processRef.current = processRecording; }, [processRecording]);

  const toggleMic = async () => {
    setError(null);
    if (phase === 'recording') return processRecording(await recorder.stop());
    if (phase === 'processing') return;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    const ok = await recorder.start();
    if (ok) setPhase('recording');
  };

  const nextQuestion = () => { setPhase('idle'); setQIndex((i) => Math.min(i + 1, questions.length - 1)); };

  const endSession = async () => {
    if (phase === 'recording') await recorder.stop();
    window.speechSynthesis?.cancel();
    if (!answers.length) return router.push('/solo-select');
    setSaving(true);
    setError(null);
    const transcript = answers.map((a) => a.transcript).join(' ');
    const durationSec = Math.round(answers.reduce((s, a) => s + (a.durationSec || 0), 0));
    try {
      // One judgement over the whole session. If the model is unavailable the session is still
      // saved with measured metrics only, and the report says so.
      let feedback = null;
      try {
        feedback = (await api('/api/ai/evaluate', { method: 'POST', body: { transcript, mode: 'interview', durationSec } })).feedback;
      } catch { /* degraded: save without model feedback */ }
      const { session, progress } = await api('/api/sessions', { method: 'POST', body: { transcript, mode: 'interview', topic: roleName, durationSec, feedback } });
      rememberProgress(progress);
      await refreshUser();
      router.push(`/report?id=${session.id}`);
    } catch (err) {
      setError(`${messageFor(err)} Your answers are kept, so you can try finishing again.`);
      setSaving(false);
    }
  };

  // Orb size follows the stage so the question never gets pushed off screen.
  const stageRef = useRef(null);
  const [orbSize, setOrbSize] = useState(240);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      setOrbSize(Math.round(Math.max(150, Math.min(320, width * 0.6, height * 0.42))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const recording = phase === 'recording';
  const processing = phase === 'processing';
  const orbState = recording ? 'listening' : processing || saving ? 'thinking' : speaking ? 'speaking' : 'idle';
  const current = answers.find((a) => a.index === qIndex);
  const isLast = qIndex === questions.length - 1;
  const f = current?.fluency;
  const m = current?.metrics;

  return (
    <div className={styles.root}>
      <header className={styles.top}>
        <div className={styles.brand}>
          <strong>{roleName}</strong><span>· AI interview</span>
        </div>
        <div className={styles.steps} aria-label={`Question ${qIndex + 1} of ${questions.length}`}>
          <div className={styles.stepBars} aria-hidden="true">
            {questions.map((q, i) => (
              <span key={q} data-state={answers.some((a) => a.index === i) ? 'done' : i === qIndex ? 'current' : 'todo'} />
            ))}
          </div>
          <span>{qIndex + 1}/{questions.length}</span>
        </div>
        <div className={styles.right}>
          <span className={styles.timer} aria-label={`Session time ${fmt(time)}`}><Clock size={13} aria-hidden="true" />{fmt(time)}</span>
          <button type="button" className="bv-icon-btn" onClick={() => setCamOn((c) => !c)} aria-pressed={camOn} aria-label={camOn ? 'Turn camera off' : 'Turn camera on'} title={camOn ? 'Turn camera off' : 'Show yourself (optional)'}>
            {camOn ? <Video size={18} aria-hidden="true" /> : <VideoOff size={18} aria-hidden="true" />}
          </button>
          <button type="button" className="bv-btn bv-btn--ghost bv-btn--sm" onClick={endSession} disabled={saving}>
            <X size={15} aria-hidden="true" /> <span className="bv-hide-sm">{answers.length ? 'End' : 'Leave'}</span>
          </button>
        </div>
      </header>

      <div className={styles.body}>
        <main className={styles.stage} ref={stageRef}>
          <div className={styles.orbWrap}>
            <InterviewerOrb state={orbState} level={recorder.level} size={orbSize} />
          </div>
          <span className={styles.state} data-state={orbState} role="status" aria-live="polite">
            <i aria-hidden="true" />
            {!begun ? 'Ready when you are' : recording ? `${STATE_LABEL.listening} · ${fmt(recorder.seconds)}` : saving ? 'Preparing your report…' : processing ? 'Transcribing your answer…' : STATE_LABEL[orbState]}
          </span>
          {!begun ? (
            <div className={styles.intro}>
              <h1 className={styles.question}>{roleName} interview</h1>
              <p className={styles.hint}>{questions.length} questions · about {questions.length * 2} minutes · the interviewer reads each question aloud</p>
              <ul className={styles.prep}>
                <li><Check size={15} aria-hidden="true" /> Find a quiet spot</li>
                <li><Check size={15} aria-hidden="true" /> Allow your microphone when asked</li>
                <li><Check size={15} aria-hidden="true" /> Answer out loud for 60 to 90 seconds</li>
              </ul>
              <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" onClick={() => setBegun(true)}>
                Start interview <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <h1 className={styles.question}>{questions[qIndex]}</h1>
              {phase === 'idle' && !current && <p className={styles.hint}>Take a breath, then press the mic and answer out loud.</p>}
            </>
          )}

          {current && phase !== 'recording' && phase !== 'processing' && (
            <section className={styles.review} aria-label="Your answer">
              <div className={styles.reviewTop}>
                <div>
                  <div className={styles.reviewScore}>{f?.score ?? '—'}</div>
                  <div className="bv-caption">{f?.score != null ? `Likely ${f.range[0]}–${f.range[1]}` : 'Too short to score'}</div>
                </div>
                <div className={styles.reviewMetrics}>
                  <span className="bv-badge">{m?.wpm ? `${m.wpm} wpm · ${m.pace}` : 'Pace not measured'}</span>
                  <span className="bv-badge">{m ? `${m.fillers.counted}+ fillers` : '—'}</span>
                  <span className="bv-badge">{m ? `${m.longPauses} long pauses` : '—'}</span>
                </div>
              </div>
              {f?.score == null && f?.reason && <p className="bv-sub" style={{ marginTop: 8 }}>{f.reason}</p>}
              <details className={styles.transcript}>
                <summary>What you said</summary>
                <p style={{ marginTop: 6 }}>{current.transcript}</p>
              </details>
            </section>
          )}

          {(error || recorder.error) && (
            <div className={`bv-alert bv-alert--error ${styles.error}`} role="alert" style={{ display: 'flex', gap: 8 }}>
              <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error || recorder.error}</span>
            </div>
          )}
          {camOn && <SelfView />}
        </main>

        <aside className={styles.rail} aria-label="Session progress">
          <h2 className={styles.railTitle}>This session</h2>
          <ol className={styles.answers}>
            {questions.map((q, i) => {
              const a = answers.find((x) => x.index === i);
              return (
                <li key={q} className={styles.answer} data-pending={!a}>
                  <span className={styles.qnum}>{a ? <Check size={12} aria-hidden="true" /> : i + 1}</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={q}>{q}</span>
                  <b>{a ? (a.fluency?.score ?? '—') : ''}</b>
                </li>
              );
            })}
          </ol>
          <div className={styles.tip}>
            <strong>Shape your answer</strong>
            Situation, what you did, and the result. Aim for 60 to 90 seconds.
          </div>
          <p className={styles.notice}>Scores are practice estimates from speech-to-text and AI, not a hiring assessment. Filler words are often undercounted.</p>
        </aside>
      </div>

      <footer className={styles.dock} hidden={!begun}>
        <div className={styles.side}>
          <button type="button" className="bv-btn bv-btn--ghost" onClick={() => speak(questions[qIndex])} disabled={recording || processing}>
            <Volume2 size={16} aria-hidden="true" /> <span className={styles.sideLabel}>Repeat question</span>
          </button>
        </div>
        <button
          type="button"
          className={styles.mic}
          data-recording={recording}
          onClick={toggleMic}
          disabled={processing || saving}
          aria-pressed={recording}
          aria-label={recording ? 'Stop and submit your answer' : current ? 'Record your answer again' : 'Start answering'}
        >
          {recording ? <Square size={22} fill="currentColor" aria-hidden="true" /> : current ? <RotateCcw size={24} aria-hidden="true" /> : <Mic size={26} aria-hidden="true" />}
        </button>
        <div className={styles.side}>
          {current && !recording && !processing && (isLast
            ? <button type="button" className="bv-btn bv-btn--primary" onClick={endSession} disabled={saving}>{saving ? 'Saving…' : <>Finish <ArrowRight size={16} aria-hidden="true" /></>}</button>
            : <button type="button" className="bv-btn bv-btn--primary" onClick={nextQuestion}><span className={styles.sideLabel}>Next question</span> <ArrowRight size={16} aria-hidden="true" /></button>)}
        </div>
      </footer>
    </div>
  );
}
