"use client";
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Copy, Plus, Shuffle } from 'lucide-react';
import { ROOM_RE, newRoomCode, normaliseRoomCode } from '@/lib/rooms';
import { useLobby } from '@/lib/useLobby';
import { useAuth } from '@/contexts/AuthContext';
import { Scene } from '@/components/Scene';
import { useStrangerGate } from '@/components/rooms/RoomPanel';
import styles from '@/components/rooms/lobby.module.css';

// The ids match the server's list: public rooms can only use these topics.
const TOPICS = [
  { id: 'ai-interviews', topic: 'Should AI tools be allowed in job interviews?' },
  { id: 'four-day-week', topic: 'Is a four-day work week good for companies?' },
  { id: 'remote-hybrid', topic: 'Remote, hybrid or office: which builds better teams?' },
  { id: 'social-under-16', topic: 'Should social media be restricted for under-16s?' },
  { id: 'college-degree', topic: 'Is a college degree still worth it?' },
  { id: 'car-free', topic: 'Should cities ban cars from their centres?' },
  { id: 'performance-reviews', topic: 'Do performance reviews do more harm than good?' },
  { id: 'startup-or-large', topic: 'Is it better to start a career at a startup or a large company?' },
];

const FORMAT = [
  { title: 'One minute each', body: 'Everyone states a view once, without interruptions.' },
  { title: 'Open discussion', body: 'Respond to each other. Build on points and disagree politely.' },
  { title: 'Close with a summary', body: 'One person sums up where the group agreed and differed.' },
];

export default function GroupLobbyPage() {
  const router = useRouter();
  const [topic, setTopic] = useState(TOPICS[0]);
  const [created, setCreated] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [publicError, setPublicError] = useState(null);
  const { user } = useAuth();
  const { status, rooms, createRoom } = useLobby('rooms');
  const [guard, dialog] = useStrangerGate(user?.id);

  const enter = (roomId) => router.push(`/group-room/${roomId}`);
  const openPublic = (id) => guard(async () => {
    setPublicError(null);
    const res = await createRoom(id);
    if (res.error) setPublicError(res);
    else enter(res.roomId);
  });

  // A short list is filled up with topics nobody has opened yet.
  const ideas = status === 'ready' && rooms ? TOPICS.filter((x) => x !== topic && !rooms.some((r) => r.topic === x.topic)).slice(0, Math.max(0, 4 - rooms.length)) : [];

  const shuffle = () => setTopic((t) => {
    const rest = TOPICS.filter((x) => x !== t);
    return rest[Math.floor(Math.random() * rest.length)];
  });
  const inviteUrl = created ? `${window.location.origin}/group-room/${created}?topic=${encodeURIComponent(topic.topic)}` : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically. Select the link and copy it yourself.');
    }
  };

  const join = (e) => {
    e.preventDefault();
    if (!ROOM_RE.test(code)) { setError('Enter the 12-character code, for example ABCD-EFGH-JKMN.'); return; }
    router.push(`/group-room/${code}`);
  };

  return (
    <>
      <Scene room="group">
        <h1 className="bv-scene-kicker">Group discussion</h1>
        <h2 id="topic-h" className="bv-scene-title" data-long={topic.topic.length > 64} aria-live="polite">{topic.topic}</h2>
        <div className="bv-scene-actions">
          <button type="button" className="bv-btn bv-btn--primary" onClick={() => openPublic(topic.id)} disabled={status !== 'ready'} aria-describedby="public-note">
            <Plus size={18} aria-hidden="true" /> Open a public room
          </button>
          <button type="button" className="bv-btn bv-btn--secondary" onClick={shuffle}><Shuffle size={18} aria-hidden="true" /> Another topic</button>
        </div>
      </Scene>
      <div className="bv-page">

      {publicError && (
        <div className="bv-alert bv-alert--error" role="alert">
          {publicError.error}{' '}
          {publicError.roomId && <button type="button" className="bv-btn bv-btn--secondary bv-btn--sm" onClick={() => enter(publicError.roomId)}>Go to it</button>}
        </div>
      )}

      <div className="bv-lobby" data-kind="group">
        <section className={`bv-paper ${styles.fill}`} aria-labelledby="open-h">
          <div className="bv-card-head" style={{ flexWrap: 'wrap', gap: 4 }}>
            <h2 id="open-h" className="bv-h2">Open rooms</h2>
            <span id="public-note" className="bv-caption">Anyone signed in can join a public room.</span>
          </div>
          {rooms?.length > 0 && (
            <ul className={styles.rooms} aria-live="polite">
              {rooms.map((r) => (
                <li key={r.id} className={styles.room}>
                  <div>
                    <b>{r.topic}</b>
                    <p className={styles.people}>
                      {Array.from({ length: r.max }, (_, i) => <i key={i} data-on={i < r.people} aria-hidden="true" />)}
                      <span className="bv-num">{r.people} of {r.max}</span>
                    </p>
                  </div>
                  <button type="button" className="bv-btn bv-btn--secondary" disabled={r.people >= r.max} onClick={() => guard(() => enter(r.id))} aria-label={`Join: ${r.topic}`}>
                    {r.people >= r.max ? 'Full' : 'Join'}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {(!rooms?.length || ideas.length > 0) && (
            <p className={styles.none} role="status">
              {status === 'offline' ? "Can't reach the server. Trying again." : rooms ? (rooms.length ? 'Or start your own:' : 'Nobody is here yet. Start one:') : rooms === false ? 'Could not load the open rooms. Refresh to try again.' : 'Loading rooms'}
            </p>
          )}
          {ideas.length > 0 && (
            <ul className={styles.rooms}>
              {ideas.map((x) => (
                <li key={x.id} className={styles.room}>
                  <div><b>{x.topic}</b></div>
                  <button type="button" className="bv-btn bv-btn--secondary" onClick={() => openPublic(x.id)} aria-label={`Open a room: ${x.topic}`}>Open</button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className={styles.stack}>
          <section className="bv-paper" aria-labelledby="start-h" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <h2 id="start-h" className="bv-h2">Private room</h2>
              <p className="bv-caption">For people you know. 3 to 8 works best.</p>
            </div>
            {!created ? (
              <button type="button" className="bv-btn bv-btn--secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setCreated(newRoomCode())}>
                Create private room <ArrowRight size={16} aria-hidden="true" />
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <span className="bv-label">Room code</span>
                  <p className="bv-num" style={{ fontSize: 26, fontWeight: 600, letterSpacing: '0.06em', marginTop: 4 }}>{created}</p>
                </div>
                <div className="bv-field">
                  <label className="bv-label" htmlFor="ginvite">Invite link</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input id="ginvite" className="bv-input" readOnly value={inviteUrl} onFocus={(e) => e.target.select()} />
                    <button type="button" className="bv-btn bv-btn--secondary" onClick={copy} aria-live="polite">
                      {copied ? <><Check size={16} aria-hidden="true" /> Copied</> : <><Copy size={16} aria-hidden="true" /> Copy</>}
                    </button>
                  </div>
                  <p className="bv-caption">The link carries the topic, so everyone sees it in the room.</p>
                </div>
                <button type="button" className="bv-btn bv-btn--primary" style={{ alignSelf: 'flex-start' }} onClick={() => router.push(`/group-room/${created}?topic=${encodeURIComponent(topic.topic)}`)}>
                  Enter room <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </section>

          <section className="bv-paper" aria-labelledby="gjoin-h">
            <h2 id="gjoin-h" className="bv-h2" style={{ marginBottom: 4 }}>Join with a code</h2>
            <p className="bv-caption" style={{ marginBottom: 14 }}>Ask the host for the 12-character code.</p>
            <form onSubmit={join} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label htmlFor="gcode" className="sr-only">Room code</label>
              <input id="gcode" className="bv-input bv-num" placeholder="ABCD-EFGH-JKMN" autoComplete="off" spellCheck={false} value={code}
                aria-invalid={Boolean(error)} aria-describedby={error ? 'gjoin-err' : undefined}
                onChange={(e) => { setCode(normaliseRoomCode(e.target.value)); setError(''); }} style={{ letterSpacing: '0.06em', fontSize: 16 }} />
              {error && <p id="gjoin-err" className="bv-field-error" role="alert">{error}</p>}
              <button type="submit" className="bv-btn bv-btn--secondary">Join room</button>
            </form>
          </section>
        </div>

      <section className="bv-paper" aria-labelledby="format-h">
        <h2 id="format-h" className="bv-h2" style={{ marginBottom: 12 }}>A simple format that works</h2>
        <ol className={styles.who}>
          {FORMAT.map((s, i) => <li key={s.title}><b><i aria-hidden="true">{i + 1}</i>{s.title}</b><span>{s.body}</span></li>)}
        </ol>
      </section>
      </div>
      {dialog}
      </div>
    </>
  );
}
