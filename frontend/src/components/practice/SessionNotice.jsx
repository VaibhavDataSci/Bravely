import React from 'react';
import { FileText, Lock, Mic, MicOff, SlidersHorizontal, Trash2, TrendingUp, Check, WifiOff } from 'lucide-react';
import styles from './SessionNotice.module.css';

const NOTICES = {
  ask: {
    icon: Mic,
    title: 'Next, your browser will ask for the microphone',
    body: 'Bravely listens only while you record an answer.',
    steps: [[FileText, 'Groq, our speech service, turns your voice into text.'], [Trash2, 'Bravely doesn’t keep the recording.'], [TrendingUp, 'The text is saved in your reports.']],
  },
  blocked: {
    icon: MicOff,
    title: 'Your microphone is blocked',
    body: 'Your browser is stopping Bravely from hearing you. To allow it:',
    steps: [[Lock, 'Select the icon beside the web address.'], [SlidersHorizontal, 'Find Microphone in the site settings.'], [Check, 'Choose Allow, then come back here.']],
  },
  missing: { icon: MicOff, title: 'No microphone found', body: 'Connect a microphone or headset, then try again.' },
  unsupported: { icon: MicOff, title: 'This browser can’t record audio', body: 'Open Bravely in a recent version of Chrome, Edge, Firefox or Safari.' },
  failed: { icon: MicOff, title: 'The microphone didn’t start', body: 'Another app may be using it. Close that app, then try again.' },
  unsent: { icon: WifiOff, title: 'Your answer didn’t send' },
};

/** A full-screen explanation inside the interview: what happened, and what to do now. */
export function SessionNotice({ kind, body, primary, secondary }) {
  const notice = NOTICES[kind];
  const Icon = notice.icon;
  return (
    <div className={styles.notice} role={kind === 'ask' ? undefined : 'alert'}>
      <div className={styles.text}>
        <Icon size={40} strokeWidth={1.75} aria-hidden="true" />
        <h1>{notice.title}</h1>
        <p>{body || notice.body}</p>
        {notice.steps && (
          <ol>
            {notice.steps.map(([StepIcon, text]) => <li key={text}><StepIcon size={20} strokeWidth={1.75} aria-hidden="true" />{text}</li>)}
          </ol>
        )}
      </div>
      <div className={styles.actions}>
        <button type="button" className="bv-btn bv-btn--primary" onClick={primary.onClick} disabled={primary.disabled}>{primary.label}</button>
        {secondary && <button type="button" className="bv-btn bv-btn--ghost" onClick={secondary.onClick}>{secondary.label}</button>}
      </div>
    </div>
  );
}
