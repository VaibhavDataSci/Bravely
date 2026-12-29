"use client";
import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { StartButton } from './LandingCta';
import styles from './landing.module.css';

const ROOMS = [
  { room: 'evening', line: 'One minute a day.', text: 'Answer one question out loud and see one thing to fix.', href: '/daily-practice', link: 'Daily practice' },
  { room: 'code', line: 'Talk through your code.', text: 'Solve a problem in the editor, run the tests and chat with the AI interviewer about your idea.', href: '/coding', link: 'Coding rounds' },
  { room: 'peer', line: 'Bring a friend.', text: 'Send a link and take turns interviewing each other on a video call.', href: '/peer-practice', link: 'Peer rooms' },
  { room: 'solo', line: 'Your chair is ready.' },
];
const EACH = 0.9; // screens of scrolling for each room

/** Four corners of the same place. They change in place as you scroll; without motion they are simply one under another. */
export function Rooms() {
  const track = useRef(null);
  useEffect(() => {
    const el = track.current;
    const scroller = el.closest('[data-scroller]');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const show = () => {
      el.dataset.live = String(!calm.matches);
      const screens = -el.getBoundingClientRect().top / scroller.clientHeight;
      const at = Math.max(0, Math.min(ROOMS.length - 1, Math.floor(screens / EACH + 0.4)));
      if (String(at) === el.dataset.at) return;
      el.dataset.way = at < Number(el.dataset.at) ? 'back' : 'on';
      el.dataset.at = at;
    };
    show();
    scroller.addEventListener('scroll', show, { passive: true });
    calm.addEventListener('change', show);
    return () => { scroller.removeEventListener('scroll', show); calm.removeEventListener('change', show); };
  }, []);

  // Someone moving by keyboard is taken to the room their link is in.
  const goTo = (i) => {
    const el = track.current;
    if (el.dataset.live !== 'true' || Number(el.dataset.at) === i) return;
    const scroller = el.closest('[data-scroller]');
    scroller.scrollTop += el.getBoundingClientRect().top + i * EACH * scroller.clientHeight;
  };

  return (
    <div ref={track} className={styles.rooms} data-at="0">
      <div className={styles.corner}>
        {ROOMS.map(({ room, line, text, href, link }, i) => (
          <section key={room} className={styles.room} data-room={room} onFocus={() => goTo(i)}>
            <i aria-hidden="true" />
            <h2>{line}</h2>
            {text && <p>{text}</p>}
            {href ? <Link href={href}>{link} <ArrowRight size={20} aria-hidden="true" /></Link> : <StartButton />}
          </section>
        ))}
      </div>
    </div>
  );
}
