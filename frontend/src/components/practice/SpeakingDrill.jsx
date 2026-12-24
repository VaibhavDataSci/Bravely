"use client";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Mic, RotateCcw, Square } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder, audioForm } from '@/lib/useRecorder';
import { rememberProgress } from '@/lib/celebrate';
import styles from './SpeakingDrill.module.css';

const BARS = 18;
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');

function Meter({ level, active }) {
  // A gentle bell shape across the bars, scaled by live loudness.
  return (
    <div className={styles.meter} data-idle={!active} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => {
        const shape = Math.sin(((i + 0.5) / BARS) * Math.PI);
        const h = active ? 4 + shape * level * 24 + (level > 0.02 ? (i % 3) * 2 : 0) : 4 + shape * 4;
        return <span key={i} style={{ height: `${Math.min(28, h)}px` }} />;
      })}
    </div>
  );
}

/**
 * One spoken answer: record, transcribe, show measured feedback, then save as a practice session.
 * phase: idle -> recording -> processing -> reviewed (-> saving)
 */
export function SpeakingDrill({ eyebrow, prompt, help, topic, tips = [] }) {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [phase, setPhase] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const processRef = useRef(null);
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
      const { session, progress } = await api('/api/sessions', {
        method: 'POST',
        body: { transcript: result.transcript, mode: 'daily', topic, durationSec: Math.round(result.durationSec) },
      });
      rememberProgress(progress);
      await refreshUser();
      router.push(`/report?id=${session.id}`);
    } catch (err) {
      setError(`${messageFor(err)} Your answer is still here, so you can try saving again.`);
      setPhase('reviewed');
    }
  };

  const recording = phase === 'recording';
  const busy = phase === 'processing' || phase === 'saving';
  const f = result?.fluency;
  const m = result?.metrics;

  return (
    <div className={styles.wrap}>
      <div>
        <section className={styles.prompt} aria-labelledby="drill-prompt">
          <span className="bv-eyebrow">{eyebrow}</span>
          <p id="drill-prompt" className={styles.promptText}>{prompt}</p>
          {help && <p className={styles.promptHelp}>{help}</p>}

          <div className={styles.stage} data-state={phase}>
            <Meter level={recorder.level} active={recording} />
            <button
              type="button"
              className={styles.mic}
              data-recording={recording}
              onClick={toggle}
              disabled={busy}
              aria-pressed={recording}
              aria-label={recording ? 'Stop recording' : 'Start recording your answer'}
            >
              {recording ? <Square size={24} fill="currentColor" aria-hidden="true" /> : <Mic size={28} aria-hidden="true" />}
            </button>
            <div role="status" aria-live="polite">
              {phase === 'idle' && !result && <><p className={styles.status}>Press the mic and speak for 30 to 90 seconds</p><p className={styles.statusSub}>Speak at least 40 words to get a score.</p></>}
              {phase === 'idle' && result && <p className={styles.status}>Press the mic to try again</p>}
              {recording && <><p className={styles.status}>Listening · {fmt(recorder.seconds)}</p><p className={styles.statusSub}>Press stop when you finish. It stops by itself at {fmt(recorder.maxSeconds)}.</p></>}
              {phase === 'processing' && <><span className={styles.thinking} aria-hidden="true"><span /><span /><span /></span><p className={styles.status}>Transcribing and measuring your answer…</p></>}
              {phase === 'reviewed' && <p className={styles.status}>Here&apos;s how that sounded</p>}
              {phase === 'saving' && <p className={styles.status}>Saving your session…</p>}
            </div>
            {recording && (
              <div className={styles.time} aria-hidden="true"><span style={{ width: `${(recorder.seconds / recorder.maxSeconds) * 100}%` }} /></div>
            )}
          </div>

          {(error || recorder.error) && (
            <div className={`bv-alert bv-alert--error ${styles.error}`} role="alert" style={{ marginTop: 16 }}>
              <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error || recorder.error}</span>
            </div>
          )}
        </section>

        {result && (phase === 'reviewed' || phase === 'saving' || phase === 'idle') && (
          <section className={styles.result} aria-label="Your result">
            <div className={styles.scoreRow}>
              <div>
                <div className={styles.score}>{f?.score ?? '—'}</div>
                <div className="bv-caption" style={{ marginTop: 6 }}>{f?.score != null ? `Likely ${f.range[0]}–${f.range[1]} · ${f.band}` : 'Not scored'}</div>
              </div>
              <div className={styles.metrics}>
                <div className={styles.metric}><b>{m?.wpm ? `${m.wpm} wpm` : '—'}</b><span>Pace{m?.pace ? ` · ${m.pace}` : ''}</span></div>
                <div className={styles.metric}><b>{m ? `${m.fillers.counted}+` : '—'}</b><span>Filler words (at least)</span></div>
                <div className={styles.metric}><b>{m?.longPauses ?? '—'}</b><span>Long pauses</span></div>
                <div className={styles.metric}><b>{m?.wordCount ?? '—'}</b><span>Words</span></div>
              </div>
            </div>
            {f?.score == null && f?.reason && <p className="bv-alert bv-alert--info">{f.reason}</p>}
            <div className="bv-card">
              <h2 className="bv-h2" style={{ marginBottom: 8 }}>What you said</h2>
              <p className={styles.transcript}>{result.transcript}</p>
            </div>
            <div className={styles.actions}>
              <button type="button" className="bv-btn bv-btn--primary" onClick={save} disabled={busy}>
                {phase === 'saving' ? 'Saving…' : <>Save and see full report <ArrowRight size={16} aria-hidden="true" /></>}
              </button>
              <button type="button" className="bv-btn bv-btn--secondary" onClick={toggle} disabled={busy}>
                <RotateCcw size={16} aria-hidden="true" /> Record again
              </button>
            </div>
            <p className={styles.notice}>{result.notice}</p>
          </section>
        )}
      </div>

      <aside className={styles.side}>
        {tips.length > 0 && (
          <div className="bv-card">
            <h2 className="bv-h2" style={{ marginBottom: 14 }}>How to answer well</h2>
            <ul className={styles.tips}>
              {tips.map((t) => <li key={t}><CheckCircle2 size={16} aria-hidden="true" />{t}</li>)}
            </ul>
          </div>
        )}
        <div className="bv-card">
          <h2 className="bv-h2" style={{ marginBottom: 8 }}>What gets measured</h2>
          <p className="bv-sub">Pace, filler words, pauses and vocabulary come straight from your audio. Each score shows a likely range, because speech-to-text is never perfect.</p>
          <Link href="/dashboard" className="bv-btn bv-btn--ghost bv-btn--sm" style={{ marginTop: 12, paddingLeft: 0 }}>See your progress <ArrowRight size={14} aria-hidden="true" /></Link>
        </div>
      </aside>
    </div>
  );
}
