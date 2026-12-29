"use client";
import React, { useEffect, useRef } from 'react';
import { Place } from '@/components/motion/Turn';

/**
 * The top of a page: one corner of the interview room, by day in the light theme and in the evening in the dark one.
 * Text sits on the bare wall at the left. The room is decoration, so it carries no words of its own.
 */
export function Scene({ room, short = false, full = false, className = '', children, ...rest }) {
  const back = useRef(null);

  // The room shifts a few pixels with the pointer, the way a real one does when you lean.
  useEffect(() => {
    const el = back.current;
    if (!el || !window.matchMedia?.('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return undefined;
    let frame = 0;
    const move = (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.translate = `${((0.5 - e.clientX / window.innerWidth) * 14).toFixed(1)}px ${((0.5 - e.clientY / window.innerHeight) * 6).toFixed(1)}px`;
      });
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener('pointermove', move); };
  }, []);

  return (
    <div className={`bv-scene ${className}`} data-room={room} data-short={short} data-full={full} {...rest}>
      <Place room={room}><div className="bv-scene-back" aria-hidden="true"><div ref={back} className="bv-scene-lean"><div className="bv-scene-room" /></div></div></Place>
      <div className="bv-scene-in">{children}</div>
    </div>
  );
}
