"use client";
import React, { useEffect, useRef } from 'react';
import { around, follow, LEAVE, movement, placeAt, readWalk, SEAT, stepAt } from '@/lib/walk';
import { makePainter } from '@/lib/walkPainter';
import styles from './landing.module.css';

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
  const view = useRef(null);
  const blank = useRef(null);

  useEffect(() => {
    const el = track.current;
    const scroller = el.closest('[data-scroller]');
    const still = () => { el.dataset.still = 'true'; };
    const phone = window.matchMedia('(max-width: 700px)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const line = navigator.connection;
    if (calm.matches || line?.saveData || /2g/.test(line?.effectiveType) || typeof createImageBitmap === 'undefined') { still(); return undefined; }

    // A small computer or a slow line gets every second picture and no blur; the camera still glides.
    const light = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4 || line?.effectiveType === '3g';
    const keep = light ? 8 : 14;
    const hands = light ? 2 : 4;
    const waiting = new Set();
    let unpacked = [];     // pictures on their way to the painter
    let walk = null;       // the header, and a Map of packed pictures
    let painter = null;
    let plain = false;
    let stop = new AbortController();
    let name = '';
    let at = 0;            // where the camera is, 0 to 1
    let speed = 0;         // and how much of the way it covers in a second
    let last = 0;
    let slow = light ? 99 : 0;
    let frame = 0;

    const decode = async (i, from) => {
      if (waiting.size >= hands || waiting.has(i) || painter.held.has(i)) return;
      waiting.add(i);
      const to = painter;
      try {
        const picture = await createImageBitmap(from.pictures.get(i), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        if (from !== walk || to !== painter) picture.close();
        else unpacked.push([i, picture]);
      } catch { waiting.delete(i); /* the pictures on either side stand in */ }
      wake();
    };

    // One picture for each refresh: handing over several at once would hold up the screen.
    const handOver = () => {
      const next = unpacked.shift();
      if (!next) return;
      painter.put(...next);
      waiting.delete(next[0]);
      while (painter.held.size > keep) painter.drop([...painter.held.keys()].reduce((a, b) => (Math.abs(walk.at[b] - at) > Math.abs(walk.at[a] - at) ? b : a)));
    };
    const letGo = () => { unpacked.forEach(([, picture]) => picture.close()); unpacked = []; waiting.clear(); };

    const paint = (moved) => {
      handOver();
      // Where drawing is slow, every second picture will do: the camera glides over the ones left out.
      const worth = slow < 12 ? [...walk.pictures.keys()] : [...walk.pictures.keys()].filter((i) => i % 2 === 0 || i === walk.at.length - 1);
      // First the two pictures around the camera, then those it is about to reach.
      for (const ahead of [0, 0.06, 0.13, 0.22]) {
        const next = around(walk.at, worth, Math.max(0, Math.min(1, at + speed * ahead)));
        if (next) { decode(next.lo, walk); decode(next.hi, walk); }
      }
      const here = around(walk.at, painter.held.keys(), at);
      if (!here) return;
      let { lo, hi, part } = here;
      const glide = painter.smooth && walk.moves && hi - lo <= 4;
      if (!glide) { lo = part < 0.5 ? lo : hi; hi = lo; part = 0; }
      const gap = walk.at[hi] - walk.at[lo];
      const blur = glide && gap && slow < 12 ? Math.max(-3, Math.min(3, (moved * 0.35) / gap)) : 0;
      painter.draw(lo, hi, part, blur, glide && lo !== hi ? () => movement(walk, lo, hi) : null);
      view.current.style.opacity = Math.min(1, at / 0.002);
    };

    const draw = (now) => {
      frame = 0;
      const since = last ? now - last : 16;
      last = now;
      const screens = -el.getBoundingClientRect().top / scroller.clientHeight;
      const goal = placeAt(screens, walk?.seat || SEAT);
      const before = at;
      [at, speed] = follow(at, speed, goal, Math.min(since, 50) / 1000);
      const done = Math.abs(goal - at) < 0.0001 && Math.abs(speed) < 0.001;
      if (done) { at = goal; speed = 0; last = 0; } else if (since > 28) slow += 1;
      const step = stepAt(screens);
      if (step > Number(el.dataset.step || 0)) el.dataset.step = step;
      el.dataset.asked = step > 0;
      el.dataset.away = screens > LEAVE;
      blank.current.style.opacity = Math.max(0, (at - 0.965) / 0.035);
      if (painter && walk.pictures.size) paint(at - before);
      if (!done || unpacked.length) wake();
    };
    const wake = () => { frame ||= requestAnimationFrame(draw); };

    const setPainter = (head) => {
      painter?.end();
      letGo();
      painter = makePainter(view.current, head, { plain, onLost: () => { plain = true; setPainter(head); wake(); } });
    };

    const load = async () => {
      const next = `${isDay() ? 'day' : 'night'}${phone.matches ? '-m' : ''}`;
      if (next === name) return;
      name = next;
      stop.abort();
      stop = new AbortController();
      view.current.style.opacity = 0;
      const mine = { at: [], pictures: new Map() };
      walk = mine;
      try {
        const answer = await fetch(`/walk/${next}.bin`, { signal: stop.signal, priority: 'low' });
        if (!answer.ok || !answer.body) throw new Error('no pictures');
        const mind = stop;
        await readWalk(answer.body.getReader(), {
          onHead: (head) => { Object.assign(mine, head, { cells: head.grid[0] * head.grid[1] }); setPainter(head); },
          onPicture: (i, bytes) => {
            if (i < 0) mine.moves = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length);
            else mine.pictures.set(i, new Blob([bytes], { type: 'image/webp' }));
            if (light && mine.pictures.size >= mine.at.length * 0.55) mind.abort();
            wake();
          },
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
      frame = -1;
      stop.abort();
      walk = null;
      painter?.end();
      letGo();
      theme.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', wake);
      phone.removeEventListener('change', again);
      calm.removeEventListener('change', onCalm);
    };
  }, []);

  const [still, ...words] = React.Children.toArray(children);
  return (
    <div ref={track} className={styles.track} data-step="0">
      <div className={styles.stage}>
        {still}
        <div ref={view} className={styles.view} aria-hidden="true" />
        <i ref={blank} aria-hidden="true" />
      </div>
      {words}
    </div>
  );
}
