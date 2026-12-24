"use client";
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Copy, MessagesSquare, Shuffle, Timer, Users } from 'lucide-react';
import { ROOM_RE, newRoomCode, normaliseRoomCode } from '@/lib/rooms';

const TOPICS = [
  'Should AI tools be allowed in job interviews?',
  'Is a four-day work week good for companies?',
  'Remote, hybrid or office: which builds better teams?',
  'Should social media be restricted for under-16s?',
  'Is a college degree still worth it?',
  'Should cities ban cars from their centres?',
  'Do performance reviews do more harm than good?',
  'Is it better to start a career at a startup or a large company?',
];

const FORMAT = [
  { icon: Timer, title: '1 minute each to open', body: 'Everyone states a view once, without interruptions.' },
  { icon: MessagesSquare, title: 'Open discussion', body: 'Respond to each other. Build on points, disagree politely.' },
  { icon: Check, title: 'Close with a summary', body: 'One person sums up where the group agreed and differed.' },
];

export default function GroupLobbyPage() {
  const router = useRouter();
  const [topic, setTopic] = useState(TOPICS[0]);
  const [created, setCreated] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const shuffle = () => setTopic((t) => {
    const rest = TOPICS.filter((x) => x !== t);
    return rest[Math.floor(Math.random() * rest.length)];
  });
  const inviteUrl = created ? `${window.location.origin}/group-room/${created}?topic=${encodeURIComponent(topic)}` : '';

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
    <div className="bv-page">
      <header>
        <h1 className="bv-h1">Group discussion</h1>
        <p className="bv-sub" style={{ marginTop: 6 }}>Practise speaking up in a group, the way many interviews and meetings work.</p>
      </header>

      <section className="bv-card" aria-labelledby="topic-h" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20, padding: 24, borderColor: 'color-mix(in srgb, var(--bv-brand) 28%, transparent)', background: 'linear-gradient(135deg, color-mix(in srgb, var(--bv-brand) 10%, var(--bv-s1)), var(--bv-s1) 60%)' }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <span id="topic-h" className="bv-eyebrow">Discussion topic</span>
          <p aria-live="polite" style={{ fontSize: 'clamp(17px, 2vw, 21px)', fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.4, marginTop: 6 }}>{topic}</p>
        </div>
        <button type="button" className="bv-btn bv-btn--secondary" onClick={shuffle}><Shuffle size={16} aria-hidden="true" /> Another topic</button>
      </section>

      <div className="bv-grid bv-grid--2-1">
        <section className="bv-card" aria-labelledby="start-h" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span className="bv-icon-tile" style={{ '--tile': 'var(--bv-peer)' }}><Users size={20} aria-hidden="true" /></span>
            <div>
              <h2 id="start-h" className="bv-h2">Start a discussion room</h2>
              <p className="bv-caption">3 to 8 people works best. Camera and microphone required.</p>
            </div>
          </div>
          {!created ? (
            <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" style={{ alignSelf: 'flex-start' }} onClick={() => setCreated(newRoomCode())}>
              Create room <ArrowRight size={16} aria-hidden="true" />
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
              <button type="button" className="bv-btn bv-btn--primary" style={{ alignSelf: 'flex-start' }} onClick={() => router.push(`/group-room/${created}?topic=${encodeURIComponent(topic)}`)}>
                Enter room <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          )}
        </section>

        <section className="bv-card" aria-labelledby="gjoin-h">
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

      <section aria-labelledby="format-h">
        <h2 id="format-h" className="bv-h2" style={{ marginBottom: 12 }}>A simple format that works</h2>
        <div className="bv-grid bv-grid--3">
          {FORMAT.map(({ icon: Icon, title, body }, i) => (
            <div key={title} className="bv-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <span className="bv-icon-tile" style={{ width: 32, height: 32, borderRadius: 8 }}><Icon size={16} aria-hidden="true" /></span>
                <span className="bv-caption">Part {i + 1}</span>
              </div>
              <h3 className="bv-h2" style={{ fontSize: 15 }}>{title}</h3>
              <p className="bv-sub" style={{ marginTop: 4 }}>{body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
