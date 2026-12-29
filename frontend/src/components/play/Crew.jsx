"use client";
import React, { useEffect, useRef, useState } from 'react';
import styles from './Play.module.css';

/** A whole character, head to feet. `mood` is empty, 'win' or 'lose'. Decorative: the words beside it always say the same thing. */
export function Character({ who, mood = '', className = '', eager = false }) {
  const file = mood ? `${who}-${mood}` : who;
  const ref = useRef(null);
  const [moving, setMoving] = useState('');

  // The still picture shows first. The moving one starts from the same pose, so the swap can't be seen.
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.IntersectionObserver || !window.matchMedia) return undefined;
    const less = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (navigator.connection?.saveData) return undefined;
    let gone = false;
    let seen = false;
    const start = () => {
      if (gone || !seen || less.matches) return;
      const next = new Image();
      next.src = `/play/moving/${file}.avif`;
      next.decode().then(() => { if (!gone && !less.matches) setMoving(file); }).catch(() => {});
    };
    const change = () => (less.matches ? setMoving('') : start());
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen = true;
      watch.disconnect();
      start();
    });
    watch.observe(el);
    less.addEventListener('change', change);
    return () => { gone = true; watch.disconnect(); less.removeEventListener('change', change); };
  }, [file]);

  const src = moving === file ? `/play/moving/${file}.avif` : `/play/${file}.webp`;
  // Small local files that never change size, so the image optimiser has nothing to add.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} className={`${styles.character} ${className}`} src={src} alt="" width="640" height="1000" loading={eager ? 'eager' : 'lazy'} draggable="false" />;
}

/** A round picture of a player's buddy. */
export function Face({ buddy, size = 46 }) {
  return (
    <span className={styles.face} data-who={buddy} style={{ '--size': `${size}px` }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/play/head-${buddy}.webp`} alt="" width="192" height="192" />
    </span>
  );
}

export function PlayError({ error, onRetry }) {
  return (
    <div className="bv-page">
      <div className={styles.blank} role="alert">
        <Character who="vira" mood="lose" className={styles.sorry} eager />
        <h1>{error}</h1>
        <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" onClick={onRetry}>Try again</button>
      </div>
    </div>
  );
}
