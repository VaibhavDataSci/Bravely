"use client";
import React, { useState } from 'react';
import { markAnswers } from '@/lib/markAnswer';
import { MarkedAnswer } from './MarkedAnswer';
import styles from './Report.module.css';

const LOW = 60;
const COUNT = { 2: 'The two parts', 3: 'The three parts', 4: 'The four parts' };

/** The answers of each part, with that part's own notes in the margin. */
export function partAnswers(sections, texts, questions) {
  let from = 0;
  return sections.map((s) => {
    const own = texts.slice(from, from + s.answers);
    const marked = markAnswers(own, s.feedback?.notes).map((pieces, i) => ({ question: questions[from + i], pieces }));
    from += s.answers;
    return marked;
  });
}

function lineFor(s, next) {
  if (s.id === 'yours') return 'No score. Here you asked and the interviewer answered.';
  // The advice at the top of the report comes from one of the parts, and is not said twice.
  if (s.score == null && (s.feedback || s.words < 30)) return 'Too short to score.';
  if (s.feedback) return s.feedback.improvement !== next ? s.feedback.improvement : s.feedback.strengths?.[0] ? `What worked: ${s.feedback.strengths[0]}` : 'Start with this part.';
  return 'The AI could not check this part.';
}

/** A long interview, part by part. The weakest part is open first, because that is where practice helps most. */
export function Parts({ sections, answers, next }) {
  const [open, setOpen] = useState(() => {
    const scored = sections.map((s, i) => [s.score, i]).filter(([score]) => score != null).sort((a, b) => a[0] - b[0]);
    return scored[0]?.[1] ?? 0;
  });
  const starts = sections.map((_, i) => sections.slice(0, i).reduce((n, s) => n + s.answers, 0));
  return (
    <>
      <section className={styles.parts}>
        <h2>{COUNT[sections.length] ?? 'Your interview'}</h2>
        {sections.map((s, i) => (
          <button key={s.id} type="button" aria-pressed={open === i} onClick={() => setOpen(i)}>
            <b>{s.label}</b>
            <strong data-low={s.score != null && s.score < LOW}>{s.score ?? ''}</strong>
            <span>{lineFor(s, next)}</span>
          </button>
        ))}
      </section>
      {sections.map((s, i) => (
        <section key={s.id} className={styles.answers} data-shut={open !== i}>
          <h2>What you said in “{s.label}”</h2>
          {answers.slice(starts[i], starts[i] + s.answers).map((a, k) => <MarkedAnswer key={k} question={a.question} pieces={a.pieces} />)}
        </section>
      ))}
    </>
  );
}
