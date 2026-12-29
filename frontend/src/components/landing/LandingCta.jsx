"use client";
import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, Play } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import styles from './landing.module.css';

// The film is only fetched when someone asks for it.
const Intro = dynamic(() => import('@/components/intro/Intro').then((m) => m.Intro), { ssr: false });

export function StartButton() {
  const signedIn = useAuth().status === 'authenticated';
  return (
    <Link href={signedIn ? '/dashboard' : '/auth?mode=signup'} className={`bv-btn bv-btn--primary ${styles.start}`}>
      {signedIn ? 'Open dashboard' : 'Record your first answer'} <ArrowRight size={20} aria-hidden="true" />
    </Link>
  );
}

export function SignInLink() {
  const signedIn = useAuth().status === 'authenticated';
  return <Link href={signedIn ? '/dashboard' : '/auth'} className={styles.signIn}>{signedIn ? 'Dashboard' : 'Sign in'}</Link>;
}

/** Opens the short film that explains Bravely. */
export function SeeHow() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`bv-btn bv-btn--secondary ${styles.see}`} onClick={() => setOpen(true)}><Play size={18} aria-hidden="true" /> See how it works</button>
      {open && <Intro onClose={() => setOpen(false)} />}
    </>
  );
}
