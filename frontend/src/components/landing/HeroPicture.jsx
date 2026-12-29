"use client";
import React, { useEffect, useRef } from 'react';
import styles from './landing.module.css';

const PHONE = '(max-width: 700px)';
const WIDE = '(min-width: 700.02px)';
const SOURCES = [
  { theme: 'light', size: PHONE, src: '/landing/day-m.webp' },
  { theme: 'dark', size: PHONE, src: '/landing/night-m.webp' },
  { theme: 'light', size: WIDE, src: '/landing/day.webp' },
  { theme: 'dark', size: WIDE, src: '/landing/night.webp' },
];

// Beside a form there is only a tall space, and none at all on phones, where nothing is fetched.
const TALL = SOURCES.slice(0, 2).map((s) => ({ ...s, size: '(min-width: 900px)' }));

// A real file here would be fetched as well as the chosen one.
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** Media query for one source. A forced theme beats the system setting. */
export function sourceMedia({ theme, size }, pref) {
  if (pref === 'light' || pref === 'dark') return pref === theme ? size : 'not all';
  return `${size} and (prefers-color-scheme: ${theme})`;
}

function applyTheme(picture, sources) {
  const pref = document.documentElement.dataset.theme;
  picture.querySelectorAll('source').forEach((el, i) => { el.media = sourceMedia(sources[i], pref); });
}

// Runs while the HTML is parsed, before <img>, so a forced theme shows its own room from the first paint.
const BOOT = `(function(p){var t=document.documentElement.dataset.theme;if(t!=='light'&&t!=='dark')return;p.querySelectorAll('source').forEach(function(s){s.media=s.dataset.theme===t?s.dataset.size:'not all'})})(document.currentScript.parentNode)`;

/** The interview room: day for the light theme, evening for the dark one, with its own crop on phones. */
export default function HeroPicture({ tall = false }) {
  const sources = tall ? TALL : SOURCES;
  const ref = useRef(null);
  // Client navigation does not run the inline script.
  useEffect(() => { applyTheme(ref.current, sources); }, [sources]);

  return (
    <picture ref={ref} className={styles.picture}>
      {sources.map((s) => (
        <source key={s.src} srcSet={s.src} type="image/webp" media={sourceMedia(s)} data-theme={s.theme} data-size={s.size} suppressHydrationWarning />
      ))}
      <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      <img src={BLANK} width={2160} height={1290} alt="" fetchPriority="high" decoding="async" />
    </picture>
  );
}
