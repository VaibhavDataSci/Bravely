"use client";
import React, { useEffect, useRef, useState } from 'react';
import { Ban, Flag } from 'lucide-react';
import { api } from '@/lib/api';
import styles from './lobby.module.css';

const REASONS = [
  ['sexual', 'Nudity or sexual'],
  ['abuse', 'Abuse or threats'],
  ['minor', 'Looks under 18'],
  ['spam', 'Spam or selling'],
  ['other', 'Something else'],
];

function Pick({ legend, name, options, value, onChange, error }) {
  return (
    <fieldset className={styles.pick} aria-describedby={error ? `${name}-err` : undefined}>
      <legend>{legend}</legend>
      <div>
        {options.map(([id, text]) => (
          <label key={id}><input type="radio" name={name} className="sr-only" checked={value === id} onChange={() => onChange(id)} />{text}</label>
        ))}
      </div>
      {error && <p id={`${name}-err`} className="bv-field-error" role="alert">{error}</p>}
    </fieldset>
  );
}

/**
 * Report or block somebody in a call with strangers. `people` is everyone who can be picked: [{ id, label }].
 * The page behind is covered, so nobody has to keep looking at the person while they choose.
 */
export function ReportDialog({ people, onClose, onSend }) {
  const ref = useRef(null);
  const [who, setWho] = useState(people.length === 1 ? people[0].id : null);
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);

  const send = (report) => {
    const next = { who: who === null && 'Pick a person', reason: report && !reason && 'Pick what happened' };
    setErrors(next);
    if (!next.who && !next.reason) onSend({ who, ...(report ? { reason, note: note.trim() } : {}) });
  };

  return (
    <dialog ref={ref} className={`${styles.dialog} ${styles.report}`} aria-labelledby="report-h" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); send(true); }}>
        <div>
          <h2 id="report-h" className="bv-h2">Report or block{people.length === 1 ? ` ${people[0].label}` : ''}</h2>
          <p className="bv-sub">Your camera and microphone are off while this is open.</p>
        </div>
        {people.length > 1 && <Pick legend="Who?" name="who" options={people.map((p) => [p.id, p.label])} value={who} error={errors.who} onChange={(id) => { setWho(id); setErrors({}); }} />}
        <Pick legend="What happened?" name="reason" options={REASONS} value={reason} error={errors.reason} onChange={(id) => { setReason(id); setErrors({}); }} />
        <div className="bv-field" style={{ width: '100%' }}>
          <label className="bv-label" htmlFor="report-note">Anything else? (optional)</label>
          <textarea id="report-note" className={`bv-input ${styles.note}`} maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="bv-caption">Both end the call for you. We don&apos;t tell them it was you.</p>
        <div className={styles.dialogActions}>
          <button type="button" className="bv-btn bv-btn--ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="bv-btn bv-btn--secondary" onClick={() => send(false)}>Just block</button>
          <button type="submit" className="bv-btn bv-btn--danger">Report and block</button>
        </div>
      </form>
    </dialog>
  );
}

/**
 * Everything a call page needs: `button` for the call controls, `dialog`, `open` while it shows,
 * and `ended`, which replaces the page once the person has left.
 */
export function useReport({ roomId, people, onBack, backText }) {
  const [open, setOpen] = useState(false);
  const [end, setEnd] = useState(null); // { text, retry } after leaving

  // The call is taken off the page first, so camera and microphone stop before anything else happens.
  const send = async ({ who, reason, note }) => {
    setOpen(false);
    setEnd({ text: 'Leaving the call' });
    const what = reason ? 'report' : 'block';
    try {
      await api(`/api/peers/${what}`, { method: 'POST', body: { roomId, who, ...(reason ? { reason, note } : {}) } });
      setEnd({ text: reason ? 'Reported and blocked. Thank you.' : 'Blocked.', sub: "You won't meet each other again." });
    } catch (err) {
      setEnd({ text: 'You left the call.', sub: err.message, retry: err.status === 404 ? null : () => send({ who, reason, note }) });
    }
  };

  return {
    open,
    button: people.length > 0 && (
      <button type="button" className="bv-btn bv-btn--secondary" style={{ height: 48, borderRadius: 999 }} onClick={() => setOpen(true)}>
        <Flag size={18} aria-hidden="true" /> Report or block
      </button>
    ),
    dialog: open && <ReportDialog people={people} onClose={() => setOpen(false)} onSend={send} />,
    ended: end && (
      <main className={styles.ended}>
        <span className="bv-icon-tile" aria-hidden="true"><Ban size={20} /></span>
        <div role="status"><p className="bv-h2">{end.text}</p>{end.sub && <p className="bv-sub">{end.sub}</p>}</div>
        <div className={styles.endedActions}>
          {end.retry && <button type="button" className="bv-btn bv-btn--primary" onClick={end.retry}>Try again</button>}
          <button type="button" className={`bv-btn ${end.retry ? 'bv-btn--secondary' : 'bv-btn--primary'}`} onClick={onBack}>{backText}</button>
        </div>
      </main>
    ),
  };
}
