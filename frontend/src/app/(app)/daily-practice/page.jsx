"use client";
import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpenText, Check, Clock, MessageSquareQuote, PhoneCall } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { practisedToday } from '@/lib/progress';
import { topicOfTheDay } from '@/lib/topics';
import styles from './DailyPractice.module.css';

const MODES = [
  {
    id: 'topic', href: '/daily-practice/topic-practice', icon: MessageSquareQuote, tile: 'var(--bv-brand)',
    title: 'Topic of the day', minutes: '1–2 min',
    desc: 'A fresh prompt every day. Practise structuring an answer under light pressure.',
    gets: ['Score with a likely range', 'Pace, fillers and pauses', 'Saved to your progress'],
    cta: 'Start speaking',
  },
  {
    id: 'journal', href: '/daily-practice/day-summary', icon: BookOpenText, tile: 'var(--bv-daily)',
    title: 'Day summary', minutes: '1–2 min',
    desc: 'A spoken journal. Reflect out loud on your day to build natural, expressive speech.',
    gets: ['Low-pressure, no wrong answers', 'Pace, fillers and pauses', 'Counts toward your streak'],
    cta: 'Start journal',
  },
  {
    id: 'call', href: '/daily-practice/ai-conversation', icon: PhoneCall, tile: 'var(--bv-peer)',
    title: 'Call with AI', minutes: '3–5 min', preview: true,
    desc: 'A back-and-forth conversation to build spontaneity. Live voice replies are still in development.',
    gets: ['Free-flowing conversation', 'Practise quick responses'],
    cta: 'Try the preview',
  },
];

export default function DailyPracticeHub() {
  const { user } = useAuth();
  const [topic] = useState(() => topicOfTheDay());
  const done = practisedToday(user?.streak);

  return (
    <div className="bv-page">
      <header>
        <h1 className="bv-h1">Daily practice</h1>
        <p className="bv-sub" style={{ marginTop: 6 }}>
          {done ? 'Today’s practice is done and your streak is safe. Extra rounds still earn XP.' : 'A few minutes of speaking a day builds fluency faster than long, rare sessions.'}
        </p>
      </header>

      <section className={styles.today} aria-labelledby="today-h">
        <div>
          <span id="today-h" className="bv-eyebrow">Today&apos;s topic · {topic.kind}</span>
          <p className={styles.todayPrompt}>{topic.prompt}</p>
          <span className={styles.meta}><Clock size={13} aria-hidden="true" /> About 1 minute</span>
        </div>
        <Link href="/daily-practice/topic-practice" className="bv-btn bv-btn--primary bv-btn--lg">Answer it <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>

      <div className="bv-grid bv-grid--3">
        {MODES.map((m) => {
          const Icon = m.icon;
          return (
            <Link key={m.id} href={m.href} className="bv-card bv-card--link">
              <div className={styles.mode}>
                <div className={styles.modeHead}>
                  <span className="bv-icon-tile" style={{ '--tile': m.tile }}><Icon size={20} aria-hidden="true" /></span>
                  {m.preview ? <span className="bv-badge" data-tone="warning">Preview</span> : <span className="bv-badge">{m.minutes}</span>}
                </div>
                <div>
                  <h2 className={styles.modeTitle}>{m.title}</h2>
                  <p className={styles.modeDesc}>{m.desc}</p>
                </div>
                <ul className={styles.list}>
                  {m.gets.map((g) => <li key={g}><Check size={14} aria-hidden="true" />{g}</li>)}
                </ul>
                <div className={styles.modeFoot}>
                  <span className={styles.meta}><Clock size={13} aria-hidden="true" /> {m.minutes}</span>
                  <span className="bv-btn bv-btn--secondary bv-btn--sm">{m.cta} <ArrowRight size={14} aria-hidden="true" /></span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
