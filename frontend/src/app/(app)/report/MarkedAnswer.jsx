import React from 'react';
import styles from './Report.module.css';

const Words = ({ parts }) => parts.map((p, i) => (p.kind === 'filler'
  ? <mark key={i} className={styles.filler}>{p.text}</mark>
  : <React.Fragment key={i}>{p.text}</React.Fragment>));

/** One answer in the speaker's own words. Notes stand in the margin, or under the answer where there is none. */
export function MarkedAnswer({ question, pieces }) {
  const notes = pieces.filter((p) => p.note);
  return (
    <div className={styles.answer}>
      {question && <h3 className={styles.asked}>{question}</h3>}
      <p className={styles.said}>
        {pieces.map((p, i) => (p.note ? (
          <React.Fragment key={i}>
            <small className={`${styles.margin} ${p.good ? styles.good : styles.fix}`} style={{ '--i': notes.indexOf(p) }}>{p.note}</small>
            <mark className={`${styles.mark} ${p.good ? styles.good : styles.fix}`} style={{ '--i': notes.indexOf(p) }}><Words parts={p.parts} /></mark>
          </React.Fragment>
        ) : <Words key={i} parts={p.parts} />))}
      </p>
      {notes.length > 0 && (
        <ul className={styles.notes}>
          {notes.map((p) => <li key={p.text} className={p.good ? styles.good : styles.fix}><b>{p.note}</b>{p.text.replace(/[,.;:]+$/, '')}</li>)}
        </ul>
      )}
    </div>
  );
}
