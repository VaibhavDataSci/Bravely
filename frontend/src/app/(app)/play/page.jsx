"use client";
import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Hand, Swords, Trophy, UserPlus, Users, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { asTitle } from '@/lib/answer';
import { BUDDIES, WEEK, daysIn, glance, verdict } from '@/lib/play';
import { CountUp } from '@/components/motion/CountUp';
import { useAuth } from '@/contexts/AuthContext';
import { AnswerSheet, BlankSheet } from '@/components/play/AnswerSheet';
import { Character, Face, PlayError } from '@/components/play/Crew';
import { WinMoment } from '@/components/play/WinMoment';
import { useRouter } from 'next/navigation';
import styles from '@/components/play/Play.module.css';

const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');

function Streak({ streak, buddy }) {
  const grown = daysIn(streak.days);
  // The mark waiting for today, or none when today is done.
  const next = streak.today ? -1 : grown % WEEK;
  return (
    <section className={styles.hero}>
      <h2><b><CountUp value={streak.days} /></b>day streak</h2>
      <ol className={styles.week} aria-label={`${grown} of ${WEEK} days${streak.today ? ', today is done' : ''}`}>
        {Array.from({ length: WEEK }, (_, i) => <li key={i} className="bv-popin" style={{ '--i': i, '--d': '280ms' }} data-on={i < grown && !(next === 0)} data-next={i === next} />)}
      </ol>
      <Character key={buddy} who={buddy} className={styles.star} eager />
    </section>
  );
}

function LeaguePanel({ league }) {
  return (
    <Link href="/play/league" className={styles.panel}>
      <h2><Trophy size={21} aria-hidden="true" /> {league.tier} league <ChevronRight size={20} aria-hidden="true" /></h2>
      {league.table ? (
        <ol className={styles.rows}>
          {glance(league.table).map((p, i) => (
            <li key={p.rank} className={`${styles.row} bv-rise`} style={{ '--i': i, '--d': '160ms' }} data-you={p.you}><i>{p.rank}</i><Face buddy={p.buddy} /><span>{p.you ? 'You' : p.name}</span><b>{p.xp}</b></li>
          ))}
        </ol>
      ) : (
        <div className={styles.locked}>
          <span>Speak once to join</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/play/podium.webp" alt="" width="837" height="217" />
        </div>
      )}
    </Link>
  );
}

const SKILLS = [
  ['rex', 'fillers', 'filler word', 'filler words'],
  ['leo', 'wpm', 'word a minute', 'words a minute'],
  ['vira', 'longPauses', 'long pause', 'long pauses'],
  ['neel', 'newWords', 'new word', 'new words'],
];

/** In place of the four numbers until there is something to count. */
function FirstNumbers() {
  return (
    <section className={styles.first} aria-labelledby="first-h">
      <div>
        <h2 id="first-h">Your numbers start here</h2>
        <p>After your first answer you will see your filler words, words a minute and long pauses.</p>
      </div>
      <div className={styles.crowd} aria-hidden="true">{SKILLS.map(([who]) => <Character key={who} who={who} />)}</div>
    </section>
  );
}

function Friends({ data, reload }) {
  const [code, setCode] = useState('');
  const [note, setNote] = useState(null);
  const [copied, setCopied] = useState(false);
  const router = useRouter();

  const run = async (work, done) => {
    setNote(null);
    try { await work(); if (done) setNote({ text: done }); await reload(); } catch (err) { setNote({ text: messageFor(err), bad: true }); }
  };
  const add = (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    run(async () => {
      const { accepted } = await api('/api/friends', { method: 'POST', body: { code } });
      setCode('');
      setNote({ text: accepted ? 'You are friends now.' : 'Request sent.' });
    });
  };
  const challenge = (id) => run(async () => {
    const { duel } = await api('/api/duels', { method: 'POST', body: { friendId: id } });
    router.push(`/play/duel/${duel.id}`);
  });
  const copy = async () => {
    try { await navigator.clipboard.writeText(data.code); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setNote({ text: 'Select the code to copy it.', bad: true }); }
  };

  return (
    <section className={styles.strip} aria-labelledby="friends-h">
      <div className={styles.head}><h2 id="friends-h"><Users size={21} aria-hidden="true" /> Friends</h2></div>
      {(data.requests.length > 0 || data.friends.length > 0) && (
        <ul className={styles.rows}>
          {data.requests.map((p) => (
            <li key={p.id} className={styles.row}><Face buddy={p.buddy} /><span>{p.name}</span>
              <div className={styles.acts}>
                <button type="button" className="bv-btn bv-btn--primary bv-btn--sm" onClick={() => run(() => api(`/api/friends/${p.id}/accept`, { method: 'POST' }))} aria-label={`Accept ${p.name}`}><Check size={18} aria-hidden="true" /> Accept</button>
                <button type="button" className="bv-icon-btn" onClick={() => run(() => api(`/api/friends/${p.id}`, { method: 'DELETE' }))} aria-label={`Decline ${p.name}`}><X size={18} aria-hidden="true" /></button>
              </div>
            </li>
          ))}
          {data.friends.map((p) => (
            <li key={p.id} className={styles.row}><Face buddy={p.buddy} /><span>{p.name}<small>{p.today ? 'Spoke today' : 'Not yet today'}</small></span>
              <div className={styles.acts}>
                <button type="button" className="bv-icon-btn" onClick={() => challenge(p.id)} aria-label={`Challenge ${p.name} to a duel`} title="Duel"><Swords size={19} aria-hidden="true" /></button>
                {p.today ? <Check className={styles.spoke} size={22} strokeWidth={2.6} aria-hidden="true" />
                  : p.nudged ? <span className={styles.nudged}>Nudged</span>
                    : <button type="button" className="bv-btn bv-btn--primary bv-btn--sm" onClick={() => run(() => api(`/api/friends/${p.id}/nudge`, { method: 'POST' }))} aria-label={`Nudge ${p.name}`}><Hand size={18} aria-hidden="true" /> Nudge</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.code}>
        <b><span className="sr-only">Your code: </span>{data.code}</b>
        <button type="button" className="bv-btn bv-btn--ghost bv-btn--sm" onClick={copy} aria-live="polite">{copied ? <><Check size={16} aria-hidden="true" /> Copied</> : <><Copy size={16} aria-hidden="true" /> Copy</>}</button>
      </div>
      <form className={styles.add} onSubmit={add}>
        <label htmlFor="friend-code" className="sr-only">Friend&apos;s code</label>
        <input id="friend-code" className="bv-input" placeholder="Friend’s code" autoComplete="off" spellCheck={false} maxLength={12} value={code} onChange={(e) => { setCode(e.target.value); setNote(null); }} />
        <button type="submit" className="bv-btn bv-btn--secondary" disabled={!code.trim()}><UserPlus size={18} aria-hidden="true" /> Add</button>
      </form>
      <p className={styles.note} data-bad={Boolean(note?.bad)} role="status" hidden={!note}>{note?.text}</p>
    </section>
  );
}

const STATE = { your_turn: ['Your turn', 'go'], waiting: ['Waiting', ''] };
function duelBadge(d) {
  if (STATE[d.state]) return STATE[d.state];
  if (d.state === 'done') return [`${d.points.me} : ${d.points.them}`, d.points.me > d.points.them ? 'won' : ''];
  return [verdict(d), ''];
}

function Duels({ duels, friends }) {
  return (
    <section className={`${styles.strip} ${styles.duels}`} aria-labelledby="duels-h">
      <div className={styles.head}><h2 id="duels-h"><Swords size={21} aria-hidden="true" /> Duels</h2></div>
      {duels.length ? (
        <ul className={styles.rows}>
          {duels.slice(0, 5).map((d) => {
            const [text, tone] = duelBadge(d);
            return (
              <li key={d.id}>
                <Link href={`/play/duel/${d.id}`} className={`${styles.row} ${styles.duelLink}`}><Face buddy={d.them.buddy} /><span>{d.them.name}</span><em className={styles.badge} data-tone={tone} style={{ fontStyle: 'normal' }}>{text}</em></Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.lonely}><Character who="vira" /><span>{friends ? 'Challenge a friend' : 'Add a friend to duel'}</span></div>
      )}
      {duels.length > 0 && duels.length < 3 && <Character who="vira" className={styles.corner} />}
    </section>
  );
}

/** Sheets already finished, to read again before a real interview. */
function Earlier({ answers }) {
  return (
    <section className={styles.earlier} aria-labelledby="earlier-h">
      <h2 id="earlier-h">Earlier answers</h2>
      {answers.map((a) => (
        <details key={a.sheet}>
          <summary>{asTitle(a.question)}<ChevronDown size={20} aria-hidden="true" /></summary>
          <p>{a.lines.join(' ')}</p>
        </details>
      ))}
    </section>
  );
}

function BuddyPicker({ buddy, onPick }) {
  return (
    <section className={`${styles.strip} ${styles.crew}`}>
      <h2 id="buddy-h">Your buddy</h2>
      <fieldset className={styles.pick} aria-labelledby="buddy-h">
        {BUDDIES.map((b) => (
          <label key={b.id}>
            <input type="radio" name="buddy" checked={buddy === b.id} onChange={() => onPick(b.id)} aria-label={b.name} />
            <Face buddy={b.id} size={56} />
          </label>
        ))}
      </fieldset>
    </section>
  );
}

export default function PlayPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [reward, setReward] = useState(null);
  const { refreshUser } = useAuth();

  // Only the newest answer counts: an older one that arrives late must not bring back what has just changed.
  const asked = useRef(0);
  const load = useCallback(async () => {
    asked.current += 1;
    const mine = asked.current;
    try {
      const [play, friends, { duels }] = await Promise.all([api('/api/play'), api('/api/friends'), api('/api/duels')]);
      if (mine !== asked.current) return;
      setData({ play, friends, duels });
      setError(null);
    } catch (err) { setError(messageFor(err)); }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  // After a line is written: the numbers below the sheet, and the ones in the menu.
  const refresh = () => { load(); refreshUser(); };
  const pick = async (buddy) => {
    const before = data.play.you.buddy;
    const show = (b) => setData((d) => ({
      ...d,
      play: { ...d.play, you: { ...d.play.you, buddy: b }, league: { ...d.play.league, table: d.play.league.table?.map((p) => (p.you ? { ...p, buddy: b } : p)) ?? null } },
    }));
    show(buddy);
    try { await api('/api/play/buddy', { method: 'PUT', body: { buddy } }); } catch { show(before); }
  };

  if (error && !data) return <PlayError error={error} onRetry={load} />;
  if (!data) {
    return (
      <>
      <BlankSheet />
      <div className="bv-page" aria-hidden="true">
        <div className={styles.top}><div className="bv-skel" style={{ height: 420, borderRadius: 24 }} /><div className="bv-skel" style={{ height: 420, borderRadius: 24 }} /></div>
        <div className="bv-skel" style={{ height: 264, borderRadius: 22 }} />
      </div>
      </>
    );
  }
  const { play, friends, duels } = data;
  return (
    <>
    <AnswerSheet key={play.sheet.sheet} sheet={play.sheet} nudges={play.nudges} reload={refresh} onSpoke={setReward}
      onSheet={(sheet) => { asked.current += 1; setData((d) => ({ ...d, play: { ...d.play, sheet } })); }} />
    <div className={`bv-page ${styles.tones}`}>
      {play.sheet.earlier.length > 0 && <Earlier answers={play.sheet.earlier} />}
      <div className={styles.top}>
        <Streak streak={play.streak} buddy={play.you.buddy} />
        <LeaguePanel league={play.league} />
      </div>
      {!play.latest ? <FirstNumbers /> : <ul className={styles.skills} aria-label="Your last answer">
        {SKILLS.filter(([, key]) => play.latest[key] != null).map(([who, key, one, many], i) => (
          <li key={who} className={`${styles.skill} bv-rise`} style={{ '--i': i, '--d': '120ms' }} data-who={who}><b><CountUp value={play.latest[key]} /></b><span>{play.latest[key] === 1 ? one : many}</span><Character who={who} /></li>
        ))}
      </ul>}
      <div className={styles.pair}>
        <Friends data={friends} reload={load} />
        <Duels duels={duels} friends={friends.friends.length > 0} />
      </div>
      <BuddyPicker buddy={play.you.buddy} onPick={pick} />
    </div>
    {reward && <WinMoment buddy={play.you.buddy} days={reward.streak} xp={reward.xpEarned} level={reward.level} onClose={() => setReward(null)} />}
    </>
  );
}
