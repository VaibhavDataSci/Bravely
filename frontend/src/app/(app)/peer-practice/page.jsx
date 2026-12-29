"use client";
import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Copy, Link2, Search, UserRound } from 'lucide-react';
import { ROOM_RE, newRoomCode, normaliseRoomCode } from '@/lib/rooms';
import { useLobby } from '@/lib/useLobby';
import { useAuth } from '@/contexts/AuthContext';
import { Avatar } from '@/components/Avatar';
import { Scene } from '@/components/Scene';
import { useStrangerGate } from '@/components/rooms/RoomPanel';
import styles from '@/components/rooms/lobby.module.css';

const ROLES = [
  { title: 'Interviewer', body: 'Ask one question, follow up once, then give one strength and one fix.' },
  { title: 'Candidate', body: 'Answer out loud: situation, task, action, result.' },
];

function copyFor({ status, online, search, match }) {
  const alone = online <= 1;
  const here = `${online} ${online === 1 ? 'person' : 'people'} here now`;
  if (status === 'offline') return ["Can't reach the server", 'Trying again.'];
  if (search === 'found') return [`Matched with ${match.partner.name}`, match.role === 'asks' ? 'You ask first. Opening the room.' : 'You answer first. Opening the room.'];
  if (status !== 'ready' || online === null) return ['Connecting', ''];
  if (search === 'searching') {
    return ['Looking for a partner', alone ? 'You are the only one here right now. Stay on this page, or send an invite link.' : `${here}. Stay on this page.`];
  }
  if (alone) return ['Practise with someone you know', 'Nobody else is here right now. Send a link, or search and wait.'];
  return [here, 'A live video interview with someone you don\'t know.'];
}

function FindPartner({ onInvite }) {
  const router = useRouter();
  const { user } = useAuth();
  const lobby = useLobby('peers');
  const [guard, dialog] = useStrangerGate(user?.id);
  const { status, online, search, match, error, find, cancel } = lobby;
  const [title, sub] = copyFor(lobby);
  const alone = online !== null && online <= 1;

  useEffect(() => {
    if (!match) return undefined;
    const t = setTimeout(() => router.push(`/mock-room/${match.roomId}`), 2500);
    return () => clearTimeout(t);
  }, [match, router]);

  return (
    <>
      <Scene room="peer" className={styles.scene}>
        <h1 className="bv-scene-kicker">Peer practice</h1>
        <h2 id="find-h" className="bv-scene-title" aria-live="polite">{title}</h2>
        <p className="bv-scene-sub">{sub}</p>
        {error && <p className="bv-scene-sub" role="alert">{error}</p>}
        <div className="bv-scene-actions">
          {search === 'idle' && (
            <>
              {/* With nobody online, a link to a friend is the way to a call today. */}
              {alone && <button type="button" className="bv-btn bv-btn--primary" onClick={onInvite}><Link2 size={18} aria-hidden="true" /> Invite someone</button>}
              <button type="button" className={`bv-btn ${alone ? 'bv-btn--secondary' : 'bv-btn--primary'}`} disabled={status !== 'ready'} onClick={() => guard(find)}>
                <Search size={18} aria-hidden="true" /> Find a partner
              </button>
            </>
          )}
          {search === 'searching' && <button type="button" className="bv-btn bv-btn--secondary" onClick={cancel}>Cancel</button>}
          {search === 'found' && (
            <button type="button" className="bv-btn bv-btn--primary" onClick={() => router.push(`/mock-room/${match.roomId}`)}>
              Enter room <ArrowRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        {/* One picture above each chair: yours, and the one you are waiting for. */}
        <div className={styles.seats} data-state={search} aria-hidden="true">
          <span className={styles.seat}><Avatar name={user?.name} size={72} /></span>
          <span className={styles.link} />
          <span className={styles.seat} data-empty={!match}>{match ? <Avatar name={match.partner.name} size={72} /> : <UserRound size={28} strokeWidth={1.75} />}</span>
        </div>
      </Scene>
      {dialog}
    </>
  );
}

export default function PeerPracticePage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const privateRef = useRef(null);

  const create = () => { setCreated(newRoomCode()); setCopied(false); };
  const invite = () => {
    if (!created) create();
    privateRef.current.scrollIntoView({ block: 'nearest' });
    privateRef.current.focus({ preventScroll: true });
  };
  const inviteUrl = created ? `${window.location.origin}/mock-room/${created}` : '';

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
    router.push(`/mock-room/${code}`);
  };

  return (
    <>
      <FindPartner onInvite={invite} />
      <div className="bv-page">

      <div className="bv-lobby" data-kind="peer">
        <section ref={privateRef} tabIndex={-1} className="bv-paper" aria-labelledby="create-h" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h2 id="create-h" className="bv-h2">Private room</h2>
            <p className="bv-caption">For people you know. Only those with the link can join.</p>
          </div>

          {!created ? (
            <button type="button" className="bv-btn bv-btn--secondary" style={{ alignSelf: 'flex-start' }} onClick={create}>
              Create a private room <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span className="bv-label">Room code</span>
                <p className="bv-num" style={{ fontSize: 26, fontWeight: 600, letterSpacing: '0.06em', marginTop: 4 }}>{created}</p>
              </div>
              <div className="bv-field">
                <label className="bv-label" htmlFor="invite">Invite link</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input id="invite" className="bv-input" readOnly value={inviteUrl} onFocus={(e) => e.target.select()} />
                  <button type="button" className="bv-btn bv-btn--secondary" onClick={copy} aria-live="polite">
                    {copied ? <><Check size={16} aria-hidden="true" /> Copied</> : <><Copy size={16} aria-hidden="true" /> Copy</>}
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button type="button" className="bv-btn bv-btn--primary" onClick={() => router.push(`/mock-room/${created}`)}>
                  Enter room <ArrowRight size={16} aria-hidden="true" />
                </button>
                <button type="button" className="bv-btn bv-btn--ghost" onClick={create}>New code</button>
              </div>
            </div>
          )}
        </section>

        <section className="bv-paper" aria-labelledby="join-h">
          <h2 id="join-h" className="bv-h2" style={{ marginBottom: 4 }}>Join with a code</h2>
          <p className="bv-caption" style={{ marginBottom: 14 }}>Your partner can read it to you or send the link.</p>
          <form onSubmit={join} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label htmlFor="code" className="sr-only">Room code</label>
            <input
              id="code"
              className="bv-input bv-num"
              placeholder="ABCD-EFGH-JKMN"
              autoComplete="off"
              spellCheck={false}
              value={code}
              aria-invalid={Boolean(error) && !created}
              aria-describedby={error ? 'join-err' : undefined}
              onChange={(e) => { setCode(normaliseRoomCode(e.target.value)); setError(''); }}
              style={{ letterSpacing: '0.06em', fontSize: 16 }}
            />
            {error && <p id="join-err" className="bv-field-error" role="alert">{error}</p>}
            <button type="submit" className="bv-btn bv-btn--secondary">Join room</button>
          </form>
        </section>

      <section className="bv-paper" aria-labelledby="roles-h">
        <h2 id="roles-h" className="bv-h2" style={{ marginBottom: 12 }}>Who does what</h2>
        <ul className={styles.who}>
          {ROLES.map((r) => <li key={r.title}><b>{r.title}</b><span>{r.body}</span></li>)}
          <li><b>Direct video</b><span>Video goes straight between browsers. Bravely connects you and does not record peer calls.</span></li>
        </ul>
      </section>
      </div>
      </div>
    </>
  );
}
