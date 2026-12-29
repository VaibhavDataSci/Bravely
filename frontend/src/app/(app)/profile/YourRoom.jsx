import React from 'react';
import { Check } from 'lucide-react';
import { ROOM } from '@/lib/room';
import styles from './Profile.module.css';

/** Everything the practice room can hold. Earned pictures are lit; the rest wait with the day they arrive. */
export function YourRoom({ best }) {
  if (best == null) return null;
  const has = ROOM.filter((r) => Math.max(1, best) >= r.days).length;
  return (
    <section className="bv-card" aria-labelledby="room-h">
      <div className="bv-card-head">
        <h2 id="room-h" className="bv-h2">Your room</h2>
        <span className="bv-caption">Grows with days in a row. Nothing is taken away.</span>
      </div>
      <ol className={styles.room}>
        {ROOM.map((r, i) => {
          const mine = i < has;
          return (
            <li key={r.days} data-mine={mine} data-next={i === has}>
              <span className={styles.view} style={{ backgroundImage: `var(--room-own${i})` }} aria-hidden="true">{mine && <i><Check size={15} strokeWidth={3} /></i>}</span>
              <b>{r.item}</b>
              <span>Day {r.days}<span className="sr-only">{mine ? ', in your room' : ', not yet'}</span></span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
