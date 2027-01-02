import React from 'react';
import { doneOf } from '@/lib/plan';
import styles from './PartsBar.module.css';

/** The parts of a long interview as one line that fills with time. A phone names only the present part. */
export function PartsBar({ parts, spent, now }) {
  const done = doneOf(parts, spent);
  return (
    <ol className={styles.parts} aria-label="Parts of the interview">
      {parts.map((p, i) => (
        <li key={p.id} style={{ flexGrow: p.minutes }} aria-current={i === now ? 'step' : undefined}>
          <i aria-hidden="true"><b style={{ transform: `scaleX(${i < now ? 1 : i > now ? 0 : done[i].toFixed(3)})` }} /></i>
          <span>{p.label}</span>
        </li>
      ))}
    </ol>
  );
}
