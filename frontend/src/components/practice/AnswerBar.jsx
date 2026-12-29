"use client";
import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import styles from './AnswerBar.module.css';

const BARS = 96;
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** The answer as it is spoken: a row of dots that turn into bars, each as tall as the voice was loud. */
function VoiceLine({ recording, level, maxSeconds }) {
  const [heard, setHeard] = useState([]);
  const loud = useRef(0);
  useEffect(() => { loud.current = level; }, [level]);

  useEffect(() => {
    if (!recording) return undefined;
    const from = performance.now();
    const bars = [];
    const t = setInterval(() => {
      const i = Math.min(BARS - 1, Math.floor(((performance.now() - from) / 1000 / maxSeconds) * BARS));
      bars[i] = Math.max(bars[i] || 0, loud.current);
      setHeard([...bars]);
    }, 80);
    return () => { clearInterval(t); setHeard([]); };
  }, [recording, maxSeconds]);

  return (
    <div className={styles.wave} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => <i key={i} data-on={i < heard.length} style={i < heard.length ? { transform: `scaleY(${Math.max(0.07, Math.min(1, (heard[i] || 0) * 1.4)).toFixed(3)})` } : undefined} />)}
    </div>
  );
}

/** One button to answer out loud, what is happening now, and the voice as a line. problem takes the place of the line. */
export function AnswerBar({ recorder, recording, disabled, onPress, startLabel, stopLabel, title, hint, problem, children }) {
  return (
    <div className={styles.bar}>
      <button type="button" className={styles.mic} onClick={onPress} disabled={disabled} aria-pressed={recording} aria-label={recording ? stopLabel : startLabel}>
        {recording ? <Square size={26} fill="currentColor" aria-hidden="true" /> : <Mic size={34} strokeWidth={1.8} aria-hidden="true" />}
      </button>
      <div className={styles.say} role="status"><b>{title}</b><span>{hint}</span></div>
      {problem || <VoiceLine recording={recording} level={recorder.level} maxSeconds={recorder.maxSeconds} />}
      <span className={styles.time} aria-hidden="true">{clock(recording ? recorder.seconds : 0)}</span>
      {children}
    </div>
  );
}
