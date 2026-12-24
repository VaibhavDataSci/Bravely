"use client";
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Copy, KeyRound, Link2, MessagesSquare, ShieldCheck, UserRoundCheck, UserRoundSearch, Video } from 'lucide-react';

// Room codes: 3 groups of 4 from an alphabet without look-alike characters (no 0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_RE = /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;

function newRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return [0, 4, 8].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

const normalise = (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-').slice(0, 14);

const STEPS = [
  { icon: Link2, title: 'Create a private room', body: 'You get a code and an invite link. Only people with the link can join.' },
  { icon: UserRoundSearch, title: 'Invite a partner', body: 'A friend, classmate or colleague. Send the link however you like.' },
  { icon: MessagesSquare, title: 'Take turns', body: 'One asks, one answers. Swap roles halfway so you both practise.' },
];

const ROLES = [
  { icon: UserRoundCheck, title: 'Candidate', body: 'Answer out loud. Use the STAR shape: situation, task, action, result.' },
  { icon: KeyRound, title: 'Interviewer', body: 'Ask one question at a time, follow up once, and note one strength and one fix.' },
];

export default function PeerPracticePage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const create = () => { setCreated(newRoomCode()); setCopied(false); };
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
    <div className="bv-page">
      <header>
        <h1 className="bv-h1">Peer practice</h1>
        <p className="bv-sub" style={{ marginTop: 6 }}>Practise a live mock interview with someone you know, over private video.</p>
      </header>

      <div className="bv-grid bv-grid--2-1">
        <section className="bv-card" aria-labelledby="create-h" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span className="bv-icon-tile" style={{ '--tile': 'var(--bv-peer)' }}><Video size={20} aria-hidden="true" /></span>
            <div>
              <h2 id="create-h" className="bv-h2">Start a room</h2>
              <p className="bv-caption">Up to 8 people. Camera and microphone required.</p>
            </div>
          </div>

          {!created ? (
            <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" style={{ alignSelf: 'flex-start' }} onClick={create}>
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

        <section className="bv-card" aria-labelledby="join-h">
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
              onChange={(e) => { setCode(normalise(e.target.value)); setError(''); }}
              style={{ letterSpacing: '0.06em', fontSize: 16 }}
            />
            {error && <p id="join-err" className="bv-field-error" role="alert">{error}</p>}
            <button type="submit" className="bv-btn bv-btn--secondary">Join room</button>
          </form>
        </section>
      </div>

      <section aria-labelledby="how-h">
        <h2 id="how-h" className="bv-h2" style={{ marginBottom: 12 }}>How it works</h2>
        <div className="bv-grid bv-grid--3">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <div key={s.title} className="bv-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <span className="bv-icon-tile" style={{ width: 32, height: 32, borderRadius: 8 }}><Icon size={16} aria-hidden="true" /></span>
                  <span className="bv-caption">Step {i + 1}</span>
                </div>
                <h3 className="bv-h2" style={{ fontSize: 15 }}>{s.title}</h3>
                <p className="bv-sub" style={{ marginTop: 4 }}>{s.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      <div className="bv-grid bv-grid--2-1">
        <section className="bv-card" aria-labelledby="roles-h">
          <h2 id="roles-h" className="bv-h2" style={{ marginBottom: 14 }}>Roles</h2>
          <div className="bv-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {ROLES.map((r) => {
              const Icon = r.icon;
              return (
                <div key={r.title} style={{ display: 'flex', gap: 12 }}>
                  <span className="bv-icon-tile" style={{ width: 36, height: 36, borderRadius: 9, '--tile': 'var(--bv-peer)' }}><Icon size={17} aria-hidden="true" /></span>
                  <div><h3 className="bv-h2" style={{ fontSize: 15 }}>{r.title}</h3><p className="bv-sub" style={{ marginTop: 2 }}>{r.body}</p></div>
                </div>
              );
            })}
          </div>
        </section>
        <section className="bv-card" aria-labelledby="safe-h">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <ShieldCheck size={18} aria-hidden="true" style={{ color: 'var(--bv-success)' }} />
            <h2 id="safe-h" className="bv-h2">Private by design</h2>
          </div>
          <p className="bv-sub">Video goes directly between browsers. Bravely only connects you and does not record peer calls.</p>
        </section>
      </div>
    </div>
  );
}
