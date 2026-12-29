"use client";
import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthFrame, AuthHead, Field } from '@/components/auth/AuthFrame';
import { NeonButton } from '@/components/shared';
import { useAuth } from '@/contexts/AuthContext';

// The link ends in #token. The part after # stays in the browser, so it is never sent along with the page request.
const TOKEN = /^#([\w-]{43})$/;
const onHash = (tell) => { window.addEventListener('hashchange', tell); return () => window.removeEventListener('hashchange', tell); };

export default function ResetPage() {
  const router = useRouter();
  const { resetPassword } = useAuth();
  const hash = useSyncExternalStore(onHash, () => window.location.hash, () => null);
  const [values, setValues] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(null); // the link that failed, so a newer one in this tab still works
  const [saving, setSaving] = useState(false);

  const set = (key) => (e) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((now) => ({ ...now, [key]: undefined }));
    setError('');
  };

  const save = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (values.password.length < 8) { setErrors({ password: 'Password must be at least 8 characters' }); return; }
    if (values.password !== values.confirm) { setErrors({ confirm: 'Passwords do not match' }); return; }
    setSaving(true);
    try {
      await resetPassword({ token: hash.match(TOKEN)[1], password: values.password });
      router.replace('/dashboard');
    } catch (err) {
      if (err.code === 'reset_expired') setExpired(hash);
      else if (err.fields?.password) setErrors(err.fields);
      else setError(err.message);
      setSaving(false);
    }
  };

  if (hash === null) return <AuthFrame />; // drawn on the server, where the link is not known

  return (
    <AuthFrame>
      {expired === hash || !TOKEN.test(hash) ? (
        <div className="bv-auth-form" role="alert">
          <AuthHead title="This link no longer works" sub="Links work once, for 30 minutes. Ask for a new one." />
          <Link href="/auth?mode=forgot" className="bv-btn bv-btn--primary bv-btn--lg">Send a new link</Link>
        </div>
      ) : (
        <form className="bv-auth-form" onSubmit={save} noValidate>
          <AuthHead title="Choose a new password" sub="Your other devices will be signed out." />
          {error && <div className="bv-alert bv-alert--error" role="alert">{error}</div>}
          <Field id="password" label="New password" type="password" autoComplete="new-password" value={values.password} error={errors.password} onChange={set('password')} />
          <Field id="confirm" label="Confirm new password" type="password" autoComplete="new-password" value={values.confirm} error={errors.confirm} onChange={set('confirm')} />
          <NeonButton type="submit" size="lg" disabled={saving} style={{ width: '100%' }}>{saving ? 'Saving…' : 'Save and sign in'}</NeonButton>
        </form>
      )}
    </AuthFrame>
  );
}
