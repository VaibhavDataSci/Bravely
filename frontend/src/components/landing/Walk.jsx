"use client";
import React, { useEffect, useRef } from 'react';
import { frameAt, LEAVE, nearest, readWalk, stepAt } from '@/lib/walk';
import styles from './landing.module.css';

const KEEP = 24; // decoded pictures held at once; the rest stay packed

const isDay = () => {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || (theme !== 'dark' && window.matchMedia('(prefers-color-scheme: light)').matches);
};

/**
 * The room as you scroll: the page's own scrolling moves the camera from the door to your chair, then down to a sheet of paper.
 * Without motion, without data to spare or when the pictures cannot load, the same words stand on still pictures.
 */
export function Walk({ children }) {
  const track = useRef(null);
  const canvas = useRef(null);
  const blank = useRef(null);

  useEffect(() => {
    const el = track.current;
    const scroller = el.closest('[data-scroller]');
    const still = () => { el.dataset.still = 'true'; };
    const phone = window.matchMedia('(max-width: 700px)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (calm.matches || navigator.connection?.saveData || typeof createImageBitmap === 'undefined') { still(); return undefined; }

    const pen = canvas.current.getContext('2d', { alpha: false });
    let walk = null;       // { last, pictures: Map of packed pictures }
    let stop = new AbortController();
    let name = '';
    let decoded = new Map();
    const waiting = new Set();
    let at = 0;            // where the camera is, 0 to 1
    let shown = -1;
    let frame = 0;

    const decode = async (i, from) => {
      if (waiting.has(i) || decoded.has(i)) return;
      waiting.add(i);
      try {
        const picture = await createImageBitmap(from.pictures.get(i));
        if (from !== walk) { picture.close(); return; }
        decoded.set(i, picture);
        while (decoded.size > KEEP) {
          const far = [...decoded.keys()].reduce((a, b) => (Math.abs(b - shown) > Math.abs(a - shown) ? b : a));
          decoded.get(far).close();
          decoded.delete(far);
        }
        wake();
      } catch { /* the pictures on either side stand in */ } finally { waiting.delete(i); }
    };

    const draw = () => {
      frame = 0;
      const screens = -el.getBoundingClientRect().top / scroller.clientHeight;
      const goal = frameAt(screens);
      at += (goal - at) * 0.22;
      if (Math.abs(goal - at) < 0.0008) at = goal;
      const step = stepAt(screens);
      if (step > Number(el.dataset.step || 0)) el.dataset.step = step;
      el.dataset.away = screens > LEAVE;
      blank.current.style.opacity = Math.max(0, (at - 0.965) / 0.035);
      if (walk?.pictures.size) {
        const want = nearest(walk.pictures, at * walk.last);
        for (const i of [want, want + 1, want + 2, want - 1]) if (walk.pictures.has(i)) decode(i, walk);
        const have = decoded.has(want) ? want : nearest(decoded, at * walk.last);
        if (have != null && have !== shown) { pen.drawImage(decoded.get(have), 0, 0); shown = have; }
        canvas.current.style.opacity = shown > 0 ? 1 : 0;
      }
      if (at !== goal) wake();
    };
    const wake = () => { frame ||= requestAnimationFrame(draw); };

    const load = async () => {
      const next = `${isDay() ? 'day' : 'night'}${phone.matches ? '-m' : ''}`;
      if (next === name) return;
      name = next;
      stop.abort();
      stop = new AbortController();
      decoded.forEach((p) => p.close());
      decoded = new Map();
      shown = -1;
      canvas.current.style.opacity = 0;
      const mine = { last: 0, pictures: new Map() };
      walk = mine;
      try {
        const answer = await fetch(`/walk/${next}.bin`, { signal: stop.signal, priority: 'low' });
        if (!answer.ok || !answer.body) throw new Error('no pictures');
        await readWalk(answer.body.getReader(), {
          onHead: ({ w, h, last }) => { mine.last = last; canvas.current.width = w; canvas.current.height = h; },
          onPicture: (i, bytes) => { mine.pictures.set(i, new Blob([bytes], { type: 'image/webp' })); wake(); },
        });
      } catch (err) {
        // Half a walk still works. With no pictures at all, the still pages take over.
        if (err.name !== 'AbortError' && mine.pictures.size < 8) still();
      }
    };

    // The first picture and the words come first; the walk loads when the page is quiet, or as soon as someone scrolls.
    let begun = false;
    const begin = () => { if (!begun) { begun = true; load(); } };
    const onScroll = () => { begin(); wake(); };
    const idle = setTimeout(begin, 900);
    const again = () => { if (begun) load(); };
    const onCalm = () => { if (calm.matches) still(); };
    const theme = new MutationObserver(again);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    scroller.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', wake);
    phone.addEventListener('change', again);
    calm.addEventListener('change', onCalm);
    el.dataset.live = 'true';
    if (scroller.scrollTop > 0) onScroll();
    return () => {
      clearTimeout(idle);
      cancelAnimationFrame(frame);
      stop.abort();
      walk = null;
      theme.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', wake);
      phone.removeEventListener('change', again);
      calm.removeEventListener('change', onCalm);
      decoded.forEach((p) => p.close());
    };
  }, []);

  const [still, ...words] = React.Children.toArray(children);
  return (
    <div ref={track} className={styles.track} data-step="0">
      <div className={styles.stage}>
        {still}
        <canvas ref={canvas} aria-hidden="true" />
        <i ref={blank} aria-hidden="true" />
      </div>
      {words}
    </div>
  );
}
