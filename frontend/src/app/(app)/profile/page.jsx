"use client";
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { Check, Settings } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Avatar } from '@/components/Avatar';
import { Scene } from '@/components/Scene';
import styles from './Profile.module.css';
import ResumeCard from './ResumeCard';
import { YourRoom } from './YourRoom';

// Every badge is computed from real progress. Locked ones show how close you are.
const BADGES = [
  { id: 'first', title: 'First words', desc: 'Finish your first session', value: (d) => d.totals.sessions, goal: 1 },
  { id: 'five', title: 'Warming up', desc: 'Finish 5 sessions', value: (d) => d.totals.sessions, goal: 5 },
  { id: 'twenty', title: 'Regular', desc: 'Finish 20 sessions', value: (d) => d.totals.sessions, goal: 20 },
  { id: 'streak3', title: 'On a roll', desc: 'Reach a 3-day streak', value: (d) => d.progress.bestStreak, goal: 3 },
  { id: 'streak7', title: 'Full week', desc: 'Reach a 7-day streak', value: (d) => d.progress.bestStreak, goal: 7 },
  { id: 'score80', title: 'Strong answer', desc: 'Score 80 or more', value: (d) => d.totals.bestScore ?? 0, goal: 80 },
  { id: 'level3', title: 'Level 3', desc: 'Earn 400 XP', value: (d) => d.progress.xp, goal: 400 },
  { id: 'minutes', title: 'Half hour', desc: 'Practise for 30 minutes in total', value: (d) => d.totals.minutes, goal: 30 },
];

const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** The totals, said the way a person would say them. */
function totalsStory({ totals, progress }) {
  if (!totals.sessions) return ['Nothing here yet.', 'Your first answer takes about one minute.'];
  const first = `${many(totals.sessions, 'session')}, ${many(totals.minutes, 'minute')} out loud${totals.averageScore == null ? '' : `, ${totals.averageScore} on average`}.`;
  const best = [totals.bestScore != null && `Your best score is ${totals.bestScore}`, progress.bestStreak > 1 && `your longest run is ${progress.bestStreak} days`].filter(Boolean).join(' and ');
  return [first, [best && `${best[0].toUpperCase()}${best.slice(1)}.`, `${progress.xp} XP in all.`].filter(Boolean).join(' ')];
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });

  useEffect(() => {
    let cancelled = false;
    api('/api/dashboard/summary')
      .then((data) => { if (!cancelled) setState({ status: 'ready', data, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ status: 'error', data: null, error: err instanceof ApiError ? err.message : 'Could not load your profile.' }); });
    return () => { cancelled = true; };
  }, []);

  const since = user?.createdAt ? new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null;
  const d = state.data;
  const [story, more] = d ? totalsStory(d) : [];
  const earned = d ? BADGES.filter((b) => b.value(d) >= b.goal).length : 0;

  return (
    <>
      <Scene room="shelf" short>
        <div className={styles.who}>
          <Avatar name={user?.name} size={104} className={`${styles.avatar} bv-popin`} />
          <div>
            <h1 className="bv-scene-title" data-long="true">{user?.name}</h1>
            <p className="bv-scene-sub">{[d && `Level ${d.progress.level}`, since && `since ${since}`].filter(Boolean).join(', ')}</p>
          </div>
        </div>
        <div className="bv-scene-actions">
          <Link href="/settings" className="bv-btn bv-btn--secondary"><Settings size={18} aria-hidden="true" /> Edit profile</Link>
        </div>
      </Scene>
      <div className="bv-page">
      <div className={styles.sheet}>
      {state.status === 'loading' && <div className="bv-skel" style={{ height: 84 }} aria-busy="true" aria-label="Loading stats" />}
      {state.status === 'error' && <p className="bv-alert bv-alert--error" role="alert">{state.error}</p>}
      {d && <section className={styles.story}><h2>{story}</h2><p>{more}</p></section>}

      <YourRoom best={d?.progress.bestStreak} />

      <div className={styles.halves}>
      {d && (
        <section className="bv-card" aria-labelledby="badges-h">
          <div className="bv-card-head">
            <h2 id="badges-h" className="bv-h2">Achievements</h2>
            <span className="bv-caption bv-num">{earned} of {BADGES.length} earned</span>
          </div>
          <ul className={styles.badges}>
            {BADGES.map((b) => {
              const v = b.value(d);
              const locked = v < b.goal;
              return (
                <li key={b.id} data-locked={locked}>
                  <span className={styles.mark} aria-hidden="true">{!locked && <Check size={18} strokeWidth={2.75} />}</span>
                  <span><b>{b.title}</b>{b.desc}</span>
                  {locked ? <small className="bv-num">{Math.min(v, b.goal)} of {b.goal}</small> : <span className="sr-only">Earned</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className={styles.side}>
      <ResumeCard />

      <section className="bv-card" aria-labelledby="history-h">
        <div className="bv-card-head">
          <h2 id="history-h" className="bv-h2">Recent sessions</h2>
          <Link href="/dashboard" className="bv-btn bv-btn--ghost bv-btn--sm">View all</Link>
        </div>
        {!d || d.recent.length === 0 ? (
          <p className="bv-sub">{d ? 'No sessions yet.' : ''}</p>
        ) : (
          <ul className={styles.history}>
            {d.recent.map((s) => {
              const coding = s.kind === 'coding';
              return (
                <li key={`${s.kind || 'session'}-${s.id}`}>
                  <Link href={coding ? `/report?coding=${s.id}` : `/report?id=${s.id}`}>
                    <span>{coding ? 'Coding round' : s.topic || 'Practice'} <span className="bv-caption">{new Date(s.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span></span>
                    <span className="bv-num">{coding ? `${s.solved} of ${s.total} solved` : s.score ?? '-'}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>
      </div>
      </div>
      </div>
    </>
  );
}
