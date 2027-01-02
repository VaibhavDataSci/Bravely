"use client";
import Link from 'next/link';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Mic, Target } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { Doors } from '@/components/Doors';
import { useAuth } from '@/contexts/AuthContext';
import { Greeting } from '@/components/Greeting';
import { IntroOnce } from '@/components/intro/IntroOnce';
import { Scene } from '@/components/Scene';
import { MODE_LABELS } from '@/lib/scoreNotice';
import { PART_NEXT, PART_TIPS } from '@/lib/coaching';
import { chartRange, lastSevenDays, trendStory, whenWas } from '@/lib/dashboard';
import { setupLeftAt } from '@/lib/prefs';
import { nextForRoom, roomStage } from '@/lib/room';
import { topicOfTheDay } from '@/lib/topics';
import styles from './Dashboard.module.css';

const TOPIC_HREF = '/daily-practice/topic-practice';
// A part scoring this high is not worth calling a problem.
const GOOD_PART = 85;
const LATELY = 5;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const utc = (day) => new Date(`${day}T00:00:00Z`);
const shortDate = (day) => utc(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const weekday = (day, style) => utc(day).toLocaleDateString(undefined, { weekday: style, timeZone: 'UTC' });
const sessionTitle = (s) => (s.mode === 'interview' && s.topic ? `${s.topic} interview` : s.topic || MODE_LABELS[s.mode] || 'Practice');

function Week({ days }) {
  return (
    <ul className={styles.week} aria-label="Last seven days">
      {days.map((d, i) => (
        <li key={d.day} data-done={d.done} data-today={d.today}>
          <i aria-hidden="true">{d.done && <Check className="bv-popin" style={{ '--i': i, '--d': '260ms' }} size={17} strokeWidth={2.5} />}</i>
          <span aria-hidden="true">{weekday(d.day, 'short')}</span>
          <span className="sr-only">{d.today ? 'Today' : weekday(d.day, 'long')}: {d.done ? 'practised' : 'no practice'}</span>
        </li>
      ))}
    </ul>
  );
}

const L = 4, R = 20, T = 44, B = 40;

function ScoreChart({ points }) {
  const box = useRef(null);
  const [{ width, height: H }, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) }));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const [floor, top] = chartRange(points);
  const first = utc(points[0].day).getTime();
  const span = utc(points.at(-1).day).getTime() - first;
  const x = (p) => L + ((utc(p.day).getTime() - first) / span) * (width - L - R);
  const y = (score) => T + ((top - score) / (top - floor)) * (H - T - B);
  const at = (p, score) => `${x(p).toFixed(1)},${y(score).toFixed(1)}`;
  const last = points.at(-1);
  const shown = active == null ? null : points[active];

  const point = (e) => {
    const px = e.clientX - box.current.getBoundingClientRect().left;
    let near = 0;
    points.forEach((p, i) => { if (Math.abs(x(p) - px) < Math.abs(x(points[near]) - px)) near = i; });
    setActive(near);
  };

  return (
    <div ref={box} className={styles.chart} onPointerMove={point} onPointerDown={point} onPointerLeave={() => setActive(null)}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`Score by day. ${points.map((p) => `${shortDate(p.day)}: ${p.score}`).join(', ')}.`}>
          <line className={styles.base} x1={0} x2={width} y1={H - B + 10} y2={H - B + 10} />
          <path className={`${styles.line} bv-draw`} pathLength={1} style={{ '--d': '300ms' }} d={`M${points.map((p) => at(p, p.score)).join('L')}`} />
          {shown && <line className={styles.cross} x1={x(shown)} x2={x(shown)} y1={T} y2={H - B + 10} />}
          <circle className={`${styles.dot} bv-popin`} style={{ '--d': '1250ms', transformBox: 'fill-box', transformOrigin: 'center' }} cx={x(shown || last)} cy={y((shown || last).score)} r={6.5} />
          {!shown && <text className={styles.firstScore} x={L} y={y(points[0].score) - 18}>{points[0].score}</text>}
          {!shown && <text className={`${styles.lastScore} bv-fadein`} style={{ '--d': '1300ms' }} x={x(last)} y={y(last.score) - 20} textAnchor="middle">{last.score}</text>}
          <text x={0} y={H - 6}>{shortDate(points[0].day)}</text>
          <text x={width} y={H - 6} textAnchor="end">{shortDate(last.day)}</text>
        </svg>
      )}
      {shown && (
        <p className={styles.tip} style={{ left: Math.min(width - 92, Math.max(92, x(shown))) }}>
          <b>{shown.score}</b> on {shortDate(shown.day)}{shown.low != null && <span>Likely {shown.low} to {shown.high}</span>}
        </p>
      )}
    </div>
  );
}

function Loading() {
  return (
    <div className={`bv-page ${styles.page}`} role="status" aria-label="Loading dashboard">
      <div className="bv-skel" style={{ height: 58, maxWidth: 380 }} />
      <div className="bv-skel" style={{ height: 190, marginTop: 26 }} />
      <div className="bv-skel" style={{ height: 420, borderRadius: 6, marginTop: 26 }} />
    </div>
  );
}

const FIRST_STEPS = [
  { href: '/solo-select', look: 'pair', title: 'Practice interview', desc: 'Talk with an AI interviewer', minutes: '30 to 90 min' },
  { href: '/peer-practice', look: 'peer', title: 'Practise with someone', desc: 'A live video interview', minutes: 'You choose' },
  { href: '/coding', look: 'code', title: 'Coding round', desc: 'Solve and explain it', minutes: 'Up to 45 min' },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const [setupLeft] = useState(() => Boolean(setupLeftAt(user)));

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
      <div className={`bv-page ${styles.page}`} role="alert">
        <h1 className={styles.title}>We couldn’t load your dashboard</h1>
        <p className={styles.sub}>{state.error}</p>
        <div style={{ marginTop: 20 }}><button type="button" className="bv-btn bv-btn--primary" onClick={retry}>Try again</button></div>
      </div>
    );
  }

  const { progress, totals, trend, recent, focus, activity } = state.data;
  const isNew = totals.sessions + (totals.codingRounds ?? 0) === 0;
  const week = lastSevenDays(activity);
  const today = week.at(-1).done;
  const weakest = focus?.weakest;
  const topic = topicOfTheDay().prompt;
  const next = nextForRoom(progress.bestStreak);
  const story = trendStory(trend);
  const fix = weakest && weakest.score < GOOD_PART && PART_NEXT[weakest.part];
  const soFar = [
    plural(totals.sessions, 'session'),
    `${plural(totals.minutes, 'minute')} spoken`,
    totals.bestScore != null && `best score ${totals.bestScore}`,
    progress.bestStreak > 1 && `longest run ${progress.bestStreak} days`,
  ].filter(Boolean).join(', ');

  return (
    <>
      {isNew && <IntroOnce />}
      <Scene room={`own${roomStage(progress.bestStreak)}`} className={styles.scene}>
        <h1 className="bv-scene-kicker">
          <Greeting name={user?.name} done={today} className={styles.hello} />
          <span className={styles.streakLine}>
            {isNew ? 'Your first answer takes about one minute'
              : progress.streak > 1 ? `${progress.streak} days in a row${today ? '' : ', and one answer keeps it going'}`
                : today ? 'You’ve practised today' : 'One answer takes about one minute'}
          </span>
        </h1>
        <h2 className="bv-scene-title" data-long={topic.length > 64}>{topic}</h2>
        <div className="bv-scene-actions">
          <Link href={TOPIC_HREF} className="bv-btn bv-btn--primary"><Mic size={19} aria-hidden="true" />{isNew ? 'Record your first answer' : 'Answer today’s topic'}</Link>
          {!isNew && <Link href="/solo-select" className="bv-btn bv-btn--secondary"><Target size={19} aria-hidden="true" />Start an interview</Link>}
          {setupLeft && <Link href="/onboarding" className={`bv-btn ${isNew ? 'bv-btn--secondary' : 'bv-btn--ghost'}`}>Finish setup</Link>}
        </div>
        {!isNew && (
          <div className={styles.run}>
            <Week days={week} />
            {next && <p>Day {next.days} adds {next.item.toLowerCase()}</p>}
          </div>
        )}
      </Scene>
      <div className={`bv-page ${styles.page}`}>

      {isNew ? (
        <>
          <Doors items={FIRST_STEPS} label="Other ways to start" />
          <p className={styles.sub} style={{ marginTop: 22 }}>Your scores and streak will show here after your first answer.</p>
        </>
      ) : (
        <>
          <article className={styles.sheet} aria-label="Your progress">
            <section className={styles.words}>
              <p className={styles.kicker}>{story ? story.label : 'So far'}</p>
              <h2>{story ? story.text : 'Nothing scored yet.'}{fix && <span> {fix}</span>}</h2>
              {trend.length > 1 ? <ScoreChart points={trend} /> : (
                <p className={styles.soon}>{story ? 'Practise on one more day and a line starts here.' : 'Answer today’s topic to get your first score.'}</p>
              )}
              {fix && <p className={styles.tipLine}>{PART_TIPS[weakest.part]} <Link href="/daily-practice">Practise it <ArrowRight size={17} aria-hidden="true" /></Link></p>}
              <p className={styles.soFar}>{soFar}</p>
            </section>
            <section className={styles.lately} aria-labelledby="lately-h">
              <h2 id="lately-h" className={styles.kicker}>Lately</h2>
              <ul>
                {recent.slice(0, LATELY).map((s) => {
                  const coding = s.kind === 'coding';
                  return (
                    <li key={s.id}>
                      <Link href={`/report?${coding ? 'coding' : 'id'}=${s.id}`}>
                        <span>{coding ? 'Coding round' : sessionTitle(s)}<small>{whenWas(s.createdAt)}</small></span>
                        <b>{coding ? <>{s.solved}/{s.total}<span className="sr-only"> solved</span></> : s.score != null ? <><span className="sr-only">Score </span>{s.score}</> : <small>No score</small>}</b>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Link href="/report" className={styles.all}>All reports <ArrowRight size={18} aria-hidden="true" /></Link>
            </section>
          </article>
          <p className={styles.note}>Scores are practice estimates from automated speech-to-text and AI. They are not an exam or hiring assessment.</p>
        </>
      )}
      </div>
    </>
  );
}
