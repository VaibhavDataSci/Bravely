"use client";
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { getPrefs } from '@/lib/prefs';
import { Intro } from './Intro';

const key = (id) => `bv-intro:${id}`;
const seenHere = (id) => { try { return localStorage.getItem(key(id)) === '1'; } catch { return false; } };

/** Plays the film once for each account, then goes on to setup. The answer is kept with the account, so a second device stays quiet too. */
export function IntroOnce() {
  const router = useRouter();
  const { user, savePreferences } = useAuth();
  const [open, setOpen] = useState(() => Boolean(user) && !user.preferences?.introSeen && !seenHere(user.id));
  if (!open) return null;
  const close = () => {
    setOpen(false);
    try { localStorage.setItem(key(user.id), '1'); } catch { /* the account remembers */ }
    savePreferences({ introSeen: true }).catch(() => { /* this browser remembers */ });
    const { step, onboarded } = getPrefs(user);
    if (!step && !onboarded) router.push('/onboarding');
  };
  return <Intro onClose={close} />;
}
