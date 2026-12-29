"use client";
import React, { useState } from 'react';
import { ArrowRight, Check, Shuffle } from 'lucide-react';
import { INTERVIEWERS, kindOf, saveInterviewer, savedInterviewer } from '@/lib/interviewers';
import styles from './InterviewerChoice.module.css';

/** First screen of an interview: the people who can ask, standing in the room, and the start button. */
export function InterviewerChoice({ interviewers = INTERVIEWERS, questionCount, onStart }) {
  const [chosen, setChosen] = useState(() => savedInterviewer(interviewers));
  const choose = (person) => { setChosen(person); saveInterviewer(person.id); };
  const one = interviewers.length === 1;

  return (
    <div className={styles.room}>
      <div className={styles.words}>
        <h1 id="who">{one ? `${chosen.name} will interview you` : 'Who should interview you?'}</h1>
        <p>{questionCount} questions, about {questionCount * 2} minutes. {one ? 'Answer out loud.' : 'Both ask the same questions and score you the same way.'}</p>
        <div className={styles.go}>
          <button type="button" className={`bv-btn bv-btn--primary ${styles.start}`} onClick={() => onStart(chosen)}>Start interview <ArrowRight size={20} aria-hidden="true" /></button>
          {!one && (
            <button type="button" className="bv-btn bv-btn--ghost" onClick={() => choose(interviewers[Math.floor(Math.random() * interviewers.length)])}>
              <Shuffle size={18} aria-hidden="true" /> Pick one for me
            </button>
          )}
        </div>
      </div>
      <div className={styles.people} role={one ? undefined : 'radiogroup'} aria-labelledby={one ? undefined : 'who'}>
        {interviewers.map((person) => {
          const Tag = one ? 'div' : 'label';
          return (
            <Tag key={person.id} className={styles.person} data-chosen={person.id === chosen.id} data-real={Boolean(person.face)}>
              {!one && <input type="radio" name="interviewer" className="sr-only" checked={person.id === chosen.id} onChange={() => choose(person)} aria-label={`${person.name}, AI`} />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={person.photo} alt="" width={1180} height={948} />
              <span className={styles.name}>{!one && <Check size={20} strokeWidth={2.75} aria-hidden="true" />}<span><b>{person.name}</b><small>AI, {kindOf(person).replace(/^\w/, (c) => (person.face ? c.toLowerCase() : c))}</small></span></span>
            </Tag>
          );
        })}
      </div>
    </div>
  );
}
