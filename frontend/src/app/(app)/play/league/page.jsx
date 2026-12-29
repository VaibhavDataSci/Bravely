"use client";
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUp, Clock, Mic, Trophy, UserRound } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { timeLeft } from '@/lib/play';
import { CountUp } from '@/components/motion/CountUp';
import { Character, Face, PlayError } from '@/components/play/Crew';
import styles from '@/components/play/Play.module.css';

const PROMOTED = 3;
/** The same five steps as the server, lowest first. */
const TIERS = ['Bronze', 'Silver', 'Gold', 'Emerald', 'Diamond'];

/** Where this league stands on the way up. Nobody ever moves down. */
function Ladder({ tier }) {
  const at = TIERS.indexOf(tier);
  return (
    <section className={styles.ladder} aria-label="The five leagues">
      <ol>
        {TIERS.map((name, i) => (
          <li key={name} data-tier={name.toLowerCase()} data-at={i === at} aria-current={i === at ? 'step' : undefined}><i aria-hidden="true"><Trophy size={26} /></i><span>{name}</span></li>
        ))}
      </ol>
      <p><ArrowUp size={18} aria-hidden="true" /> Top 3 move up each week. Nobody moves down.</p>
    </section>
  );
}

export default function LeaguePage() {
  const [league, setLeague] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    try { setLeague((await api('/api/play')).league); setError(null); } catch (err) { setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.'); }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  if (error) return <PlayError error={error} onRetry={load} />;
  if (!league) return <div className="bv-page" aria-busy="true" aria-label="Loading"><div className="bv-skel" style={{ height: 580, borderRadius: 24 }} /></div>;

  const table = league.table ?? [];
  const contest = table.length >= league.minPlayers;
  const free = Array.from({ length: Math.max(0, league.minPlayers - table.length) }, (_, i) => table.length + i + 1);
  return (
    <div className={`bv-page ${styles.tones}`}>
      {league.lastWeek?.movedUp && <p className={styles.moved}><ArrowUp size={20} aria-hidden="true" /> You moved up to {league.lastWeek.tier}</p>}
      <div className={styles.league}>
        <section className={styles.stage}>
          <header>
            <h1>{league.tier} league</h1>
            <span className={styles.chip}><Clock size={16} aria-hidden="true" /><span className="sr-only">Ends in </span>{timeLeft(league.endsAt)}</span>
          </header>
          <div className={styles.podium} aria-hidden="true">
            {table.slice(0, PROMOTED).map((p, i) => <span key={p.rank} className={styles.place}><Character who={p.buddy} mood={i === 0 ? 'win' : ''} eager /></span>)}
            {!table.length && <span className={styles.place}><Character who="rex" eager /></span>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/play/podium.webp" alt="" width="837" height="217" />
          </div>
        </section>
        {table.length ? (
          <ol className={styles.rows} aria-label="League table">
            {table.map((p) => (
              <React.Fragment key={p.rank}>
                {contest && !league.top && p.rank === PROMOTED + 1 && <li className={styles.cut} aria-hidden="true"><ArrowUp size={16} strokeWidth={2.4} /> Top 3 move up</li>}
                <li className={`${styles.row} bv-rise`} style={{ '--i': p.rank, '--d': '120ms' }} data-you={p.you}><i>{p.rank}</i><Face buddy={p.buddy} size={48} /><span>{p.you ? 'You' : p.name}</span><b><CountUp value={p.xp} /><small>XP</small></b></li>
              </React.Fragment>
            ))}
            {free.map((rank) => <li key={rank} className={styles.row} data-free="true"><i>{rank}</i><em aria-hidden="true"><UserRound size={22} /></em><span>Open place</span></li>)}
            {!contest && <li className={styles.cut}>{league.minPlayers} players make it a contest</li>}
            {table.length < 5 && <li className={styles.foot}><Ladder tier={league.tier} /></li>}
          </ol>
        ) : (
          <div className={styles.join}>
            <div>
              <h2>Speak once to join this week</h2>
              <Link href="/daily-practice/topic-practice" className="bv-btn bv-btn--primary bv-btn--lg"><Mic size={20} aria-hidden="true" /> Speak</Link>
            </div>
            <Ladder tier={league.tier} />
          </div>
        )}
      </div>
    </div>
  );
}
