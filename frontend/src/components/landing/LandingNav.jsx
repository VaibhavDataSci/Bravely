"use client";
import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { SignInLink, StartButton } from './LandingCta';
import styles from './landing.module.css';

/** A start button someone can press right now. The rooms lie on top of each other, so the hidden ones do not count. */
const inSight = (button, height) => {
  const { top, bottom } = button.getBoundingClientRect();
  return bottom > 0 && top < height && getComputedStyle(button.closest('section') || button).opacity !== '0';
};

/** While you read on, only the name and a start button stay; the menu comes back as soon as you scroll up. */
export function LandingNav() {
  const bar = useRef(null);
  useEffect(() => {
    const el = bar.current;
    const scroller = el.closest('[data-scroller]');
    const buttons = [...scroller.querySelectorAll('main [data-start]')];
    const paper = scroller.querySelector('#report');
    let last = scroller.scrollTop;
    let up = false;
    const onScroll = () => {
      const now = scroller.scrollTop;
      if (Math.abs(now - last) > 6) { up = now < last; last = now; }
      const first = buttons[0].getBoundingClientRect().bottom > -80; // the first words are still on their way out
      el.dataset.state = now < 40 ? 'top' : up ? 'back' : first ? 'away' : 'slim';
      el.dataset.start = buttons.some((b) => inSight(b, scroller.clientHeight)) ? 'big' : 'small';
      const { top, bottom } = paper.getBoundingClientRect();
      const flows = paper.previousElementSibling?.dataset.still; // without motion the words pass under the bar
      el.dataset.over = top < 64 && bottom > 0 ? 'paper' : flows ? 'words' : 'room';
      // From the moment the table fills the picture until the report is gone, what lies behind the name is light in both themes.
      el.dataset.ink = !flows && now > 2.5 * scroller.clientHeight && bottom > 32 ? 'dark' : 'own';
    };
    onScroll();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { scroller.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); };
  }, []);
  return (
    <header ref={bar} className={styles.nav} data-state="top" data-start="big">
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
      <div className={styles.side}>
        <SignInLink />
        <StartButton small />
      </div>
    </header>
  );
}
