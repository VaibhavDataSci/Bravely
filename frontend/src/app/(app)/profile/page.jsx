"use client";
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { CalendarCheck, FileText, Flame, Lock, Mic, Repeat, Settings, Sparkles, Star, Timer, Trophy } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import styles from './Profile.module.css';

// Every badge is computed from real progress. Locked ones show how close you are.
const BADGES = [
  { id: 'first', icon: Mic, title: 'First words', desc: 'Finish your first session', value: (d) => d.totals.sessions, goal: 1 },
  { id: 'five', icon: Repeat, title: 'Warming up', desc: 'Finish 5 sessions', value: (d) => d.totals.sessions, goal: 5 },
  { id: 'twenty', icon: CalendarCheck, title: 'Regular', desc: 'Finish 20 sessions', value: (d) => d.totals.sessions, goal: 20 },
  { id: 'streak3', icon: Flame, title: 'On a roll', desc: 'Reach a 3-day streak', value: (d) => d.progress.bestStreak, goal: 3 },
  { id: 'streak7', icon: Flame, title: 'Full week', desc: 'Reach a 7-day streak', value: (d) => d.progress.bestStreak, goal: 7 },
  { id: 'score80', icon: Star, title: 'Strong answer', desc: 'Score 80 or more', value: (d) => d.totals.bestScore ?? 0, goal: 80 },
  { id: 'level3', icon: Sparkles, title: 'Level 3', desc: 'Earn 400 XP', value: (d) => d.progress.xp, goal: 400 },
  { id: 'minutes', icon: Timer, title: 'Half hour', desc: 'Practise for 30 minutes in total', value: (d) => d.totals.minutes, goal: 30 },
];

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
  const earned = d ? BADGES.filter((b) => b.value(d) >= b.goal).length : 0;

  return (
    <div className="bv-page">
      <header className={styles.hero}>
        <span className={styles.avatar} aria-hidden="true">{(user?.name || '?').charAt(0).toUpperCase()}</span>
        <div className={styles.heroMain}>
          <h1 className="bv-h1">{user?.name}</h1>
          <p className="bv-sub">{user?.email}</p>
          <div className={styles.meta}>
            <span className="bv-badge" style={{ textTransform: 'capitalize' }}>{user?.plan || 'free'} plan</span>
            {since && <span className="bv-badge">Member since {since}</span>}
            {d && <span className="bv-badge" data-tone="brand"><Sparkles size={12} aria-hidden="true" /> Level {d.progress.level}</span>}
          </div>
        </div>
        <Link href="/settings" className="bv-btn bv-btn--secondary"><Settings size={16} aria-hidden="true" /> Edit profile</Link>
      </header>

      {state.status === 'loading' && <div className="bv-skel" style={{ height: 84 }} aria-busy="true" aria-label="Loading stats" />}
      {state.status === 'error' && <p className="bv-alert bv-alert--error" role="alert">{state.error}</p>}
      {d && (
        <div className={styles.stats}>
          <div className={styles.stat}><b>{d.totals.sessions}</b><span>Sessions</span></div>
          <div className={styles.stat}><b>{d.totals.minutes}</b><span>Minutes practised</span></div>
          <div className={styles.stat}><b>{d.totals.averageScore ?? '—'}</b><span>Average score</span></div>
          <div className={styles.stat}><b>{d.totals.bestScore ?? '—'}</b><span>Best score</span></div>
          <div className={styles.stat}><b>{d.progress.bestStreak}</b><span>Best streak (days)</span></div>
          <div className={styles.stat}><b>{d.progress.xp}</b><span>Total XP</span></div>
        </div>
      )}

      {d && (
        <section className="bv-card" aria-labelledby="badges-h">
          <div className="bv-card-head">
            <h2 id="badges-h" className="bv-h2">Achievements</h2>
            <span className="bv-caption bv-num">{earned} of {BADGES.length} earned</span>
          </div>
          <div className={styles.badges}>
            {BADGES.map((b) => {
              const Icon = b.icon;
              const v = b.value(d);
              const locked = v < b.goal;
              return (
                <div key={b.id} className={styles.badge} data-locked={locked}>
                  <span className={styles.medal} aria-hidden="true">{locked ? <Lock size={16} /> : <Icon size={18} />}</span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{b.title}</strong>
                    <span>{locked ? `${b.desc} · ${Math.min(v, b.goal)}/${b.goal}` : b.desc}</span>
                    {locked && <div className={styles.mini} aria-hidden="true"><i style={{ width: `${Math.min(100, (v / b.goal) * 100)}%` }} /></div>}
                  </div>
                  <span className="sr-only">{locked ? 'Locked' : 'Earned'}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="bv-grid bv-grid--2-1">
        <section className="bv-card" aria-labelledby="history-h">
          <div className="bv-card-head">
            <h2 id="history-h" className="bv-h2">Recent sessions</h2>
            <Link href="/dashboard" className="bv-btn bv-btn--ghost bv-btn--sm">View all</Link>
          </div>
          {!d || d.recent.length === 0 ? (
            <p className="bv-sub">{d ? 'No sessions yet.' : ''}</p>
          ) : (
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column' }}>
              {d.recent.map((s) => (
                <li key={s.id} style={{ borderTop: '1px solid var(--bv-border-subtle)' }}>
                  <Link href={`/report?id=${s.id}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '12px 0', color: 'inherit', textDecoration: 'none', fontSize: 14 }}>
                    <span>{s.topic || 'Practice'} <span className="bv-caption">· {new Date(s.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span></span>
                    <span className="bv-num" style={{ fontWeight: 600 }}>{s.score ?? '—'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="bv-card" aria-labelledby="resume-h">
          <span className="bv-icon-tile" style={{ marginBottom: 12 }}><FileText size={20} aria-hidden="true" /></span>
          <h2 id="resume-h" className="bv-h2">Resume-based questions</h2>
          <p className="bv-sub" style={{ marginTop: 4 }}>Soon you&apos;ll be able to add your resume so the AI interviewer asks about your own projects and experience.</p>
          <span className="bv-badge" data-tone="warning" style={{ marginTop: 12 }}><Trophy size={12} aria-hidden="true" /> Coming soon</span>
        </section>
      </div>
    </div>
  );
}
