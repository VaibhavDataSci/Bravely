"use client";
import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { api } from '@/lib/api';
import { getPrefs, goalById } from '@/lib/prefs';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useGoogleClientId } from '@/lib/googleSignIn';
import { getThemePref, setThemePref } from '@/lib/theme';
import { Intro } from '@/components/intro/Intro';
import { Scene } from '@/components/Scene';
import { DeleteForm, EmailForm, GoogleForm, messageFor, NameForm, PasswordForm } from './forms';
import { Row } from './Row';
import styles from './Settings.module.css';

const THEMES = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'Same as my device' },
];

/** The same room by day and in the evening. */
function Look() {
  // Read after mount: localStorage does not exist during server rendering.
  const [theme, setTheme] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => setTheme(getThemePref()), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <fieldset className={styles.look}>
      <legend>How it looks</legend>
      {THEMES.map((o) => (
        <label key={o.id}>
          <input type="radio" name="theme" className="sr-only" checked={theme === o.id} onChange={() => setTheme(setThemePref(o.id))} />
          <span className={styles.view} data-look={o.id} aria-hidden="true"><i><Check size={16} strokeWidth={3} /></i></span>
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

function OtherDevices() {
  const { signOutOthers } = useAuth();
  const [state, setState] = useState({ busy: false, note: '', error: '' });
  const run = async () => {
    setState({ busy: true, note: '', error: '' });
    try { await signOutOthers(); setState({ busy: false, note: 'Signed out', error: '' }); } catch (err) { setState({ busy: false, note: '', error: messageFor(err, 'Could not sign out your other devices.') }); }
  };
  return <Row label="Other devices" value="Left Bravely open somewhere?" action="Sign them out" onAction={run} {...state} />;
}

/** Only shown to somebody who has blocked someone. */
function Blocked() {
  const [blocks, setBlocks] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let gone = false;
    api('/api/peers/blocks').then((r) => { if (!gone) setBlocks(r?.blocks ?? []); }, () => { /* the rest of the page still works */ });
    return () => { gone = true; };
  }, []);
  const lift = async (key) => {
    setError('');
    try { await api(`/api/peers/blocks/${key}`, { method: 'DELETE' }); } catch (err) { if (err?.status !== 404) { setError(messageFor(err, 'Could not unblock.')); return; } }
    setBlocks((all) => all.filter((b) => b.key !== key));
  };
  if (!blocks.length) return null;
  return (
    <Row label="Blocked people" value={`${blocks.length} ${blocks.length === 1 ? 'person' : 'people'}, never matched with you`} action="Show" actionLabel="Show blocked people" error={error}>
      {() => (
        <ul className={styles.blocked}>
          {blocks.map((b) => (
            <li key={b.key}>
              <span><b>{b.name}</b> since {new Date(b.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
              <button type="button" className={styles.action} aria-label={`Unblock ${b.name}`} onClick={() => lift(b.key)}>Unblock</button>
            </li>
          ))}
        </ul>
      )}
    </Row>
  );
}

function MyData() {
  const [state, setState] = useState({ busy: false, note: '', error: '' });
  const download = async () => {
    setState({ busy: true, note: '', error: '' });
    try {
      const data = await api('/api/settings/export');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'bravely-my-data.json' });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState({ busy: false, note: 'Downloaded', error: '' });
    } catch (err) { setState({ busy: false, note: '', error: messageFor(err, 'Could not prepare your data.') }); }
  };
  return <Row label="Your data" value="Answers, code, scores and resume in one file" action={state.busy ? 'Preparing…' : 'Download'} actionLabel="Download your data" onAction={download} {...state} />;
}

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const clientId = useGoogleClientId();
  const router = useRouter();
  const prefs = getPrefs(user);
  const [intro, setIntro] = useState(false);
  const byPassword = user?.hasPassword !== false;
  // Without a password, only Google can prove who is asking.
  const canProve = byPassword || clientId;
  const since = user?.createdAt ? new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null;

  return (
    <>
      <Scene room="lamp" short>
        <h1 className="bv-scene-title">Settings</h1>
      </Scene>
      <div className="bv-page">
        <div className={styles.sheet}>
          <Look />
          <div className={styles.lists}>
            <section aria-labelledby="you-h">
              <h2 id="you-h">You</h2>
              <ul>
                <Row label="Name" value={user?.name} action="Change" actionLabel="Change your name">{(close) => <NameForm close={close} />}</Row>
                <Row label="Email" value={user?.email} action={canProve && 'Change'} actionLabel="Change your email">{(close) => <EmailForm clientId={clientId} close={close} />}</Row>
              </ul>
            </section>
            <section aria-labelledby="in-h">
              <h2 id="in-h">Signing in</h2>
              <ul>
                <Row label="Password" value={byPassword ? 'Set' : 'None yet. You sign in with Google.'} action={canProve && (byPassword ? 'Change' : 'Set one')} actionLabel={byPassword ? 'Change your password' : 'Set a password'}>
                  {(close) => <PasswordForm clientId={clientId} close={close} />}
                </Row>
                {clientId && (user?.hasGoogle
                  ? <Row key="on" label="Google" value="Connected" />
                  : <Row key="off" label="Google" value="Not connected" action="Connect" actionLabel="Connect Google">{(close) => <GoogleForm clientId={clientId} close={close} />}</Row>)}
                <Row label="This device" value="Signed in now" action="Sign out" onAction={logout} />
                <OtherDevices />
                <Blocked />
              </ul>
            </section>
            <section aria-labelledby="account-h">
              <h2 id="account-h">Your account</h2>
              <ul>
                <Row label="Plan" value={<><span className={styles.plan}>{user?.plan || 'free'}</span>{since && `, since ${since}`}</>} />
                <Row label="Practice goal" value={prefs.onboarded ? `${goalById(prefs.goal)?.label ?? 'Not chosen'}, ${prefs.dailyMinutes} minutes a day` : 'Not set up yet'} action={prefs.onboarded ? 'Change' : 'Set up'} actionLabel="Change your practice goal" onAction={() => router.push('/onboarding')} />
                <Row label="Intro film" value="What Bravely does" action="Watch" actionLabel="Watch the intro film" onAction={() => setIntro(true)} />
                <MyData />
                <Row label="Delete account" value="Every session and all progress" action="Delete" actionLabel="Delete your account" danger>{(close) => <DeleteForm clientId={clientId} close={close} />}</Row>
              </ul>
            </section>
          </div>
        </div>
      </div>
      {intro && <Intro onClose={() => setIntro(false)} />}
    </>
  );
}
