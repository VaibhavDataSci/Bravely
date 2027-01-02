"use client";
import React, { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import styles from './TalkBar.module.css';

const BARS = 56;
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** The voice as it is right now, moving from right to left. A flat row of dots while nobody is listening. */
function LiveLine({ on, level }) {
  const [heard, setHeard] = useState([]);
  const now = useRef(0);
  useEffect(() => { now.current = level; }, [level]);
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => setHeard((h) => [...h.slice(1 - BARS), now.current]), 90);
    return () => { clearInterval(t); setHeard([]); };
  }, [on]);
  return (
    <div className={styles.line} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => {
        const v = heard[i - (BARS - heard.length)] ?? 0;
        return <i key={i} data-on={on && v > 0.03} style={{ transform: `scaleY(${Math.max(0.07, Math.min(1, v * 1.5)).toFixed(3)})` }} />;
      })}
    </div>
  );
}

/** Time since the talk began. */
function Elapsed({ since }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const from = since ?? Date.now();
    const t = setInterval(() => setS(Math.floor((Date.now() - from) / 1000)), 500);
    return () => clearInterval(t);
  }, [since]);
  return <span className={styles.time} aria-hidden="true">{clock(s)}</span>;
}

/** A talk without buttons to speak: whose turn it is, and the voice that is heard. children: the few things that can be pressed. problem takes the place of the voice. since: when the talk began, if the bar comes and goes. clock: false where the time is shown elsewhere. */
export function TalkBar({ listening, level, title, hint, problem, since, clock: timed = true, children }) {
  return (
    <div className={styles.bar} data-listening={listening}>
      <Mic className={styles.mic} size={30} strokeWidth={1.75} aria-hidden="true" />
      <div className={styles.say} role="status"><b>{title}</b><span>{hint}</span></div>
      {problem || <LiveLine on={listening} level={level} />}
      {timed && <Elapsed since={since} />}
      {children && <div className={styles.tools}>{children}</div>}
    </div>
  );
}
