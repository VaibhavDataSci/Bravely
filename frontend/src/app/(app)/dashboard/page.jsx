"use client";
import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, CalendarDays, ChevronRight, Clock, Flame, Mic, Sparkles, Target, Trophy, Users } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { MODE_LABELS, PART_LABELS } from '@/lib/scoreNotice';
import styles from './Dashboard.module.css';

const FOCUS_TIPS = {
  pace: 'Aim for 120 to 160 words a minute. Pause briefly after each key point.',
  fillers: 'Swap "um" and "like" for a short silent pause.',
  vocabulary: 'Replace general words with specific, concrete ones.',
  pauses: 'Long gaps break the flow. Plan your first sentence before you start.',
  structure: 'Open with the point, give one example, close with the result.',
  relevance: 'Answer the question that was asked first, then add detail.',
};
const MODE_ICONS = { interview: Target, daily: Mic, discussion: Users, general: Mic };
const DAY_MS = 86400000;

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const shortDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

function ScoreChart({ points }) {
  const [hover, setHover] = useState(null);
  if (points.length < 2) {
    return (
      <div className="bv-empty">
        <span className="bv-icon-tile"><BarChart3 size={20} aria-hidden="true" /></span>
        Practise on two different days and your score trend appears here.
      </div>
    );
  }
  const W = 640, H = 220, L = 30, R = 12, T = 12, B = 26;
  const x = (i) => L + (i * (W - L - R)) / (points.length - 1);
  const y = (s) => T + (1 - s / 100) * (H - T - B);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
  const hasBand = points.every((p) => p.low != null && p.high != null);
  const band = hasBand
    ? `M${points.map((p, i) => `${x(i).toFixed(1)},${y(p.high).toFixed(1)}`).join(' L')} L${[...points].reverse().map((p, j) => `${x(points.length - 1 - j).toFixed(1)},${y(p.low).toFixed(1)}`).join(' L')} Z`
    : null;
  const step = (W - L - R) / (points.length - 1);
  const h = hover != null ? points[hover] : null;

  return (
    <div className={styles.chartWrap}>
      <svg className={styles.chart} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`Average score by day. ${points.map((p) => `${shortDate(p.day)}: ${p.score}`).join(', ')}.`}>
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line className={styles.grid} x1={L} x2={W - R} y1={y(g)} y2={y(g)} />
            <text className={styles.tick} x={L - 8} y={y(g) + 4} textAnchor="end">{g}</text>
          </g>
        ))}
        {band && <path className={styles.band} d={band} />}
        <path className={styles.line} d={line} vectorEffect="non-scaling-stroke" />
        {h && <line className={styles.cross} x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} vectorEffect="non-scaling-stroke" />}
        {points.map((p, i) => (
          <circle key={p.day} className={`${styles.dot} ${hover === i ? styles.dotActive : ''}`} cx={x(i)} cy={y(p.score)} r={hover === i ? 4.5 : 3} vectorEffect="non-scaling-stroke" />
        ))}
        <text className={styles.tick} x={L} y={H - 6}>{shortDate(points[0].day)}</text>
        <text className={styles.tick} x={W - R} y={H - 6} textAnchor="end">{shortDate(points.at(-1).day)}</text>
        {points.map((p, i) => (
          <rect key={`hit-${p.day}`} className={styles.hit} x={x(i) - step / 2} y={0} width={step} height={H}
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        ))}
      </svg>
      {h && (
        <div className={`${styles.tooltip} ${y(h.score) / H < 0.35 ? styles.tooltipBelow : ''}`} style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%`, top: `${(y(h.score) / H) * 100}%` }}>
          <strong>{h.score}</strong>
          {shortDate(h.day)}{h.low != null ? ` · range ${h.low}–${h.high}` : ''} · {plural(h.sessions, 'session')}
        </div>
      )}
    </div>
  );
}

function Heatmap({ activity }) {
  // 12 weeks, columns are weeks starting Monday, newest on the right.
  const cells = useMemo(() => {
    const counts = new Map(activity.map((a) => [a.day, a.sessions]));
    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const weekday = (new Date(todayUtc).getUTCDay() + 6) % 7;
    const start = todayUtc - (11 * 7 + weekday) * DAY_MS;
    return Array.from({ length: 84 }, (_, i) => {
      const t = start + i * DAY_MS;
      const day = new Date(t).toISOString().slice(0, 10);
      const n = counts.get(day) || 0;
      return { day, n, future: t > todayUtc, level: n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : 3 };
    });
  }, [activity]);
  const activeDays = cells.filter((c) => c.n > 0).length;

  return (
    <div>
      <div className={styles.heat} role="img" aria-label={`Practised on ${plural(activeDays, 'day')} in the last 12 weeks.`}>
        {cells.map((c) => (
          <span key={c.day} className={styles.cell} data-level={c.level} data-future={c.future}
            title={c.future ? undefined : `${shortDate(c.day)}: ${c.n ? plural(c.n, 'session') : 'no practice'}`} />
        ))}
      </div>
      <div className={styles.heatFoot}>
        <span>{plural(activeDays, 'active day')} in 12 weeks</span>
        <span className={styles.heatScale} aria-hidden="true">Less
          {[0, 1, 2, 3].map((l) => <span key={l} className={styles.cell} data-level={l} />)} More
        </span>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="bv-page" aria-busy="true" aria-label="Loading dashboard">
      <div className="bv-skel" style={{ height: 64, maxWidth: 420 }} />
      <div className="bv-skel" style={{ height: 96 }} />
      <div className="bv-grid bv-grid--4">{[0, 1, 2, 3].map((i) => <div key={i} className="bv-skel" style={{ height: 120 }} />)}</div>
      <div className="bv-grid bv-grid--2-1"><div className="bv-skel" style={{ height: 300 }} /><div className="bv-skel" style={{ height: 300 }} /></div>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api('/api/dashboard/summary')
      .then((data) => { if (!cancelled) setState({ status: 'ready', data, error: null }); })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', data: null, error: err instanceof ApiError ? err.message : 'Could not load your dashboard.' });
      });
    return () => { cancelled = true; };
  }, [attempt]);

  const retry = () => { setState({ status: 'loading', data: null, error: null }); setAttempt((n) => n + 1); };

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') {
    return (
      <div className="bv-page bv-page--narrow">
        <div className="bv-card bv-empty" role="alert">
          <h1 className="bv-h2">We couldn&apos;t load your dashboard</h1>
          <p>{state.error}</p>
          <button type="button" className="bv-btn bv-btn--primary" onClick={retry}>Try again</button>
        </div>
      </div>
    );
  }

  const { progress, totals, trend, recent, focus, activity = [], lastDelta } = state.data;
  const name = (state.data.user?.name || user?.name || '').split(' ')[0];
  const empty = totals.sessions === 0;
  const weakest = focus?.weakest;

  return (
    <div className="bv-page">
      <header className={styles.hero}>
        <div>
          <h1 className="bv-h1">{greeting()}{name ? `, ${name}` : ''}</h1>
          <p className="bv-sub" style={{ marginTop: 6 }}>
            {empty ? 'Your first session takes about two minutes.'
              : progress.streak > 0 ? `You're on a ${progress.streak}-day streak.` : 'Start a new streak with one short session today.'}
          </p>
        </div>
        <div className={styles.heroActions}>
          <Link href="/daily-practice" className="bv-btn bv-btn--secondary"><Mic size={16} aria-hidden="true" /> Daily practice</Link>
          <Link href="/solo-select" className="bv-btn bv-btn--primary"><Target size={16} aria-hidden="true" /> Start interview</Link>
        </div>
      </header>

      <section className={styles.next} aria-label="Recommended next step">
        <span className="bv-icon-tile" style={{ width: 48, height: 48, borderRadius: 12 }}><Sparkles size={22} aria-hidden="true" /></span>
        <div className={styles.nextBody}>
          <span className="bv-eyebrow">Recommended next</span>
          <p className={styles.nextTitle}>
            {weakest ? `Work on ${(PART_LABELS[weakest.part] || weakest.part).toLowerCase()}` : 'Record your first answer'}
          </p>
          <p className="bv-sub">
            {weakest ? `${FOCUS_TIPS[weakest.part] || ''} It averages ${weakest.score}, your lowest area so far.`
              : 'Answer one interview question out loud. You get a score with a likely range and two things to try next.'}
          </p>
        </div>
        <Link href={weakest ? '/daily-practice' : '/solo-select'} className="bv-btn bv-btn--primary">
          {weakest ? 'Practise now' : 'Start your first session'} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </section>

      <div className="bv-grid bv-grid--4">
        <div className={`bv-card ${styles.stat}`}>
          <div className={styles.statTop}><span className={styles.statLabel}>Streak</span><Flame size={18} aria-hidden="true" style={{ color: 'var(--bv-warning)' }} /></div>
          <div className={styles.statValue}>{progress.streak}<small>{progress.streak === 1 ? 'day' : 'days'}</small></div>
          <div className={styles.statNote}><Trophy size={13} aria-hidden="true" /> Best {plural(progress.bestStreak, 'day')}</div>
        </div>
        <div className={`bv-card ${styles.stat}`}>
          <div className={styles.statTop}><span className={styles.statLabel}>Level {progress.level}</span><Sparkles size={18} aria-hidden="true" style={{ color: 'var(--bv-brand)' }} /></div>
          <div className={styles.statValue}>{progress.xp}<small>XP</small></div>
          <div className="bv-progress" role="progressbar" aria-label={`XP toward level ${progress.level + 1}`} aria-valuenow={progress.xpIntoLevel} aria-valuemin={0} aria-valuemax={progress.xpForNext}>
            <span style={{ width: `${(progress.xpIntoLevel / progress.xpForNext) * 100}%` }} />
          </div>
          <div className={styles.statNote}>{progress.xpForNext - progress.xpIntoLevel} XP to level {progress.level + 1}</div>
        </div>
        <div className={`bv-card ${styles.stat}`}>
          <div className={styles.statTop}><span className={styles.statLabel}>Sessions</span><CalendarDays size={18} aria-hidden="true" style={{ color: 'var(--bv-t3)' }} /></div>
          <div className={styles.statValue}>{totals.sessions}</div>
          <div className={styles.statNote}><Clock size={13} aria-hidden="true" /> {totals.minutes} min practised</div>
        </div>
        <div className={`bv-card ${styles.stat}`}>
          <div className={styles.statTop}><span className={styles.statLabel}>Average score</span><BarChart3 size={18} aria-hidden="true" style={{ color: 'var(--bv-t3)' }} /></div>
          <div className={styles.statValue}>{totals.averageScore ?? '—'}</div>
          <div className={styles.statNote}>
            {lastDelta == null ? (totals.bestScore != null ? `Best ${totals.bestScore}` : 'No scored sessions yet')
              : lastDelta >= 0
                ? <span className={styles.up}><ArrowUpRight size={13} aria-hidden="true" /> +{lastDelta} since last session</span>
                : <span className={styles.down}><ArrowDownRight size={13} aria-hidden="true" /> {lastDelta} since last session</span>}
          </div>
        </div>
      </div>

      <div className="bv-grid bv-grid--2-1">
        <section className="bv-card" aria-labelledby="trend-h">
          <div className="bv-card-head">
            <h2 id="trend-h" className="bv-h2">Score trend</h2>
            <span className={styles.legend}>
              <span><span className={styles.legendSwatch} style={{ background: 'var(--bv-brand)', height: 2 }} />Daily average</span>
              <span><span className={styles.legendSwatch} style={{ background: 'color-mix(in srgb, var(--bv-brand) 20%, transparent)' }} />Likely range</span>
            </span>
          </div>
          <ScoreChart points={trend} />
        </section>
        <section className="bv-card" aria-labelledby="activity-h">
          <div className="bv-card-head"><h2 id="activity-h" className="bv-h2">Practice activity</h2></div>
          <Heatmap activity={activity} />
        </section>
      </div>

      <section className="bv-card" aria-labelledby="recent-h">
        <div className="bv-card-head">
          <h2 id="recent-h" className="bv-h2">Recent sessions</h2>
          {focus?.strongest && <span className="bv-badge" data-tone="success">Strongest: {PART_LABELS[focus.strongest.part] || focus.strongest.part}</span>}
        </div>
        {recent.length === 0 ? (
          <div className="bv-empty">
            <span className="bv-icon-tile"><Mic size={20} aria-hidden="true" /></span>
            No sessions yet. Your practice history will be listed here.
            <Link href="/solo-select" className="bv-btn bv-btn--secondary bv-btn--sm">Start a 2-minute session</Link>
          </div>
        ) : (
          <div className={styles.rows}>
            {recent.map((s) => {
              const Icon = MODE_ICONS[s.mode] || Mic;
              const mins = s.durationSec ? Math.max(1, Math.round(s.durationSec / 60)) : null;
              return (
                <Link key={s.id} href={`/report?id=${s.id}`} className={styles.row}>
                  <span className="bv-icon-tile" style={{ width: 36, height: 36, borderRadius: 9 }}><Icon size={17} aria-hidden="true" /></span>
                  <span className={styles.rowMain}>
                    <span className={styles.rowTitle} style={{ display: 'block' }}>{MODE_LABELS[s.mode] || 'Practice'}{s.topic ? ` · ${s.topic}` : ''}</span>
                    <span className={styles.rowMeta} style={{ display: 'block' }}>
                      {new Date(s.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}{mins ? ` · ${mins} min` : ''}
                    </span>
                  </span>
                  <span className={styles.score}>{s.score ?? '—'}</span>
                  <ChevronRight size={16} className={styles.chev} aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <p className="bv-caption">Scores are practice estimates from automated speech-to-text and AI. They are not an exam or hiring assessment.</p>
    </div>
  );
}
