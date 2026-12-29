import React, { useEffect, useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import styles from './Settings.module.css';

export function Saved({ text }) {
  return <span className={styles.saved} role="status">{text && <><Check size={16} aria-hidden="true" /> {text}</>}</span>;
}

/**
 * One setting on one ruled line: its name, what it is now, and one thing to do.
 * With children, the button opens a form in place: children(close), where close('Saved') also says so on the line.
 * With onAction, the button does the thing at once and the caller says how it went.
 */
export function Row({ label, value, action, actionLabel, onAction, busy = false, note = '', error = '', danger = false, children }) {
  const id = useId();
  const button = useRef(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState('');
  const close = (text = '') => { setOpen(false); setDone(text); };
  // When the form goes away, the keyboard goes back to where it came from.
  useEffect(() => {
    if (!open) return undefined;
    const from = button.current;
    return () => from?.focus();
  }, [open]);
  return (
    <li className={styles.row} data-open={open} data-danger={danger}>
      <h3 id={`${id}-name`}>{label}</h3>
      <div className={styles.value}>{value}<Saved text={note || done} /></div>
      {action && (
        <button ref={button} type="button" className={styles.action} disabled={busy} aria-label={open ? undefined : actionLabel}
          aria-expanded={children ? open : undefined} aria-controls={children && open ? `${id}-form` : undefined}
          onClick={() => { if (!children) onAction(); else if (open) close(); else { setDone(''); setOpen(true); } }}>
          {open ? 'Close' : action}
        </button>
      )}
      {error && <p className={styles.problem} role="alert">{error}</p>}
      {open && children && <div id={`${id}-form`} className={styles.form} role="group" aria-labelledby={`${id}-name`}>{children(close)}</div>}
    </li>
  );
}
