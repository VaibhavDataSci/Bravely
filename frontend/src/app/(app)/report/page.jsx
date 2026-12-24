"use client";
import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Calendar, Check, Clock, FileText, Lightbulb, Minus, RotateCcw, Sparkles, ThumbsUp, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { MODE_LABELS, PART_LABELS, SCORE_NOTICE } from '@/lib/scoreNotice';
import { PART_PRAISE, PART_TIPS, markFillers } from '@/lib/coaching';
import { takeProgress } from '@/lib/celebrate';
import styles from './Report.module.css';

const CONFIDENCE_TEXT = {
  good: 'Higher confidence: enough speech and a checked AI judgement.',
  fair: 'Medium confidence: treat the score as a rough guide.',
  low: 'Low confidence: short or partly unchecked, so treat it as a rough guide.',
  none: 'Not scored.',
};
const BAND_VERDICT = {
  Strong: 'A strong answer. Keep this shape and polish the details.',
  Solid: 'A solid answer with a clear next step to make it stronger.',
  Developing: 'A good start. One focused change will lift this a lot.',
  'Needs practice': 'Early days. Short, regular practice will move this quickly.',
};

function ScoreRing({ score, range }) {
  const r = 70;
  const C = 2 * Math.PI * r;
  const val = score == null ? 0 : score / 100;
  const lo = range ? range[0] / 100 : 0;
  const hi = range ? range[1] / 100 : 0;
  return (
    <div className={styles.ring}>
      <svg viewBox="0 0 168 168" aria-hidden="true">
        <circle className={styles.ringTrack} cx="84" cy="84" r={r} />
        {range && <circle className={styles.ringRange} cx="84" cy="84" r={r} strokeDasharray={`${(hi - lo) * C} ${C}`} strokeDashoffset={-lo * C} />}
        <circle className={styles.ringValue} cx="84" cy="84" r={r} strokeDasharray={`${val * C} ${C}`} />
      </svg>
      <div className={styles.ringText}>
        <b>{score ?? '—'}</b>
        <span>{range ? `likely ${range[0]}–${range[1]}` : 'not scored'}</span>
      </div>
    </div>
  );
}

function PaceGauge({ wpm }) {
  const min = 80, max = 200;
  const pos = (v) => `${((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100}%`;
  return (
    <div>
      <div className={styles.gauge} role="img" aria-label={`Pace ${wpm} words per minute. Comfortable range 120 to 160.`}>
        <span className={styles.gaugeBand} style={{ left: pos(120), right: `calc(100% - ${pos(160)})` }} />
        <span className={styles.gaugeMark} style={{ left: pos(wpm) }}>{wpm}</span>
      </div>
      <div className={styles.gaugeScale} aria-hidden="true"><span>80</span><span>120</span><span>160</span><span>200 wpm</span></div>
    </div>
  );
}

export default function ReportPage() {
  const [state, setState] = useState({ status: 'loading', report: null, previous: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const [reward, setReward] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => setReward(takeProgress()), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    // /report?id=<uuid> opens a specific session; plain /report opens the latest one.
    const id = new URLSearchParams(window.location.search).get('id');
    const load = id ? api(`/api/sessions/${encodeURIComponent(id)}`).then(({ session }) => session) : api('/api/reports/latest').then(({ report }) => report);
    load
      .then(async (report) => {
        if (!report) { if (!cancelled) setState({ status: 'empty', report: null, previous: null, error: null }); return; }
        // The session just before this one, for a before/after comparison. Optional.
        let previous = null;
        try {
          const { items } = await api(`/api/sessions?limit=1&cursor=${encodeURIComponent(new Date(report.createdAt).toISOString())}`);
          previous = items[0] || null;
        } catch { /* comparison is optional */ }
        if (!cancelled) setState({ status: 'ready', report, previous, error: null });
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', report: null, previous: null, error: err instanceof ApiError ? err.message : 'Could not load your report.' });
      });
    return () => { cancelled = true; };
  }, [attempt]);

  const retry = () => { setState({ status: 'loading', report: null, previous: null, error: null }); setAttempt((n) => n + 1); };
  const segments = useMemo(() => (state.report ? markFillers(state.report.transcript) : []), [state.report]);

  if (state.status === 'loading') {
    return (
      <div className="bv-page" aria-busy="true" aria-label="Loading report">
        <div className="bv-skel" style={{ height: 56, maxWidth: 420 }} />
        <div className="bv-skel" style={{ height: 240 }} />
        <div className="bv-grid bv-grid--2-1"><div className="bv-skel" style={{ height: 160 }} /><div className="bv-skel" style={{ height: 160 }} /></div>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="bv-page bv-page--narrow">
        <div className="bv-card bv-empty" role="alert">
          <h1 className="bv-h2">We couldn&apos;t load this report</h1>
          <p>{state.error}</p>
          <button type="button" className="bv-btn bv-btn--primary" onClick={retry}>Try again</button>
        </div>
      </div>
    );
  }
  if (state.status === 'empty') {
    return (
      <div className="bv-page bv-page--narrow">
        <div className="bv-card bv-empty">
          <span className="bv-icon-tile"><FileText size={20} aria-hidden="true" /></span>
          <h1 className="bv-h2">No report yet</h1>
          <p>Finish a practice session and your scored report appears here.</p>
          <Link href="/solo-select" className="bv-btn bv-btn--primary">Start practising</Link>
        </div>
      </div>
    );
  }

  const { report, previous } = state;
  const { fluency, metrics, feedback } = report;
  const scored = fluency?.score != null;
  const parts = Object.entries(fluency?.parts || {}).filter(([, v]) => typeof v === 'number').sort((a, b) => b[1] - a[1]);
  const strongest = parts[0];
  const weakest = parts.length > 1 ? parts.at(-1) : null;
  const minutes = report.durationSec ? Math.max(1, Math.round(report.durationSec / 60)) : null;
  const delta = scored && previous?.score != null ? fluency.score - previous.score : null;
  const fillerCount = segments.filter((s) => s.kind === 'filler').length;

  const worked = feedback?.strengths?.length ? feedback.strengths : strongest ? [PART_PRAISE[strongest[0]]] : [];
  const fix = feedback?.improvement || (weakest ? PART_TIPS[weakest[0]] : null);

  return (
    <div className="bv-page" style={{ maxWidth: 980 }}>
      <div>
        <Link href="/dashboard" className="bv-btn bv-btn--ghost bv-btn--sm" style={{ paddingLeft: 0 }}><ArrowLeft size={14} aria-hidden="true" /> Dashboard</Link>
        <div className={styles.head} style={{ marginTop: 8 }}>
          <div>
            <span className="bv-eyebrow">{MODE_LABELS[report.mode] || 'Practice'} report</span>
            <h1 className="bv-h1" style={{ marginTop: 4 }}>{report.topic || 'Practice session'}</h1>
            <div className={styles.meta}>
              <span><Calendar size={13} aria-hidden="true" />{new Date(report.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
              {minutes && <span><Clock size={13} aria-hidden="true" />{minutes} min</span>}
              <span>{metrics?.wordCount ?? 0} words</span>
            </div>
          </div>
          <Link href="/solo-select" className="bv-btn bv-btn--primary"><RotateCcw size={16} aria-hidden="true" /> Practise again</Link>
        </div>
      </div>

      {reward && (
        <div className={styles.reward} role="status">
          <span className={styles.rewardXp}><Sparkles size={16} aria-hidden="true" /> +{reward.xpEarned} XP</span>
          <span>
            {reward.levelUp ? <strong>Level {reward.levelUp} reached. </strong> : null}
            {reward.streakMilestone ? <strong>{reward.streakMilestone}-day streak. </strong> : null}
            {!reward.levelUp && !reward.streakMilestone ? (reward.streak > 1 ? `Session saved. Your streak is ${reward.streak} days.` : 'Session saved to your progress.') : 'Keep it up.'}
          </span>
          <button type="button" className="bv-icon-btn" onClick={() => setReward(null)} aria-label="Dismiss"><X size={16} aria-hidden="true" /></button>
        </div>
      )}

      <section className={styles.hero} aria-label="Overall score">
        <div className={styles.scoreCol}>
          <ScoreRing score={fluency?.score ?? null} range={scored ? fluency.range : null} />
          <span className="bv-badge" data-tone="brand">{fluency?.band}</span>
        </div>
        <div className={styles.summary}>
          <div>
            <p className={styles.verdict}>{scored ? BAND_VERDICT[fluency.band] || fluency.band : fluency?.reason}</p>
            <p className="bv-sub" style={{ marginTop: 6 }}>
              {scored ? CONFIDENCE_TEXT[fluency.confidence] : 'Speak a little longer next time to get a score.'}
              {report.degraded && scored ? ' The AI judgement was unavailable, so structure and relevance are not included.' : ''}
            </p>
          </div>
          <div className={styles.tiles}>
            <div className={styles.tile}>
              <b>{delta == null ? '—' : delta > 0 ? `+${delta}` : delta}</b>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {delta == null ? 'First comparison next time' : <>{delta > 0 ? <ArrowUpRight size={12} aria-hidden="true" /> : delta < 0 ? <ArrowDownRight size={12} aria-hidden="true" /> : <Minus size={12} aria-hidden="true" />} vs previous session</>}
              </span>
            </div>
            <div className={styles.tile}><b>{metrics?.wpm ?? '—'}</b><span>Words per minute</span></div>
            <div className={styles.tile}><b>{metrics?.fillers?.counted ?? 0}+</b><span>Filler words (at least)</span></div>
          </div>
        </div>
      </section>

      {(worked.length > 0 || fix) && (
        <div className={styles.coach}>
          {worked.length > 0 && (
            <section className={`bv-card ${styles.coachCard}`}>
              <span className="bv-icon-tile" style={{ '--tile': 'var(--bv-success)' }}><ThumbsUp size={18} aria-hidden="true" /></span>
              <div>
                <h2>What worked</h2>
                {worked.length === 1 ? <p>{worked[0]}</p> : <ul>{worked.map((w) => <li key={w}>{w}</li>)}</ul>}
              </div>
            </section>
          )}
          {fix && (
            <section className={`bv-card ${styles.coachCard}`}>
              <span className="bv-icon-tile" style={{ '--tile': 'var(--bv-warning)' }}><Lightbulb size={18} aria-hidden="true" /></span>
              <div>
                <h2>Work on next{weakest && !feedback?.improvement ? `: ${(PART_LABELS[weakest[0]] || weakest[0]).toLowerCase()}` : ''}</h2>
                <p>{fix}</p>
              </div>
            </section>
          )}
        </div>
      )}

      <div className="bv-grid bv-grid--2-1">
        {parts.length > 0 && (
          <section className="bv-card" aria-labelledby="breakdown-h">
            <div className="bv-card-head"><h2 id="breakdown-h" className="bv-h2">Breakdown</h2></div>
            <div className={styles.parts}>
              {parts.map(([key, value]) => (
                <div key={key} className={styles.part} data-weak={weakest?.[0] === key}>
                  <span>{PART_LABELS[key] || key}</span>
                  <div className={styles.bar} role="progressbar" aria-label={PART_LABELS[key] || key} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
                    <span style={{ width: `${Math.round(value)}%` }} />
                  </div>
                  <b>{Math.round(value)}</b>
                </div>
              ))}
            </div>
          </section>
        )}
        <section className="bv-card" aria-labelledby="pace-h">
          <div className="bv-card-head"><h2 id="pace-h" className="bv-h2">Pace</h2><span className="bv-badge" data-tone={metrics?.pace === 'steady' ? 'success' : 'warning'} style={{ textTransform: 'capitalize' }}>{metrics?.pace || 'unknown'}</span></div>
          {metrics?.wpm ? <PaceGauge wpm={metrics.wpm} /> : <p className="bv-sub">Not measured for this session.</p>}
          <p className="bv-caption" style={{ marginTop: 14 }}>{metrics?.longPauses ?? 0} long pauses of 1.5 s or more.</p>
        </section>
      </div>

      <section className="bv-card" aria-labelledby="transcript-h">
        <div className="bv-card-head">
          <h2 id="transcript-h" className="bv-h2">Transcript</h2>
          <div className={styles.legend}>
            <span><mark className={styles.filler}>um</mark> filler ({fillerCount})</span>
            <span><span className={styles.soft}>like</span> often a filler</span>
          </div>
        </div>
        <p className={styles.transcript}>
          {segments.map((s, i) => (s.kind === 'filler'
            ? <mark key={i} className={styles.filler}>{s.text}</mark>
            : s.kind === 'soft' ? <span key={i} className={styles.soft}>{s.text}</span> : <React.Fragment key={i}>{s.text}</React.Fragment>))}
        </p>
      </section>

      {feedback?.star && (
        <section className="bv-card" aria-labelledby="star-h">
          <h2 id="star-h" className="bv-h2" style={{ marginBottom: 12 }}>Story structure</h2>
          <div className={styles.star}>
            {Object.entries(feedback.star).map(([k, on]) => (
              <span key={k} className="bv-badge" data-tone={on ? 'success' : undefined} style={{ textTransform: 'capitalize' }}>
                {on ? <Check size={12} aria-hidden="true" /> : <Minus size={12} aria-hidden="true" />} {k}<span className="sr-only">{on ? ' present' : ' missing'}</span>
              </span>
            ))}
          </div>
          {feedback.structureEvidence && <p className="bv-sub" style={{ marginTop: 12, fontStyle: 'italic' }}>&ldquo;{feedback.structureEvidence}&rdquo;</p>}
        </section>
      )}

      <p className={styles.notice}>{SCORE_NOTICE}</p>
    </div>
  );
}
