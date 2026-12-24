"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BarChart3, Eye, EyeOff, Flame, Mic } from 'lucide-react';
import { NeonButton } from '@/components/shared';
import { InterviewerOrb } from '@/components/practice/InterviewerOrb';
import { useAuth } from '@/contexts/AuthContext';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function Field({ id, label, error, type = 'text', ...inputProps }) {
  const [show, setShow] = useState(false);
  const isPassword = type === 'password';
  return (
    <div className="bv-field">
      <label className="bv-label" htmlFor={id}>{label}</label>
      <div className="bv-auth-input">
        <input
          id={id}
          type={isPassword && show ? 'text' : type}
          className="bv-input"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          {...inputProps}
        />
        {isPassword && (
          <button type="button" className="bv-icon-btn bv-auth-eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
            {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          </button>
        )}
      </div>
      {error && <span className="bv-field-error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}

const BENEFITS = [
  { icon: Mic, title: 'Practise out loud', body: 'Answer real interview and everyday questions with an AI that listens.' },
  { icon: BarChart3, title: 'See what to fix', body: 'Pace, fillers and structure, each with a likely range rather than a verdict.' },
  { icon: Flame, title: 'Build the habit', body: 'A few minutes a day, with streaks and levels to keep you going.' },
];

export default function AuthPage() {
  const router = useRouter();
  const { login, signup, status, notice } = useAuth();

  const [mode, setMode] = useState('login');
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === 'authenticated') router.replace('/dashboard');
  }, [status, router]);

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
      router.replace('/dashboard');
    } catch (err) {
      setFieldErrors(err.fields || {});
      // Field errors already explain validation failures; show the banner for everything else.
      if (!err.fields || !Object.keys(err.fields).length) setFormError(err.message);
      setSubmitting(false);
    }
  };

  const signingUp = mode === 'signup';

  return (
    <div className="bv-auth">
      <aside className="bv-auth-aside">
        <Link href="/" className="bv-auth-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="bv-logo" src="/brand/bravely-mark.png" alt="" />
          <span>Bravely</span>
        </Link>
        <div className="bv-auth-hero">
          <InterviewerOrb state="speaking" size={150} label="Bravely's AI interviewer" />
          <h1>Your voice can take you further.</h1>
          <p>Speak with more clarity and confidence, one short session at a time.</p>
        </div>
        <ul className="bv-auth-benefits">
          {BENEFITS.map(({ icon: Icon, title, body }) => (
            <li key={title}>
              <span className="bv-icon-tile" style={{ width: 36, height: 36, borderRadius: 9 }}><Icon size={17} aria-hidden="true" /></span>
              <div><strong>{title}</strong><span>{body}</span></div>
            </li>
          ))}
        </ul>
      </aside>

      <main className="bv-auth-main">
        <form className="bv-auth-form" onSubmit={handleSubmit} noValidate>
          <Link href="/" className="bv-auth-back"><ArrowLeft size={14} aria-hidden="true" /> Home</Link>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="bv-logo bv-auth-mobile-logo" src="/brand/bravely-mark.png" alt="" />
          <div>
            <h2>{signingUp ? 'Create your account' : 'Welcome back'}</h2>
            <p className="bv-auth-sub">{signingUp ? 'Free to start. Your first session takes about two minutes.' : 'Sign in to keep your streak going.'}</p>
          </div>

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
          {signingUp && (
            <Field id="confirm" label="Confirm password" type="password" autoComplete="new-password" value={values.confirm} onChange={setValue('confirm')} error={fieldErrors.confirm} />
          )}

          <NeonButton type="submit" size="lg" disabled={submitting} style={{ width: '100%' }}>
            {submitting ? (signingUp ? 'Creating account…' : 'Signing in…') : (signingUp ? 'Create account' : 'Sign in')}
          </NeonButton>

          <p className="bv-auth-switch">
            {signingUp ? 'Already have an account?' : 'New to Bravely?'}{' '}
            <button type="button" onClick={() => switchMode(signingUp ? 'login' : 'signup')}>
              {signingUp ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </form>
      </main>

      <style>{`
        .bv-auth { display: flex; min-height: 100dvh; width: 100%; overflow: auto; background: var(--bv-s0); }
        .bv-auth-aside { display: none; flex: 0 0 44%; flex-direction: column; justify-content: space-between; gap: 32px; padding: 40px 48px; background: radial-gradient(700px 420px at 30% 35%, color-mix(in srgb, var(--bv-brand) 12%, var(--bv-s1)), var(--bv-s1) 70%); border-right: 1px solid var(--bv-border-subtle); }
        .bv-auth-brand { display: inline-flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 600; color: var(--bv-t1); text-decoration: none; letter-spacing: -0.01em; }
        .bv-auth-hero { display: flex; flex-direction: column; gap: 14px; }
        .bv-auth-hero canvas { margin-left: -24px; }
        .bv-auth-hero h1 { max-width: 440px; font-size: clamp(28px, 2.6vw, 36px); font-weight: 600; line-height: 1.15; letter-spacing: -0.03em; }
        .bv-auth-hero p { max-width: 400px; font-size: 15px; line-height: 1.6; color: var(--bv-t2); }
        .bv-auth-benefits { list-style: none; display: flex; flex-direction: column; gap: 16px; }
        .bv-auth-benefits li { display: flex; gap: 14px; align-items: flex-start; }
        .bv-auth-benefits strong { display: block; font-size: 14px; color: var(--bv-t1); }
        .bv-auth-benefits span { font-size: 13px; line-height: 1.5; color: var(--bv-t2); }
        .bv-auth-back { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--bv-t3); text-decoration: none; margin-bottom: 8px; }
        .bv-auth-back:hover { color: var(--bv-t1); }
        .bv-auth-sub { margin-top: 6px; font-size: 14px; color: var(--bv-t2); }
        .bv-auth-input { position: relative; }
        .bv-auth-input .bv-input { padding-right: 40px; }
        .bv-auth-eye { position: absolute; right: 4px; top: 4px; }
        .bv-auth-mobile-logo { width: 40px; height: 40px; }
        @media (min-width: 900px) { .bv-auth-mobile-logo { display: none; } }
        .bv-auth-main { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; padding: 24px 16px; }
        .bv-auth-form { width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 16px; }
        .bv-auth-form h2 { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
        .bv-auth-switch { font-size: 14px; color: var(--bv-t2); text-align: center; }
        .bv-auth-switch button { background: none; border: 0; padding: 0; font: inherit; font-weight: 600; color: var(--bv-brand); cursor: pointer; }
        .bv-auth-switch button:hover { color: var(--bv-brand-hover); }
        @media (min-width: 900px) { .bv-auth-aside { display: flex; } }
      `}</style>
    </div>
  );
}
