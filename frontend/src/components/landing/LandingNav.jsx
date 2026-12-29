"use client";
import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { SignInLink } from './LandingCta';
import styles from './landing.module.css';

/** The menu steps aside while you read on and comes back as soon as you scroll up. */
export function LandingNav() {
  const bar = useRef(null);
  useEffect(() => {
    const el = bar.current;
    const scroller = el.closest('[data-scroller]');
    let last = scroller.scrollTop;
    const onScroll = () => {
      const now = scroller.scrollTop;
      if (now < 40) el.dataset.state = 'top';
      else if (Math.abs(now - last) > 6) el.dataset.state = now > last ? 'away' : 'back';
      last = now;
    };
    onScroll();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <header ref={bar} className={styles.nav} data-state="top">
      <span className={styles.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/bravely-mark.png" alt="" width={30} height={30} />
        Bravely
      </span>
      <nav className={styles.links} aria-label="Practice">
        <Link href="/solo-select">Interviews</Link>
        <Link href="/daily-practice">Daily practice</Link>
        <Link href="/peer-practice">Peer rooms</Link>
      </nav>
      <SignInLink />
    </header>
  );
}
