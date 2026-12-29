"use client";
import React, { useLayoutEffect, useRef } from 'react';

const calm = () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A number that counts to its value when it appears, and rolls on from the old value when it changes.
 * The real number is what is rendered, so it is right without scripts, in tests and for screen readers.
 */
export function CountUp({ value, ms = 900, delay = 0 }) {
  const ref = useRef(null);
  const shown = useRef(0);

  useLayoutEffect(() => {
    const text = ref.current?.firstChild;
    const from = shown.current;
    const show = (n) => { shown.current = n; if (text) text.nodeValue = String(n); };
    if (!text || typeof value !== 'number' || from === value || calm()) { shown.current = value; return undefined; }
    show(from);
    let frame;
    let start;
    const step = (now) => {
      start ??= now + delay;
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      show(Math.round(from + (value - from) * (1 - (1 - t) ** 4)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    const finish = () => { cancelAnimationFrame(frame); show(value); };
    window.addEventListener('beforeprint', finish);
    // Leave the real number behind if this ends early.
    return () => { window.removeEventListener('beforeprint', finish); cancelAnimationFrame(frame); if (text.isConnected) text.nodeValue = String(value); };
  }, [value, ms, delay]);

  // Not a span: page styles for small labels would shrink it.
  return <data ref={ref} value={value}>{String(value)}</data>;
}
