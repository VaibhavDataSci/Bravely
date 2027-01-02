"use client";
import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, Mic, RotateCcw } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { SCORE_NOTICE } from '@/lib/scoreNotice';
import { PACE_WORDS, PART_PRAISE, PART_TIPS } from '@/lib/coaching';
import { markAnswers, splitQuestions } from '@/lib/markAnswer';
import { takeProgress } from '@/lib/celebrate';
import { Scene } from '@/components/Scene';
import { CountUp } from '@/components/motion/CountUp';
import { WinMoment } from '@/components/play/WinMoment';
import { CodingReport } from './CodingReport';
import { Fact, spokenTime } from './Fact';
import { DeleteReport } from './DeleteReport';
import { MarkedAnswer } from './MarkedAnswer';
import { OnCamera } from './OnCamera';
import { Parts, partAnswers } from './Parts';
import styles from './Report.module.css';

const TONES = { warm: 'Warm', professional: 'Professional', casual: 'Casual', enthusiastic: 'Enthusiastic', neutral: 'Neutral', tense: 'Tense' };
const STAR = ['situation', 'task', 'action', 'result'];
export default function ReportPage() {
  const { user } = useAuth();
  const [state, setState] = useState({ status: 'loading', report: null, previous: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const [reward, setReward] = useState(null);
  const [celebrated, setCelebrated] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReward(takeProgress()), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    // /report?id=<uuid> opens a specific session; plain /report opens the latest one.
    const query = new URLSearchParams(window.location.search);
    const id = query.get('id');
    const coding = query.get('coding');
    if (coding) {
      api(`/api/coding/rounds/${encodeURIComponent(coding)}`)
        .then(({ round }) => { if (!cancelled) setState({ status: 'coding', report: round, previous: null, error: null }); })
        .catch((err) => { if (!cancelled) setState({ status: 'error', report: null, previous: null, error: err instanceof ApiError ? err.message : 'Could not load your report.' }); });
      return () => { cancelled = true; };
    }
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
  const answers = useMemo(() => {
    const texts = (state.report?.transcript || '').split('\n').filter(Boolean);
    const questions = splitQuestions(state.report?.question, texts.length);
    if (state.report?.sections) return partAnswers(state.report.sections, texts, questions).flat();
    return markAnswers(texts, state.report?.feedback?.notes).map((pieces, i) => ({ question: questions[i], pieces }));
  }, [state.report]);

  if (state.status === 'loading') {
    return (
      <div className="bv-page" aria-busy="true" aria-label="Loading report">
        <div className="bv-skel" style={{ height: 56, maxWidth: 420 }} />
        <div className="bv-skel" style={{ height: 480 }} />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <Scene room="easel" full role="alert">
        <Link href="/dashboard" className="bv-btn bv-btn--ghost bv-back"><ArrowLeft size={16} aria-hidden="true" /> Dashboard</Link>
        <h1 className="bv-scene-title">This report didn&apos;t open</h1>
        <p className="bv-scene-sub">{state.error}</p>
        <div className="bv-scene-actions">
          <button type="button" className="bv-btn bv-btn--primary" onClick={retry}><RotateCcw size={18} aria-hidden="true" /> Try again</button>
        </div>
      </Scene>
    );
  }
  if (state.status === 'empty') {
    return (
      <Scene room="easel" full>
        <h1 className="bv-scene-title">No report yet</h1>
        <p className="bv-scene-sub">Finish a practice session and your scored report appears here.</p>
        <div className="bv-scene-actions">
          <Link href="/solo-select" className="bv-btn bv-btn--primary">Start practising <ArrowRight size={18} aria-hidden="true" /></Link>
          <Link href="/daily-practice/topic-practice" className="bv-btn bv-btn--secondary"><Mic size={18} aria-hidden="true" /> One quick answer</Link>
        </div>
      </Scene>
    );
  }

  if (state.status === 'coding') return <CodingReport round={state.report} />;

  const { report, previous } = state;
  const { fluency, metrics, feedback } = report;
  const scored = fluency?.score != null;
  const parts = fluency?.parts || {};
  const ranked = Object.entries(parts).filter(([, v]) => typeof v === 'number').sort((a, b) => b[1] - a[1]);
  const delta = scored && previous?.score != null ? fluency.score - previous.score : null;
  // Sessions saved before pauses were carried over always show 0 with no steadiness, so 0 there means nothing.
  const pausesKnown = metrics?.longPauses != null && fluency?.steadiness !== undefined;
  const fillers = metrics?.fillers?.counted ?? 0;
  const missing = report.mode === 'interview' && feedback?.star ? STAR.filter((k) => !feedback.star[k]) : null;

  const next = feedback?.improvement || (ranked.length > 1 ? PART_TIPS[ranked.at(-1)[0]] : null) || fluency?.reason;
  const noted = answers.some((a) => a.pieces.some((p) => p.good));
  const worked = noted ? [] : feedback ? feedback.strengths || [] : ranked.length ? [PART_PRAISE[ranked[0][0]]] : [];
  const round = (v) => Math.round(v);

  return (
    <>
      <Scene room="easel" short className={styles.scene}>
        <Link href="/dashboard" className="bv-btn bv-btn--ghost bv-back"><ArrowLeft size={16} aria-hidden="true" /> Dashboard</Link>
        <h1 className="bv-scene-title" data-long="true">{report.topic || 'Practice session'}</h1>
        <div className={styles.meta}>
          <span>{new Date(report.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
          {report.sections ? <span>{report.minutes} {report.minutes === 1 ? 'minute' : 'minutes'}, {answers.length} {answers.length === 1 ? 'question' : 'questions'}</span> : report.durationSec > 0 && <span>{spokenTime(report.durationSec)}</span>}
          {reward && (
            <span role="status">
              +{reward.xpEarned} XP{reward.levelUp ? `, level ${reward.levelUp} reached` : ''}{reward.streakMilestone ? `, ${reward.streakMilestone}-day streak` : ''}
            </span>
          )}
        </div>
        <div className="bv-scene-actions">
          <Link href={report.mode === 'daily' ? '/daily-practice' : '/solo-select'} className="bv-btn bv-btn--primary"><RotateCcw size={18} aria-hidden="true" /> Practise again</Link>
          <button type="button" className="bv-btn bv-btn--secondary" onClick={() => window.print()}><Download size={18} aria-hidden="true" /> Save as PDF</button>
        </div>
      </Scene>
      <div className="bv-page">
        {reward?.streakGrew && !celebrated && <WinMoment buddy={user?.buddy} days={reward.streak} xp={reward.xpEarned} level={reward.level} closesAfter={5000} onClose={() => setCelebrated(true)} />}

        <article className={styles.sheet}>
          <section className={styles.score} aria-label="Score">
            <b data-none={!scored}>{scored ? <CountUp value={fluency.score} ms={1100} delay={180} /> : 'No score yet'}</b>
            {scored && <p>{fluency.band}. Likely between {fluency.range[0]} and {fluency.range[1]}.</p>}
            {scored && !feedback && <p>This is only about how you spoke. What you said was not checked.</p>}
            {delta != null && <p>{delta === 0 ? 'Same as last time.' : `${Math.abs(delta)} ${delta > 0 ? 'more' : 'less'} than last time.`}</p>}
          </section>

          <div className={styles.words}>
            {next && (
              <section className={styles.next}>
                <h2>{scored ? 'Try this next time' : 'To get a score'}</h2>
                <p data-long={next.length > 90}>{next}</p>
              </section>
            )}
            {report.sections ? <Parts sections={report.sections} answers={answers} next={next} /> : (
              <section className={styles.answers}>
                <h2>What you said</h2>
                {answers.map((a, i) => <MarkedAnswer key={i} question={a.question} pieces={a.pieces} />)}
              </section>
            )}
            {report.camera && <OnCamera report={report} questions={answers.map((a) => a.question)} />}
            {worked.length > 0 && (
              <section className={styles.worked}>
                <h2>What worked</h2>
                <ul>{worked.map((w) => <li key={w}>{w}</li>)}</ul>
              </section>
            )}
          </div>

          <section className={styles.facts} aria-label="Measurements">
            <dl>
              {typeof parts.relevance === 'number' && <Fact name="Answered the question" value={round(parts.relevance)} />}
              {typeof parts.structure === 'number' && <Fact name="Clear order" value={round(parts.structure)} hint={missing?.length ? `no ${missing.join(' or ')} yet` : null} />}
              {typeof parts.vocabulary === 'number' && <Fact name="Word variety" value={round(parts.vocabulary)} />}
              {metrics?.wpm > 0 && <Fact name="Words a minute" value={metrics.wpm} hint={PACE_WORDS[metrics.pace]} />}
              <Fact name="Filler words" value={fillers ? `${fillers} or more` : 'None heard'} hint={metrics?.fillers?.list?.slice(0, 3).map((f) => (f.times > 1 ? `${f.times}× “${f.said}”` : `“${f.said}”`)).join(', ')} />
              {pausesKnown && <Fact name="Long pauses" value={metrics.longPauses || 'None'} />}
            </dl>
            {(fluency?.steadiness != null || TONES[feedback?.tone]) && (
              <>
                <h2>Not part of your score</h2>
                <dl>
                  {fluency?.steadiness != null && <Fact name="Steady voice" value={fluency.steadiness} />}
                  {TONES[feedback?.tone] && <Fact name="Tone of your words" value={TONES[feedback.tone]} />}
                </dl>
              </>
            )}
          </section>
        </article>

        <p className={styles.notice}>{SCORE_NOTICE}</p>
        {report.id && <DeleteReport path={`/api/sessions/${encodeURIComponent(report.id)}`} what="session" gone="Your words and scores are deleted for good." />}
      </div>
    </>
  );
}
