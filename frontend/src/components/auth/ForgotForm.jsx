"use client";
import React, { useEffect, useRef, useState } from 'react';
import { MailCheck } from 'lucide-react';
import { NeonButton } from '@/components/shared';
import { api } from '@/lib/api';
import { AuthHead, Field } from './AuthFrame';

/** Asks for an address and sends a link. It never says whether the address has an account. */
export default function ForgotForm({ email: known = '', onBack }) {
  const [email, setEmail] = useState(known);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [sending, setSending] = useState(false);
  const done = useRef(null);
  // The form is gone once the link is sent, so the message takes the focus.
  useEffect(() => { if (sentTo) done.current?.querySelector('h2')?.focus(); }, [sentTo]);

  const send = async (e) => {
    e.preventDefault();
    if (sending) return;
    const to = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { setFieldError('Enter a valid email address'); return; }
    setSending(true);
    setError('');
    try {
      await api('/api/auth/forgot', { method: 'POST', body: { email: to } });
      setSentTo(to);
    } catch (err) {
      setError(err.message);
    }
    setSending(false);
  };

  if (sentTo) {
    return (
      <div className="bv-auth-form bv-auth-done" ref={done} role="status">
        <AuthHead icon={<MailCheck size={40} strokeWidth={1.5} aria-hidden="true" />} title="Check your email" sub={`If ${sentTo} has an account, a link is on its way. It works for 30 minutes.`} />
        <NeonButton type="button" size="lg" style={{ width: '100%' }} onClick={onBack}>Back to sign in</NeonButton>
        <p className="bv-auth-switch">Nothing yet? Look in spam, or <button type="button" onClick={() => setSentTo('')}>try again</button></p>
      </div>
    );
  }

  return (
    <form className="bv-auth-form" onSubmit={send} noValidate>
      <AuthHead title="Forgot your password?" sub="We'll email you a link to choose a new one." />
      {error && <div className="bv-alert bv-alert--error" role="alert">{error}</div>}
      <Field id="email" label="Email" type="email" autoComplete="email" inputMode="email" value={email} error={fieldError} onChange={(e) => { setEmail(e.target.value); setFieldError(''); }} />
      <NeonButton type="submit" size="lg" disabled={sending} style={{ width: '100%' }}>{sending ? 'Sending…' : 'Send the link'}</NeonButton>
      <p className="bv-auth-switch">Remembered it? <button type="button" onClick={onBack}>Sign in</button></p>
    </form>
  );
}
