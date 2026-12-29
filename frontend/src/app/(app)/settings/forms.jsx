import React, { useId, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { GoogleButton } from '@/lib/googleSignIn';
import { Avatar } from '@/components/Avatar';
import styles from './Settings.module.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hasFields = (err) => Boolean(err?.fields && Object.keys(err.fields).length);
export const messageFor = (err, fallback) => (err instanceof ApiError ? err.message : fallback);

function TextInput({ id, label, error, ...props }) {
  return (
    <div className="bv-field">
      <label className="bv-label" htmlFor={id}>{label}</label>
      <input id={id} className="bv-input" aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-err` : undefined} {...props} />
      {error && <p className="bv-field-error" id={`${id}-err`} role="alert">{error}</p>}
    </div>
  );
}

const Problem = ({ text }) => text && <p className={styles.problem} role="alert">{text}</p>;

const WithGoogle = ({ text, clientId, onCredential }) => (
  <div className={styles.google}>
    <p>{text}</p>
    <GoogleButton clientId={clientId} onCredential={onCredential} />
  </div>
);

export function NameForm({ close }) {
  const { user, refreshUser } = useAuth();
  const uid = useId();
  const [name, setName] = useState(user?.name || '');
  const [state, setState] = useState({ saving: false, error: '' });
  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setState({ saving: false, error: 'Enter your name' }); return; }
    setState({ saving: true, error: '' });
    try {
      await api('/api/settings/profile', { method: 'PATCH', body: { name: name.trim() } });
      await refreshUser();
      close('Saved');
    } catch (err) {
      setState({ saving: false, error: err instanceof ApiError ? (err.fields?.name || err.message) : 'Could not save. Try again.' });
    }
  };
  return (
    <form onSubmit={submit} noValidate>
      <div className={styles.face}><Avatar name={name || user?.name} size={56} /><p>Your picture is drawn from your name.</p></div>
      <TextInput id={`${uid}-name`} label="Name" value={name} maxLength={80} autoComplete="name" autoFocus error={state.error}
        onChange={(e) => { setName(e.target.value); setState({ saving: false, error: '' }); }} />
      <button type="submit" className="bv-btn bv-btn--primary" disabled={name.trim() === (user?.name || '') || state.saving}>{state.saving ? 'Saving…' : 'Save'}</button>
    </form>
  );
}

export function EmailForm({ clientId, close }) {
  const { user, changeEmail } = useAuth();
  const uid = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ saving: false, error: '' });
  const byPassword = user?.hasPassword !== false;
  const edited = (key) => { setErrors((x) => ({ ...x, [key]: '' })); setState({ saving: false, error: '' }); };

  const save = async (proof) => {
    const next = {};
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address';
    else if (email.trim().toLowerCase() === user?.email) next.email = 'This is already your email';
    if (byPassword && !proof.currentPassword) next.currentPassword = 'Enter your current password';
    setErrors(next);
    if (Object.keys(next).length) return;
    setState({ saving: true, error: '' });
    try {
      await changeEmail({ email: email.trim(), ...proof });
      close('Email changed');
    } catch (err) {
      if (hasFields(err)) setErrors(err.fields);
      setState({ saving: false, error: hasFields(err) ? '' : messageFor(err, 'Could not change your email.') });
    }
  };

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (byPassword) save({ currentPassword: password }); }}>
      <TextInput id={`${uid}-email`} label="New email" type="email" autoComplete="email" autoFocus value={email} error={errors.email}
        onChange={(e) => { setEmail(e.target.value); edited('email'); }} />
      {byPassword && (
        <TextInput id={`${uid}-pw`} label="Current password" type="password" autoComplete="current-password" value={password} error={errors.currentPassword}
          onChange={(e) => { setPassword(e.target.value); edited('currentPassword'); }} />
      )}
      <Problem text={state.error} />
      {byPassword
        ? <button type="submit" className="bv-btn bv-btn--primary" disabled={!email.trim() || state.saving}>{state.saving ? 'Changing…' : 'Change email'}</button>
        : <WithGoogle text="Confirm with Google to change it." clientId={clientId} onCredential={(credential) => save({ credential })} />}
    </form>
  );
}

export function PasswordForm({ clientId, close }) {
  const { user, changePassword } = useAuth();
  const uid = useId();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ saving: false, error: '' });
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: '' })); setState({ saving: false, error: '' }); };
  // Someone who only signs in with Google proves it is them with Google, and gets a first password.
  const first = user?.hasPassword === false;

  const save = async (proof) => {
    const next = {};
    if (!first && !proof.currentPassword) next.currentPassword = 'Enter your current password';
    if (form.newPassword.length < 8) next.newPassword = 'Use at least 8 characters';
    if (form.confirm !== form.newPassword) next.confirm = 'Passwords do not match';
    setErrors(next);
    if (Object.keys(next).length) return;
    setState({ saving: true, error: '' });
    try {
      await changePassword({ ...proof, newPassword: form.newPassword });
      close(first ? 'Password set' : 'Password updated');
    } catch (err) {
      if (hasFields(err)) setErrors(err.fields);
      setState({ saving: false, error: hasFields(err) ? '' : messageFor(err, 'Could not save your password.') });
    }
  };

  const input = (k, label, auto, focus) => (
    <TextInput id={`${uid}-${k}`} label={label} type="password" autoComplete={auto} autoFocus={focus} value={form[k]} error={errors[k]} onChange={set(k)} />
  );

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (!first) save({ currentPassword: form.currentPassword }); }}>
      <p>{first ? 'At least 8 characters. Then you can also sign in with your email.' : 'At least 8 characters. Your other devices are signed out.'}</p>
      {!first && input('currentPassword', 'Current password', 'current-password', true)}
      {input('newPassword', 'New password', 'new-password', first)}
      {input('confirm', 'New password again', 'new-password')}
      <Problem text={state.error} />
      {first
        ? <WithGoogle text="Confirm with Google to save it." clientId={clientId} onCredential={(credential) => save({ credential })} />
        : <button type="submit" className="bv-btn bv-btn--primary" disabled={state.saving}>{state.saving ? 'Updating…' : 'Update password'}</button>}
    </form>
  );
}

export function GoogleForm({ clientId, close }) {
  const { refreshUser } = useAuth();
  const uid = useId();
  const [password, setPassword] = useState('');
  const [state, setState] = useState({ field: '', error: '' });
  const connect = async (credential) => {
    if (!password) { setState({ field: 'Enter your password first', error: '' }); return; }
    setState({ field: '', error: '' });
    try {
      await api('/api/settings/google', { method: 'POST', body: { credential, password } });
      await refreshUser();
      close();
    } catch (err) {
      const field = err?.fields?.password || '';
      setState({ field, error: field ? '' : messageFor(err, 'Could not connect Google.') });
    }
  };
  return (
    <form noValidate onSubmit={(e) => e.preventDefault()}>
      <TextInput id={`${uid}-pw`} label="Your Bravely password" type="password" autoComplete="current-password" autoFocus value={password} error={state.field}
        onChange={(e) => { setPassword(e.target.value); setState({ field: '', error: '' }); }} />
      <Problem text={state.error} />
      <WithGoogle text="Then choose your Google account." clientId={clientId} onCredential={connect} />
    </form>
  );
}

export function DeleteForm({ clientId, close }) {
  const { user, logout } = useAuth();
  const uid = useId();
  const byPassword = user?.hasPassword !== false;
  const [password, setPassword] = useState('');
  const [state, setState] = useState({ busy: false, error: '' });
  const remove = async (proof) => {
    if (byPassword && !proof.password) { setState({ busy: false, error: 'Enter your password to confirm' }); return; }
    setState({ busy: true, error: '' });
    try {
      await api('/api/settings/account', { method: 'DELETE', body: proof });
      logout();
    } catch (err) {
      setState({ busy: false, error: err instanceof ApiError ? (err.fields?.password || err.message) : 'Could not delete your account.' });
    }
  };
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (byPassword) remove({ password }); }}>
      <p>Everything is deleted straight away. It cannot be undone.</p>
      {byPassword && (
        <TextInput id={`${uid}-pw`} label="Your password" type="password" autoComplete="current-password" autoFocus value={password} error={state.error}
          onChange={(e) => { setPassword(e.target.value); setState({ busy: false, error: '' }); }} />
      )}
      {!byPassword && (clientId
        ? <WithGoogle text="Confirm with Google to delete it." clientId={clientId} onCredential={(credential) => remove({ credential })} />
        : <p>Deleting is not available right now.</p>)}
      {!byPassword && <Problem text={state.error} />}
      <div className={styles.pair}>
        {byPassword && <button type="submit" className="bv-btn bv-btn--danger" disabled={state.busy}>{state.busy ? 'Deleting…' : 'Delete for good'}</button>}
        <button type="button" className="bv-btn bv-btn--ghost" onClick={() => close()}>Keep my account</button>
      </div>
    </form>
  );
}
