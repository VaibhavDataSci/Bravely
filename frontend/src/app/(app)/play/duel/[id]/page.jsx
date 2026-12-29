"use client";
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Gauge, MessageCircleOff, Mic, Pause, RotateCcw, Square, Swords } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder, audioForm } from '@/lib/useRecorder';
import { DUEL_MARKS, timeLeft, verdict } from '@/lib/play';
import { Words } from '@/components/motion/Words';
import { Character, PlayError } from '@/components/play/Crew';
import { WinMoment } from '@/components/play/WinMoment';
import styles from '@/components/play/Play.module.css';

const ICONS = { pace: Gauge, pauses: Pause, fillers: MessageCircleOff, words: BookOpen };
const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function Marks({ duel }) {
  const { you, them } = duel.marks;
  return (
    <ul className={styles.bars}>
      {DUEL_MARKS.map(({ id, label }) => {
        const Icon = ICONS[id];
        const won = them && you[id] > them[id];
        const lost = them && them[id] > you[id];
        return (
          <li key={id} className={styles.bar}>
            <b data-won={!lost}>{you[id]}</b>
            <span className={styles.track}><i style={{ width: `${you[id]}%` }} data-won={won || !them} /></span>
            <em><Icon size={20} aria-hidden="true" /><span>{label}</span></em>
            <span className={styles.track}>{them && <i style={{ width: `${them[id]}%` }} data-won={lost} />}</span>
            <b data-won={Boolean(them) && !won}>{them ? them[id] : '–'}</b>
          </li>
        );
      })}
    </ul>
  );
}

const TINT = { rex: '#C2653A', vira: '#1F8A63', leo: '#D98F22', neel: '#3A62C9' };

export default function DuelPage() {
  const { id } = useParams();
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [duel, setDuel] = useState(null);
  const [fatal, setFatal] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reward, setReward] = useState(null);
  const sendRef = useRef(null);
  const recorder = useRecorder({ onAutoStop: (rec) => sendRef.current?.(rec) });
  const recording = recorder.status === 'recording';

  const load = useCallback(async () => {
    try { setDuel((await api(`/api/duels/${encodeURIComponent(id)}`)).duel); setFatal(null); } catch (err) { setFatal(messageFor(err)); }
  }, [id]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  // Someone who keeps the page open sees the result arrive.
  useEffect(() => {
    if (duel?.state !== 'waiting') return undefined;
    const t = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => clearInterval(t);
  }, [duel?.state, load]);

  const attempt = async (work) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (err) {
      setError(messageFor(err));
      if (err?.code === 'duel_closed') await load();
    }
    setBusy(false);
  };
  const start = () => attempt(async () => setDuel((await api(`/api/duels/${id}/start`, { method: 'POST' })).duel));
  const send = (rec) => rec && attempt(async () => {
    const r = await api(`/api/duels/${id}/answer`, { method: 'POST', body: audioForm(rec.blob) });
    setDuel(r.duel);
    if (r.progress.streakGrew) setReward(r.progress);
    refreshUser();
  });
  useEffect(() => { sendRef.current = send; });
  const toggle = async () => { setError(null); if (recording) send(await recorder.stop()); else await recorder.start(); };
  const rematch = () => attempt(async () => router.push(`/play/duel/${(await api('/api/duels', { method: 'POST', body: { friendId: duel.them.id } })).duel.id}`));

  if (fatal) return <PlayError error={fatal} onRetry={load} />;
  if (!duel) return <div className="bv-page" aria-busy="true" aria-label="Loading"><div className="bv-skel" style={{ height: 420, borderRadius: 24 }} /></div>;

  const { you, them, points, state } = duel;
  const problem = error || recorder.error;
  const settled = state === 'done' && points && points.me !== points.them;
  const mood = (mine, other) => (settled ? (mine > other ? 'win' : 'lose') : '');
  return (
    <div className={`bv-page ${styles.tones}`} style={{ '--mine': TINT[you.buddy], '--theirs': TINT[them.buddy] }}>
      <Link href="/play" className="bv-btn bv-btn--ghost bv-btn--sm" style={{ alignSelf: 'flex-start', paddingLeft: 0, marginBottom: -8 }}><ArrowLeft size={16} aria-hidden="true" /> Play</Link>
      <section className={styles.split} aria-label={`You against ${them.name}`}>
        <div className={styles.side} data-who={you.buddy}>You{points && <strong>{points.me}</strong>}<Character who={you.buddy} mood={mood(points?.me, points?.them)} eager /></div>
        <div className={styles.side} data-who={them.buddy} data-off={state === 'waiting' && !them.answered}>{them.name}{points && <strong>{points.them}</strong>}<Character who={them.buddy} mood={mood(points?.them, points?.me)} eager /></div>
        <span className={styles.versus}><Swords size={38} aria-hidden="true" /></span>
      </section>

      {state === 'your_turn' && (
        <section className={styles.ask}>
          {duel.question ? (
            <>
              <h1><Words text={duel.question} /></h1>
              <button type="button" className={styles.mic} data-on={recording} disabled={busy} onClick={toggle} style={{ '--level': recorder.level }} aria-label={recording ? 'Stop and send your answer' : 'Record your answer'}>
                {recording ? <Square size={28} fill="currentColor" aria-hidden="true" /> : <Mic size={36} aria-hidden="true" />}
              </button>
              <p className={styles.note} role="status">{busy ? 'Scoring your answer' : recording ? fmt(recorder.seconds) : 'One take. Say at least 40 words.'}</p>
            </>
          ) : (
            <>
              <h1>One question. One take.</h1>
              <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" onClick={start} disabled={busy}><Swords size={20} aria-hidden="true" /> Show my question</button>
              <p className={styles.note}>{timeLeft(duel.expiresAt)} left</p>
            </>
          )}
        </section>
      )}
      {duel.marks.you && <Marks duel={duel} />}
      {state !== 'your_turn' && (
        <section className={styles.outcome}>
          <h1 role="status">{verdict(duel) ?? `Waiting for ${them.name}`}</h1>
          {state === 'waiting'
            ? <span className={styles.badge}>{timeLeft(duel.expiresAt)} left</span>
            : <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" onClick={rematch} disabled={busy}><RotateCcw size={20} aria-hidden="true" /> Rematch</button>}
        </section>
      )}
      {problem && <p className="bv-alert bv-alert--error" role="alert">{problem}</p>}
      {reward && <WinMoment buddy={you.buddy} days={reward.streak} xp={reward.xpEarned} level={reward.level} onClose={() => setReward(null)} />}
    </div>
  );
}
