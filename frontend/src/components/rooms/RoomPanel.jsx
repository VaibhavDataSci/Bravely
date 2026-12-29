"use client";
import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, UserRound } from 'lucide-react';
import styles from './lobby.module.css';

// Side panel for live peer and group rooms. Everything here stays in the browser:
// nothing is recorded or scored, so the panel never shows made-up analysis.

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function RoomPanel({ title, subtitle, children, footer }) {
  return (
    <aside className="bv-room-panel" aria-label={title}>
      <header className="bv-room-panel-head">
        <h2 className="bv-h2">{title}</h2>
        {subtitle && <p className="bv-caption">{subtitle}</p>}
      </header>
      <div className="bv-room-panel-body">{children}</div>
      {footer && <div className="bv-room-panel-foot">{footer}</div>}
      <style>{`
        .bv-room-panel { display: flex; flex-direction: column; min-height: 0; border-left: 1px solid var(--bv-border-subtle); background: var(--bv-s1); }
        .bv-room-panel-head { padding: 18px 20px 14px; border-bottom: 1px solid var(--bv-border-subtle); }
        .bv-room-panel-body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 16px; }
        .bv-room-panel-foot { padding: 14px 20px; border-top: 1px solid var(--bv-border-subtle); }
        .bv-room-section { display: flex; flex-direction: column; gap: 10px; }
        .bv-room-label { font-size: 14px; font-weight: 600; color: var(--bv-t3); }
        .bv-room-box { padding: 14px; border-radius: var(--bv-r-lg); border: 1px solid var(--bv-border-subtle); background: var(--bv-s2); }
        .bv-room-q { font-size: 15px; line-height: 1.5; font-weight: 500; color: var(--bv-t1); }
        .bv-room-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .bv-room-time { font-size: 28px; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: var(--bv-t1); }
        .bv-room-time[data-over="true"] { color: var(--bv-warning); }
        .bv-room-check { list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 14px; color: var(--bv-t2); }
        .bv-room-check label { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; }
        .bv-room-check input { margin-top: 2px; accent-color: var(--bv-brand); width: 15px; height: 15px; }
        .bv-room-notes { width: 100%; min-height: 110px; resize: vertical; padding: 10px 12px; border-radius: var(--bv-r); border: 1px solid var(--bv-border); background: var(--bv-s0); color: var(--bv-t1); font: inherit; font-size: 15px; line-height: 1.5; }
        @media (max-width: 1023px) { .bv-room-panel { border-left: 0; border-top: 1px solid var(--bv-border-subtle); max-height: 40svh; } }
      `}</style>
    </aside>
  );
}

/** Counts up while running. `limit` (seconds) turns the time amber once passed. */
export function Stopwatch({ label = 'Answer timer', limit }) {
  const [secs, setSecs] = useState(0);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  return (
    <section className="bv-room-section">
      <span className="bv-room-label">{label}</span>
      <div className="bv-room-box bv-room-row">
        <span className="bv-room-time" data-over={Boolean(limit && secs > limit)} role="timer" aria-live="off">{fmt(secs)}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="bv-btn bv-btn--secondary bv-btn--sm" onClick={() => setRunning((r) => !r)} aria-pressed={running}>
            {running ? <><Pause size={14} aria-hidden="true" /> Pause</> : <><Play size={14} aria-hidden="true" /> Start</>}
          </button>
          <button type="button" className="bv-icon-btn" onClick={() => { setRunning(false); setSecs(0); }} aria-label="Reset timer"><RotateCcw size={15} aria-hidden="true" /></button>
        </div>
      </div>
      {limit && <span className="bv-caption">Aim for under {fmt(limit)}.</span>}
    </section>
  );
}

export function QuestionDeck({ questions }) {
  const [i, setI] = useState(0);
  return (
    <section className="bv-room-section" aria-label="Question deck">
      <div className="bv-room-row">
        <span className="bv-room-label">Ask next</span>
        <span className="bv-caption bv-num">{i + 1} / {questions.length}</span>
      </div>
      <div className="bv-room-box">
        <p className="bv-room-q" aria-live="polite">{questions[i]}</p>
      </div>
      <div className="bv-room-row">
        <button type="button" className="bv-btn bv-btn--ghost bv-btn--sm" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}><ChevronLeft size={14} aria-hidden="true" /> Previous</button>
        <button type="button" className="bv-btn bv-btn--secondary bv-btn--sm" onClick={() => setI((x) => Math.min(questions.length - 1, x + 1))} disabled={i === questions.length - 1}>Next <ChevronRight size={14} aria-hidden="true" /></button>
      </div>
    </section>
  );
}

export function Checklist({ label, items }) {
  const uid = useId();
  return (
    <section className="bv-room-section">
      <span className="bv-room-label">{label}</span>
      <ul className="bv-room-check">
        {items.map((item, n) => (
          <li key={item}><label htmlFor={`${uid}-${n}`}><input id={`${uid}-${n}`} type="checkbox" />{item}</label></li>
        ))}
      </ul>
    </section>
  );
}

export function Notes({ placeholder }) {
  const uid = useId();
  return (
    <section className="bv-room-section">
      <label className="bv-room-label" htmlFor={uid}>Private notes</label>
      <textarea id={uid} className="bv-room-notes" placeholder={placeholder} />
      <span className="bv-caption">Only you can see these. They are not saved after you leave.</span>
    </section>
  );
}

const adultKey = (userId) => `bv-adult-ok:${userId || 'me'}`;

/** Whether this person has already confirmed the 18+ notice on this device. */
export function isAdultOk(userId) {
  try { return localStorage.getItem(adultKey(userId)) === '1'; } catch { return false; }
}

/** Shown before anyone meets a stranger on video. Mounting it opens it. */
export function StrangerDialog({ userId, onAccept, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);

  const submit = (e) => {
    e.preventDefault();
    try { localStorage.setItem(adultKey(userId), '1'); } catch { /* private mode: asked again next time */ }
    onAccept();
  };

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby="stranger-h" aria-describedby="stranger-p" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form onSubmit={submit}>
        <span className="bv-icon-tile" aria-hidden="true"><UserRound size={20} /></span>
        <h2 id="stranger-h" className="bv-h2">You will meet someone you don&apos;t know</h2>
        <p id="stranger-p" className="bv-sub">Never share private details. Video is direct between browsers, so the other person&apos;s device can see your internet address.</p>
        <label className={styles.check}>
          <input type="checkbox" required />
          I am 18 or older
        </label>
        <div className={styles.dialogActions}>
          <button type="button" className="bv-btn bv-btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="bv-btn bv-btn--primary">Continue</button>
        </div>
      </form>
    </dialog>
  );
}

/** `guard(action)` runs the action at once, or after the 18+ notice is accepted. */
export function useStrangerGate(userId) {
  const [pending, setPending] = useState(null);
  const guard = (action) => {
    if (isAdultOk(userId)) action();
    else setPending(() => action);
  };
  const dialog = pending && (
    <StrangerDialog userId={userId} onClose={() => setPending(null)} onAccept={() => { const action = pending; setPending(null); action(); }} />
  );
  return [guard, dialog];
}
