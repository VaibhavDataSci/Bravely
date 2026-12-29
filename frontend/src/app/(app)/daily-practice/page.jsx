"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Mic } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Doors } from '@/components/Doors';
import { Scene } from '@/components/Scene';
import { api } from '@/lib/api';
import { dailyGoal, getPrefs, goalById } from '@/lib/prefs';
import { practisedToday } from '@/lib/progress';
import { topicOfTheDay } from '@/lib/topics';
import styles from './DailyPractice.module.css';

const MODES = [
  { href: '/daily-practice/topic-practice', look: 'stage', title: 'Topic of the day', minutes: '1 to 2 min', desc: 'One prompt, one score' },
  { href: '/daily-practice/day-summary', look: 'evening', title: 'Day summary', minutes: '1 to 2 min', desc: 'Talk about your day' },
  { href: '/daily-practice/ai-conversation', look: 'call', title: 'Call with AI', minutes: '3 to 5 min', desc: 'A chat by video or voice' },
];

export default function DailyPracticeHub() {
  const { user } = useAuth();
  const [topic] = useState(() => topicOfTheDay());
  const done = practisedToday(user?.streak);
  const goal = dailyGoal(user);
  const [spent, setSpent] = useState(null);
  useEffect(() => {
    if (!goal) return undefined;
    let gone = false;
    api('/api/daily/today').then(({ seconds }) => { if (!gone) setSpent(seconds / 60); }, () => { /* the page works without it */ });
    return () => { gone = true; };
  }, [goal]);
  // What fits the goal from setup comes first.
  const first = goalById(getPrefs(user).goal)?.start;
  const modes = [...MODES].sort((a, b) => (b.href === first) - (a.href === first));

  return (
    <>
      <Scene room="mic">
        <h1 className="bv-scene-kicker">Daily practice{done && ', done for today'}</h1>
        <h2 className="bv-scene-title" data-long={topic.prompt.length > 64}>{topic.prompt}</h2>
        <div className="bv-scene-actions">
          <Link href="/daily-practice/topic-practice" className="bv-btn bv-btn--primary"><Mic size={19} aria-hidden="true" /> {done ? 'Answer it again' : 'Answer it'}</Link>
        </div>
        {goal && spent !== null && (
          <div className={styles.today}>
            <p>{spent >= goal ? `${Math.floor(spent)} minutes today, goal reached` : spent > 0 && spent < 1 ? `Under a minute today, your goal is ${goal}` : `${Math.floor(spent)} of ${goal} minutes today`}</p>
            <span aria-hidden="true"><i style={{ '--part': Math.min(1, spent / goal) }} /></span>
          </div>
        )}
      </Scene>
      <div className="bv-page">
        <Doors items={modes} label="Ways to practise" />
      </div>
    </>
  );
}
