"use client";
import React, { useEffect, useRef } from 'react';
import { ArrowRight, Medal, Zap } from 'lucide-react';
import { BUDDIES, WEEK, daysIn, plural } from '@/lib/play';
import { newInRoom } from '@/lib/room';
import { Character } from './Crew';
import styles from './WinMoment.module.css';

/** Fills the screen once, after the first practice of the day, when the streak grows. closesAfter: goes away by itself after this many ms. */
export function WinMoment({ buddy = 'rex', days, xp, level, closesAfter, onClose }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  useEffect(() => {
    if (!closesAfter) return undefined;
    const t = setTimeout(() => ref.current?.close(), closesAfter);
    return () => clearTimeout(t);
  }, [closesAfter]);
  const left = WEEK - daysIn(days);
  // A full week brings everyone out, with the player's own buddy near the middle.
  const others = BUDDIES.map((b) => b.id).filter((id) => id !== buddy);
  const crew = left ? [buddy] : [others[0], buddy, ...others.slice(1)];
  const gift = days > 1 ? newInRoom(days) : null;
  return (
    <dialog ref={ref} className={styles.win} aria-labelledby="win-h" onClose={onClose}>
      <h2 id="win-h">{plural(days, 'day')}</h2>
      <p>{gift ? `New in your room: ${gift.item.toLowerCase()}` : left ? `${left} more for a full week` : 'A full week'}</p>
      <div className={styles.stage} data-crew={!left}>
        {crew.map((who) => <Character key={who} who={who} mood="win" eager className={styles.hero} />)}
      </div>
      <footer>
        <span><Zap size={24} aria-hidden="true" />+{xp} XP</span>
        <span><Medal size={24} aria-hidden="true" />Level {level}</span>
        <button type="button" onClick={() => ref.current?.close()}>Next <ArrowRight size={20} aria-hidden="true" /></button>
      </footer>
    </dialog>
  );
}
