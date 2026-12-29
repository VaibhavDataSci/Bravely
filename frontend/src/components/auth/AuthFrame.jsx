"use client";
import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import HeroPicture from '@/components/landing/HeroPicture';

export function Field({ id, label, error, type = 'text', ...inputProps }) {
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

/** Home, the title and one line under it, at the top of each form. */
export function AuthHead({ title, sub, icon }) {
  return (
    <>
      <Link href="/" className="bv-auth-back"><ArrowLeft size={14} aria-hidden="true" /> Home</Link>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {icon || <img className="bv-logo bv-auth-mobile-logo" src="/brand/bravely-mark.png" alt="" />}
      <div>
        <h2 tabIndex={-1}>{title}</h2>
        <p className="bv-auth-sub">{sub}</p>
      </div>
    </>
  );
}

/** The room on the left, one form on the right. Shared by sign in, sign up and a new password. */
export function AuthFrame({ children }) {
  return (
    <div className="bv-auth">
      <aside className="bv-auth-aside">
        <HeroPicture tall />
        <Link href="/" className="bv-auth-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="bv-logo" src="/brand/bravely-mark.png" alt="" />
          <span>Bravely</span>
        </Link>
        <div className="bv-auth-hero">
          <h1>The other chair is yours.</h1>
          <p>Answer real interview questions out loud, then see your pace, filler words and pauses.</p>
        </div>
      </aside>

      <main className="bv-auth-main">{children}</main>

      <style>{`
        .bv-auth { display: flex; height: 100svh; width: 100%; overflow: hidden; background: var(--bv-lines) 100% 100% / max(74vw, 1100px) auto no-repeat, var(--bv-s0); }
        .bv-auth-aside { position: relative; display: none; flex: 0 0 46%; flex-direction: column; gap: clamp(32px, 9svh, 120px); padding: 36px 48px; overflow: hidden; background: var(--bv-s3); }
        .bv-auth-aside > picture { position: absolute; inset: 0; }
        .bv-auth-brand { position: relative; display: inline-flex; align-items: center; gap: 10px; align-self: flex-start; font-size: 19px; font-weight: 700; color: var(--bv-t1); text-decoration: none; letter-spacing: -0.02em; }
        .bv-auth-hero { position: relative; }
        .bv-auth-hero h1 { max-width: 7em; font-size: clamp(44px, min(4.8vw, 9.4svh), 76px); font-weight: 740; line-height: 1; letter-spacing: -0.04em; }
        .bv-auth-hero p { max-width: 24em; margin-top: 18px; font-size: 18px; line-height: 1.5; color: color-mix(in srgb, var(--bv-t1) 45%, var(--bv-t2)); }
        .bv-auth-back { align-self: flex-start; display: inline-flex; align-items: center; gap: 7px; min-height: 32px; font-size: 15px; color: var(--bv-t2); text-decoration: none; margin-bottom: 8px; }
        .bv-auth-back:hover { color: var(--bv-t1); }
        .bv-auth-sub { margin-top: 6px; font-size: 16px; color: var(--bv-t2); }
        .bv-auth-input { position: relative; }
        .bv-auth-input .bv-input { padding-right: 40px; }
        .bv-auth-eye { position: absolute; right: 5px; top: 7px; }
        .bv-auth-mobile-logo { width: 40px; height: 40px; }
        @media (min-width: 900px) { .bv-auth-mobile-logo { display: none; } }
        .bv-auth-main { flex: 1; min-width: 0; display: flex; overflow-y: auto; padding: 24px 16px; }
        .bv-auth-form { width: 100%; max-width: 400px; margin: auto; display: flex; flex-direction: column; gap: 16px; }
        .bv-auth-form h2 { font-size: 32px; font-weight: 700; line-height: 1.15; letter-spacing: -0.03em; }
        .bv-auth-or { display: flex; align-items: center; gap: 12px; font-size: 14px; color: var(--bv-t3); }
        .bv-auth-or::before, .bv-auth-or::after { content: ''; flex: 1; height: 1px; background: var(--bv-border); }
        .bv-auth-switch { font-size: 15px; color: var(--bv-t2); text-align: center; width: fit-content; margin-inline: auto; padding: 2px 10px; border-radius: 8px; background: var(--bv-s0); }
        .bv-auth-legal { font-size: 15px; line-height: 1.5; color: var(--bv-t2); }
        .bv-auth-legal a { padding: 6px 0; font-weight: 600; color: var(--bv-brand); text-underline-offset: 3px; }
        .bv-auth-forgot { display: flex; justify-content: flex-end; margin-top: -8px; }
        .bv-auth-forgot button { min-height: 32px; padding: 0 2px; border: 0; background: none; font: inherit; font-size: 15px; font-weight: 600; color: var(--bv-brand); cursor: pointer; }
        .bv-auth-forgot button:hover { color: var(--bv-brand-hover); }
        .bv-auth-done { overflow-wrap: anywhere; }
        .bv-auth-done > svg { flex: none; color: var(--bv-brand); }
        .bv-auth-switch button { background: none; border: 0; padding: 0; font: inherit; font-weight: 600; color: var(--bv-brand); cursor: pointer; }
        .bv-auth-switch button:hover { color: var(--bv-brand-hover); }
        @media (min-width: 900px) { .bv-auth-aside { display: flex; } }
        @media (max-height: 640px) { .bv-auth-aside { gap: 18px; padding-top: 24px; } }
      `}</style>
    </div>
  );
}
