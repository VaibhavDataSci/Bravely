"use client";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder, audioForm } from '@/lib/useRecorder';
import { Scene } from '@/components/Scene';
import { PACE_WORDS } from '@/lib/coaching';
import { judgeAndSave } from '@/lib/saveSession';
import { AnswerBar } from './AnswerBar';
import styles from './SpeakingDrill.module.css';

const TIP_SECONDS = 15;
const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');

/**
 * One spoken answer. The question fills the room, one button records, and the answer comes back as text to keep or redo.
 * phase: idle -> recording -> processing -> reviewed (-> saving)
 */
export function SpeakingDrill({ room, title, prompt, topic, tips }) {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [phase, setPhase] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const processRef = useRef(null);
  const sheet = useRef(null);
  const recorder = useRecorder({ onAutoStop: (rec) => processRef.current?.(rec) });

  const process = useCallback(async (rec) => {
    if (!rec) { setPhase('idle'); return; }
    setPhase('processing');
    setError(null);
    try {
      const r = await api('/api/ai/transcribe', { method: 'POST', body: audioForm(rec.blob) });
      setResult({ ...r, durationSec: rec.durationSec });
      setPhase('reviewed');
    } catch (err) {
      setError(messageFor(err));
      setPhase('idle');
    }
  }, []);
  useEffect(() => { processRef.current = process; }, [process]);
  useEffect(() => { if (phase === 'reviewed') sheet.current?.focus(); }, [phase]);

  const toggle = async () => {
    setError(null);
    if (phase === 'recording') return process(await recorder.stop());
    const ok = await recorder.start();
    if (ok) { setResult(null); setPhase('recording'); }
  };

  const save = async () => {
    setPhase('saving');
    setError(null);
    try {
      const id = await judgeAndSave({ takes: [result.take], question: prompt, mode: 'daily', topic });
      await refreshUser();
      router.push(`/report?id=${id}`);
    } catch (err) {
      setError(`${messageFor(err)} Your answer is still here, so you can try saving again.`);
      setPhase('reviewed');
    }
  };

  const recording = phase === 'recording';
  const saving = phase === 'saving';
  const m = result?.metrics;
  const problem = error || recorder.error;
  const alert = problem && <p className={styles.problem} role="alert"><AlertCircle size={18} aria-hidden="true" />{problem}</p>;
  // One tip at a time, each at the moment it is useful.
  const tip = tips[recording ? Math.min(tips.length - 1, Math.floor(recorder.seconds / TIP_SECONDS)) : 0];

  return (
    <div className={styles.drill} data-phase={phase}>
      <Scene room={room} full className={styles.scene}>
        <Link href="/daily-practice" className="bv-btn bv-btn--ghost bv-back"><ArrowLeft size={16} aria-hidden="true" /> Daily practice</Link>
        <h1 className={styles.question} data-long={prompt.length > 96 ? 'very' : prompt.length > 62}><span className="sr-only">{title}: </span>{prompt}</h1>
        {!result && <p key={tip} className={styles.tip}>{tip}</p>}
      </Scene>

      {result ? (
        <article ref={sheet} tabIndex={-1} className={`${styles.sheet} bv-rise`} aria-label="Your answer">
          <div>
            <h2>What you said</h2>
            <p className={styles.said}>{result.transcript}</p>
          </div>
          <div className={styles.side}>
            <dl>
              <div><dt>Words a minute</dt><dd>{m?.wpm || '–'}{m?.wpm > 0 && PACE_WORDS[m.pace] && <small>{PACE_WORDS[m.pace]}</small>}</dd></div>
              <div><dt>Filler words</dt><dd>{m?.fillers?.counted ? `${m.fillers.counted} or more` : 'None heard'}</dd></div>
              <div><dt>Long pauses</dt><dd>{m?.longPauses || 'None'}</dd></div>
            </dl>
            {result.fluency?.score == null && result.fluency?.reason && <p className={styles.reason}>{result.fluency.reason}</p>}
            {alert}
            <button type="button" className="bv-btn bv-btn--primary" onClick={save} disabled={saving}>
              {saving ? 'Reading your answer…' : <>Get my report <ArrowRight size={18} aria-hidden="true" /></>}
            </button>
            <button type="button" className="bv-btn bv-btn--secondary" onClick={toggle} disabled={saving}><RotateCcw size={18} aria-hidden="true" /> Say it again</button>
          </div>
        </article>
      ) : (
        <AnswerBar
          recorder={recorder} recording={recording} disabled={phase === 'processing'} onPress={toggle} problem={alert}
          startLabel="Start recording your answer" stopLabel="Stop recording"
          title={recording ? 'Listening' : phase === 'processing' ? 'Writing down what you said' : 'Speak for a minute'}
          hint={recording ? 'Press when you are done' : phase === 'processing' ? 'This takes a few seconds' : 'Press when you are ready'}
        />
      )}
    </div>
  );
}
