"use client";
import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { NeonButton } from '@/components/shared';
import { AuthFrame, AuthHead, Field } from '@/components/auth/AuthFrame';
import ForgotForm from '@/components/auth/ForgotForm';
import { useAuth } from '@/contexts/AuthContext';
import { emailFromCredential, GoogleButton, useAuthConfig } from '@/lib/googleSignIn';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Only a path on this site. Browsers drop tabs and newlines from URLs, so those could smuggle in a second slash.
const safeNext = (next) => (next && /^\/(?![\/\\])/.test(next) && !/[\t\n\r]/.test(next) ? next : '/dashboard');

function validate(mode, { name, email, password, confirm }) {
  const errors = {};
  if (mode === 'signup' && !name.trim()) errors.name = 'Enter your name';
  if (!EMAIL_RE.test(email.trim())) errors.email = 'Enter a valid email address';
  if (mode === 'signup') {
    if (password.length < 8) errors.password = 'Password must be at least 8 characters';
    else if (password !== confirm) errors.confirm = 'Passwords do not match';
  } else if (!password) {
    errors.password = 'Enter your password';
  }
  return errors;
}

export default function AuthPage() {
  return <Suspense><AuthScreen /></Suspense>;
}

function AuthScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { login, signup, loginWithGoogle, status, notice } = useAuth();
  const { googleClientId, passwordReset } = useAuthConfig();
  const destination = safeNext(params.get('next'));

  const [mode, setMode] = useState(['signup', 'forgot'].find((m) => m === params.get('mode')) || 'login');
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === 'authenticated') router.replace(destination);
  }, [status, router, destination]);

  const setValue = (key) => (e) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setFieldErrors((errs) => ({ ...errs, [key]: undefined }));
    setFormError('');
  };

  const switchMode = (next) => {
    setMode(next);
    setFieldErrors({});
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = validate(mode, values);
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const email = values.email.trim();
      if (mode === 'login') await login({ email, password: values.password });
      else await signup({ name: values.name.trim(), email, password: values.password });
      router.replace(destination);
    } catch (err) {
      setFieldErrors(err.fields || {});
      // Field errors already explain validation failures; show the banner for everything else.
      if (!err.fields || !Object.keys(err.fields).length) setFormError(err.message);
      setSubmitting(false);
    }
  };

  const handleGoogle = async (credential) => {
    setSubmitting(true);
    setFieldErrors({});
    setFormError('');
    try {
      await loginWithGoogle(credential);
      router.replace(destination);
    } catch (err) {
      if (err.code === 'link_required') {
        setMode('login');
        setValues((v) => ({ ...v, email: emailFromCredential(credential) || v.email, password: '' }));
        setFormError('This email already has a password. Sign in with it, then connect Google in Settings.');
      } else {
        setFormError(err.message);
      }
      setSubmitting(false);
    }
  };

  const signingUp = mode === 'signup';

  if (mode === 'forgot') {
    return <AuthFrame><ForgotForm email={values.email} onBack={() => switchMode('login')} /></AuthFrame>;
  }

  return (
    <AuthFrame>
      <form className="bv-auth-form" onSubmit={handleSubmit} noValidate>
        <AuthHead
          title={signingUp ? 'Create your account' : 'Welcome back'}
          sub={signingUp ? 'Free to start. Your first session takes about two minutes.' : 'Sign in to continue.'}
        />

        {notice && <div className="bv-alert bv-alert--info" role="status">{notice}</div>}
        {formError && <div className="bv-alert bv-alert--error" role="alert">{formError}</div>}

        {signingUp && (
          <Field id="name" label="Full name" autoComplete="name" value={values.name} onChange={setValue('name')} error={fieldErrors.name} />
        )}
        <Field id="email" label="Email" type="email" autoComplete="email" inputMode="email" value={values.email} onChange={setValue('email')} error={fieldErrors.email} />
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete={signingUp ? 'new-password' : 'current-password'}
          value={values.password}
          onChange={setValue('password')}
          error={fieldErrors.password}
        />
        {!signingUp && passwordReset && (
          <div className="bv-auth-forgot"><button type="button" onClick={() => switchMode('forgot')}>Forgot password?</button></div>
        )}
        {signingUp && (
          <Field id="confirm" label="Confirm password" type="password" autoComplete="new-password" value={values.confirm} onChange={setValue('confirm')} error={fieldErrors.confirm} />
        )}

        <NeonButton type="submit" size="lg" disabled={submitting} style={{ width: '100%' }}>
          {submitting ? (signingUp ? 'Creating account…' : 'Signing in…') : (signingUp ? 'Create account' : 'Sign in')}
        </NeonButton>

        {signingUp && (
          // New tabs, so what is already typed here stays.
          <p className="bv-auth-legal">By creating an account you agree to the <a href="/terms" target="_blank">Terms</a>. The <a href="/privacy" target="_blank">Privacy</a> page says what we keep.</p>
        )}

        {googleClientId && (
          <>
            <div className="bv-auth-or"><span>or</span></div>
            <GoogleButton clientId={googleClientId} onCredential={handleGoogle} failedText="Google sign-in could not load. Use your email and password." />
          </>
        )}

        <p className="bv-auth-switch">
          {signingUp ? 'Already have an account?' : 'New to Bravely?'}{' '}
          <button type="button" onClick={() => switchMode(signingUp ? 'login' : 'signup')}>
            {signingUp ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </form>
    </AuthFrame>
  );
}
