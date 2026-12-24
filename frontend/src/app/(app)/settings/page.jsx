"use client";
import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle, Check, LogOut, Monitor, Moon, Palette, ShieldCheck, Sun, UserRound, UserRoundCog } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { getThemePref, setThemePref } from '@/lib/theme';
import styles from './Settings.module.css';

const TABS = [
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'security', label: 'Security', icon: ShieldCheck },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'account', label: 'Account', icon: UserRoundCog },
];

function Field({ label, error, hint, children, id }) {
  return (
    <div className="bv-field">
      <label className="bv-label" htmlFor={id}>{label}</label>
      {children}
      {error ? <p className="bv-field-error" id={`${id}-err`}>{error}</p> : hint ? <p className="bv-caption">{hint}</p> : null}
    </div>
  );
}

function Saved({ show, text = 'Saved' }) {
  return <span className={styles.saved} role="status" aria-live="polite">{show && <><Check size={14} aria-hidden="true" /> {text}</>}</span>;
}

function ProfileTab() {
  const { user, refreshUser } = useAuth();
  const uid = useId();
  const [name, setName] = useState(user?.name || '');
  const [state, setState] = useState({ saving: false, saved: false, error: '' });
  const dirty = name.trim() !== (user?.name || '');

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setState({ saving: false, saved: false, error: 'Enter your name' }); return; }
    setState({ saving: true, saved: false, error: '' });
    try {
      await api('/api/settings/profile', { method: 'PATCH', body: { name: name.trim() } });
      await refreshUser();
      setState({ saving: false, saved: true, error: '' });
    } catch (err) {
      setState({ saving: false, saved: false, error: err instanceof ApiError ? (err.fields?.name || err.message) : 'Could not save. Try again.' });
    }
  };

  return (
    <form className="bv-card" onSubmit={submit} noValidate>
      <h2 className="bv-h2">Profile</h2>
      <p className="bv-sub" style={{ marginBottom: 20 }}>How you appear in Bravely and in peer rooms.</p>
      <div className={styles.avatarRow}>
        <span className={styles.avatar} aria-hidden="true">{(user?.name || '?').charAt(0).toUpperCase()}</span>
        <div><strong>{user?.name}</strong><p className="bv-caption">Your initial is used as your avatar.</p></div>
      </div>
      <div className={styles.fields}>
        <Field id={`${uid}-name`} label="Display name" error={state.error}>
          <input id={`${uid}-name`} className="bv-input" value={name} maxLength={80} autoComplete="name"
            aria-invalid={Boolean(state.error)} aria-describedby={state.error ? `${uid}-name-err` : undefined}
            onChange={(e) => { setName(e.target.value); setState((s) => ({ ...s, saved: false, error: '' })); }} />
        </Field>
        <Field id={`${uid}-email`} label="Email" hint="Used to sign in. Changing your email is not available yet.">
          <input id={`${uid}-email`} className="bv-input" value={user?.email || ''} readOnly disabled />
        </Field>
      </div>
      <div className={styles.actions}>
        <button type="submit" className="bv-btn bv-btn--primary" disabled={!dirty || state.saving}>{state.saving ? 'Saving…' : 'Save changes'}</button>
        <Saved show={state.saved} />
      </div>
    </form>
  );
}

function SecurityTab() {
  const uid = useId();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ saving: false, saved: false, error: '' });
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: '' })); setState((s) => ({ ...s, saved: false })); };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.currentPassword) next.currentPassword = 'Enter your current password';
    if (form.newPassword.length < 8) next.newPassword = 'Use at least 8 characters';
    if (form.confirm !== form.newPassword) next.confirm = 'Passwords do not match';
    setErrors(next);
    if (Object.keys(next).length) return;
    setState({ saving: true, saved: false, error: '' });
    try {
      await api('/api/settings/password', { method: 'POST', body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setState({ saving: false, saved: true, error: '' });
    } catch (err) {
      if (err instanceof ApiError && err.fields && Object.keys(err.fields).length) setErrors(err.fields);
      setState({ saving: false, saved: false, error: err instanceof ApiError ? err.message : 'Could not update your password.' });
    }
  };

  const input = (k, label, auto) => (
    <Field id={`${uid}-${k}`} label={label} error={errors[k]}>
      <input id={`${uid}-${k}`} type="password" className="bv-input" value={form[k]} autoComplete={auto}
        aria-invalid={Boolean(errors[k])} aria-describedby={errors[k] ? `${uid}-${k}-err` : undefined} onChange={set(k)} />
    </Field>
  );

  return (
    <form className="bv-card" onSubmit={submit} noValidate>
      <h2 className="bv-h2">Password</h2>
      <p className="bv-sub" style={{ marginBottom: 20 }}>Use at least 8 characters. A phrase of a few words is strong and easy to remember.</p>
      <div className={styles.fields}>
        {input('currentPassword', 'Current password', 'current-password')}
        {input('newPassword', 'New password', 'new-password')}
        {input('confirm', 'Confirm new password', 'new-password')}
      </div>
      {state.error && !Object.values(errors).some(Boolean) && <p className="bv-alert bv-alert--error" role="alert" style={{ marginTop: 16 }}>{state.error}</p>}
      <div className={styles.actions}>
        <button type="submit" className="bv-btn bv-btn--primary" disabled={state.saving}>{state.saving ? 'Updating…' : 'Update password'}</button>
        <Saved show={state.saved} text="Password updated" />
      </div>
    </form>
  );
}

const THEME_OPTIONS = [
  { id: 'system', label: 'System', icon: Monitor, hint: 'Match your device' },
  { id: 'dark', label: 'Dark', icon: Moon, hint: 'Easier in dim rooms' },
  { id: 'light', label: 'Light', icon: Sun, hint: 'Easier in bright rooms' },
];

function AppearanceTab() {
  // Read after mount: localStorage does not exist during server rendering.
  const [theme, setTheme] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => setTheme(getThemePref()), 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <section className="bv-card" aria-labelledby="theme-h">
      <h2 id="theme-h" className="bv-h2">Theme</h2>
      <p className="bv-sub" style={{ marginBottom: 20 }}>Saved on this device.</p>
      <div role="radiogroup" aria-labelledby="theme-h" className={styles.themes}>
        {THEME_OPTIONS.map((o) => {
          const Icon = o.icon;
          const selected = theme === o.id;
          return (
            <button key={o.id} type="button" role="radio" aria-checked={selected} className={styles.theme} data-selected={selected}
              onClick={() => setTheme(setThemePref(o.id))}>
              <span className={styles.preview} data-variant={o.id} aria-hidden="true"><span /><span /><span /></span>
              <span className={styles.themeLabel}><Icon size={15} aria-hidden="true" /> {o.label}</span>
              <span className="bv-caption">{o.hint}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function AccountTab() {
  const { user, logout } = useAuth();
  const uid = useId();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [state, setState] = useState({ busy: false, error: '' });

  const remove = async (e) => {
    e.preventDefault();
    if (!password) { setState({ busy: false, error: 'Enter your password to confirm' }); return; }
    setState({ busy: true, error: '' });
    try {
      await api('/api/settings/account', { method: 'DELETE', body: { password } });
      logout();
    } catch (err) {
      setState({ busy: false, error: err instanceof ApiError ? (err.fields?.password || err.message) : 'Could not delete your account.' });
    }
  };

  const since = user?.createdAt ? new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section className="bv-card">
        <h2 className="bv-h2">Account</h2>
        <dl className={styles.dl}>
          <div><dt>Email</dt><dd>{user?.email}</dd></div>
          <div><dt>Plan</dt><dd style={{ textTransform: 'capitalize' }}>{user?.plan || 'free'}</dd></div>
          {since && <div><dt>Member since</dt><dd>{since}</dd></div>}
        </dl>
        <button type="button" className="bv-btn bv-btn--secondary" onClick={logout} style={{ marginTop: 16 }}><LogOut size={16} aria-hidden="true" /> Sign out</button>
      </section>

      <section className={`bv-card ${styles.danger}`} aria-labelledby="danger-h">
        <h2 id="danger-h" className="bv-h2" style={{ color: 'var(--bv-error)' }}>Delete account</h2>
        <p className="bv-sub" style={{ marginTop: 4 }}>This permanently deletes your account, every practice session and your progress. It cannot be undone.</p>
        {!confirming ? (
          <button type="button" className="bv-btn bv-btn--danger" style={{ marginTop: 16 }} onClick={() => setConfirming(true)}>Delete my account</button>
        ) : (
          <form onSubmit={remove} noValidate className={styles.fields} style={{ marginTop: 16 }}>
            <div className="bv-alert bv-alert--error" style={{ display: 'flex', gap: 8 }}>
              <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} /> Enter your password to confirm. Your data is deleted straight away.
            </div>
            <Field id={`${uid}-pw`} label="Password" error={state.error}>
              <input id={`${uid}-pw`} type="password" className="bv-input" autoComplete="current-password" value={password}
                aria-invalid={Boolean(state.error)} aria-describedby={state.error ? `${uid}-pw-err` : undefined}
                onChange={(e) => { setPassword(e.target.value); setState({ busy: false, error: '' }); }} />
            </Field>
            <div className={styles.actions}>
              <button type="submit" className="bv-btn bv-btn--danger" disabled={state.busy}>{state.busy ? 'Deleting…' : 'Permanently delete'}</button>
              <button type="button" className="bv-btn bv-btn--ghost" onClick={() => { setConfirming(false); setPassword(''); setState({ busy: false, error: '' }); }}>Cancel</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

const PANELS = { profile: ProfileTab, security: SecurityTab, appearance: AppearanceTab, account: AccountTab };

export default function SettingsPage() {
  const [tab, setTab] = useState('profile');
  const Panel = PANELS[tab];

  const onKeyDown = (e) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (i - 1 + TABS.length) % TABS.length : null;
    if (next == null) return;
    e.preventDefault();
    setTab(TABS[next].id);
    document.getElementById(`tab-${TABS[next].id}`)?.focus();
  };

  return (
    <div className="bv-page">
      <header>
        <h1 className="bv-h1">Settings</h1>
        <p className="bv-sub" style={{ marginTop: 6 }}>Manage your profile, security and how Bravely looks.</p>
      </header>
      <div className={styles.layout}>
        <div role="tablist" aria-label="Settings sections" aria-orientation="vertical" className={styles.tabs} onKeyDown={onKeyDown}>
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = t.id === tab;
            return (
              <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" aria-selected={active} aria-controls="settings-panel"
                tabIndex={active ? 0 : -1} className={styles.tab} data-active={active} onClick={() => setTab(t.id)}>
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" /> {t.label}
              </button>
            );
          })}
        </div>
        <div id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={styles.panel}>
          <Panel />
        </div>
      </div>
    </div>
  );
}
