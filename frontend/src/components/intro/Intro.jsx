"use client";
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Mic, Pause, Play, Square } from 'lucide-react';
import { Words } from '@/components/motion/Words';
import { useAuth } from '@/contexts/AuthContext';
import { END, nextStill, sceneAt, SCENES } from './script';
import styles from './Intro.module.css';

// Under the video lies a still of each scene, so a slow or missing film never leaves the words on an empty wall.
const STILLS = {
  what: 'start', choose: '/rooms/pair', walk: '/rooms/pair', ask: 'meera', answer: 'meera', report: 'meera',
  interviews: '/rooms/solo', coding: '/rooms/code', groups: '/rooms/group', daily: '/rooms/evening', days: 'end', end: 'end',
};
const HELPS = { interviews: 'Job interviews', coding: 'Coding rounds', groups: 'Group discussions', daily: 'Speaking every day' };
const ANSWER = 'I once missed a launch date because I said yes to every request. Um, I told the team early, cut two features, and we shipped a week later.';
const WAVE = Array.from({ length: 64 }, (_, i) => (i % 15 === 12 ? 0.1 : 0.22 + 0.78 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.41))));

const wantsCalm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const isDark = () => {
  const theme = document.documentElement.dataset.theme;
  return theme === 'dark' || (theme !== 'light' && !window.matchMedia?.('(prefers-color-scheme: light)').matches);
};

/** One gap in the sentence, empty until its moment comes. */
function Gap({ filled, empty, children }) {
  return <b className={styles.gap} data-filled={filled} key={String(filled)}>{filled ? children : empty}</b>;
}

function Bar({ listening }) {
  return (
    <div className={styles.bar} aria-hidden="true">
      <i className={styles.mic}>{listening ? <Square size={24} fill="currentColor" /> : <Mic size={32} strokeWidth={1.8} />}</i>
      <p>{listening ? 'Listening' : 'Meera is asking'}<span>{listening ? 'Press when you are done' : 'Press when you are ready'}</span></p>
      <div className={styles.wave} data-on={listening}>{WAVE.map((h, i) => <i key={i} style={{ '--h': h.toFixed(2), '--i': i }} />)}</div>
    </div>
  );
}

function Scene({ name, beat }) {
  if (name === 'what') return (
    <div className={styles.big}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <p className={styles.brand}><img src="/brand/bravely-mark.png" alt="" width={44} height={44} />Bravely</p>
      <p className={styles.line}><Words text="Practise interviews, out loud." delay={350} /></p>
      <p className={styles.small} style={{ '--d': '1400ms' }}>A place to get better at speaking before it counts.</p>
    </div>
  );
  if (name === 'choose') return (
    <div className={styles.top}>
      <p className={styles.says}>Choose your interview.</p>
      <p className={styles.sentence}>
        <span>My job: <Gap filled={beat > 0} empty="choose a job">Data Analyst</Gap></span>
        <span>My level: <Gap filled={beat > 1} empty="choose a level">junior</Gap></span>
        <span>My round: <Gap filled={beat > 2} empty="choose a round">HR</Gap></span>
        <span>My focus: <Gap filled={beat > 3} empty="one thing">teamwork</Gap></span>
      </p>
      <span className={styles.enter} data-ready={beat > 3} data-pressed={beat > 4} aria-hidden="true">Enter the room <ArrowRight size={20} /></span>
    </div>
  );
  if (name === 'ask') return (
    <>
      <div className={styles.beside}>
        <p className={styles.says}>An AI interviewer asks you.</p>
        <p className={styles.question} key={beat}><Words text={beat ? 'Tell me about a time you failed and what you learned.' : 'Hi, I’m Meera, your AI interviewer.'} /></p>
      </div>
      <p className={styles.tag}>Meera, AI interviewer<small>Not a real person</small></p>
      <Bar />
    </>
  );
  if (name === 'answer') return (
    <>
      <div className={styles.beside}>
        <p className={styles.says}>You answer with your voice.</p>
        <p className={styles.spoken}>{ANSWER.split(' ').map((w, i) => <React.Fragment key={i}>{i > 0 && ' '}<span style={{ '--i': i }}>{w}</span></React.Fragment>)}</p>
      </div>
      <p className={styles.tag}>Meera, AI interviewer<small>Not a real person</small></p>
      <Bar listening />
    </>
  );
  if (name === 'report') return (
    <div className={styles.result}>
      <p className={styles.says}>You see what to fix.</p>
      <div className={styles.sheet}>
        <div>
          <p className={styles.label}>An example report</p>
          <p className={styles.fix}>Say what you learned.</p>
          <p className={styles.said}>
            I once missed a launch date because I said yes to every request. <mark data-kind="filler" style={{ '--i': 0 }}>Um,</mark> I <mark style={{ '--i': 1 }}>told the team early, cut two features,</mark> and we <mark style={{ '--i': 2 }}>shipped a week later.</mark>
          </p>
        </div>
        <div className={styles.score}>
          <span className={styles.label}>Your score</span>
          <b>78</b>
          <p>1 filler word</p>
          <p>132 words a minute</p>
        </div>
      </div>
    </div>
  );
  if (HELPS[name]) return <div className={styles.big}><p className={styles.says} data-still={name !== 'interviews'}>It helps you with</p><p className={styles.line}>{HELPS[name]}</p></div>;
  if (name === 'days') return <div className={styles.big}><p className={styles.line}><Words text="A minute a day." /></p><p className={styles.small} style={{ '--d': '700ms' }}>Your room fills up as you practise.</p></div>;
  return null;
}

/** The first-visit film: what Bravely is, how one interview goes, what it helps with. Silent, and easy to skip. */
export function Intro({ onClose }) {
  const { user } = useAuth();
  const dialog = useRef(null);
  const video = useRef(null);
  const go = useRef(null);
  const clock = useRef(0);
  const lost = useRef(false);
  const titleId = useId();
  const [{ scene, beat }, setNow] = useState({ scene: 0, beat: 0 });
  const [paused, setPaused] = useState(false);
  const [film, setFilm] = useState(null);
  const [moving, setMoving] = useState(false);
  const done = scene === END;

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) { d.showModal(); d.focus(); }
    const t = setTimeout(() => setFilm({ calm: wantsCalm(), name: isDark() ? 'night' : 'day' }), 0);
    return () => clearTimeout(t);
  }, []);

  // One clock drives the words, so they still play when the film cannot.
  useEffect(() => {
    if (!film || film.calm || paused || done) return undefined;
    let frame;
    let before;
    let waited = 0;
    const tick = (now) => {
      const dt = Math.min(0.1, (now - (before ?? now)) / 1000);
      before = now;
      const v = video.current;
      // Give a slow connection two seconds to load the film before the words go on without it.
      if (clock.current === 0 && v && v.readyState < 3 && waited < 2) waited += dt;
      else clock.current += dt;
      const t = clock.current;
      // Show the film only while it keeps up with the words. One that stalls is dropped for good, and the stills carry on.
      if (v && !lost.current) {
        const at = v.currentTime;
        lost.current = !v.ended && t - at > 1.2;
        setMoving(!lost.current && at > 0.1);
      }
      const next = sceneAt(t);
      setNow((old) => (old.scene === next.scene && old.beat === next.beat ? old : next));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [film, paused, done]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (paused) v.pause();
    else if (!v.ended) v.play()?.catch(() => { /* the still picture stays */ });
  }, [paused, film]);

  // Some computers fail half way into one kind of video. The other kind takes over from the same moment, once.
  const tryOther = () => {
    const v = video.current;
    if (!v?.error || v.hasAttribute('src')) return;
    v.src = `/intro/${film.name}.mp4`;
    v.currentTime = clock.current;
    lost.current = false;
    if (!paused) v.play()?.catch(() => { /* the still picture stays */ });
  };

  const close = useCallback(() => dialog.current?.close(), []);
  // The Skip button is gone at the end, so the keyboard moves on to the next step.
  useEffect(() => { if (done) go.current?.focus(); }, [done]);

  const { name } = SCENES[scene];
  const still = STILLS[name];
  const night = film?.name === 'night';

  return (
    <dialog ref={dialog} tabIndex={-1} className={styles.intro} aria-labelledby={titleId} onClose={onClose} data-scene={name} data-paused={paused} data-calm={film?.calm}>
      <h2 id={titleId} className="sr-only">How Bravely works</h2>
      <div className={styles.picture} aria-hidden="true">
        {film && <span className={styles.still} style={{ backgroundImage: `url(${still.startsWith('/') ? `${still}-${film.name}` : `/intro/${film.name}-${still}`}.webp)` }} />}
        {film && !film.calm && (
          <video ref={video} className={styles.film} data-moving={moving} muted playsInline autoPlay preload="auto" tabIndex={-1} disablePictureInPicture onError={tryOther}>
            <source src={`/intro/${film.name}.webm`} type="video/webm" />
            <source src={`/intro/${film.name}.mp4`} type="video/mp4" />
          </video>
        )}
      </div>

      <div className={styles.words} aria-live="polite" key={name} data-night={night}>
        {film && <Scene name={name} beat={beat} />}
        {done && (
          <div className={styles.big}>
            <p className={styles.line}>Your turn.</p>
            <p className={styles.small}>One question, about one minute.</p>
            <div className={styles.go}>
              <Link href={user ? '/daily-practice/topic-practice' : '/auth?mode=signup'} className="bv-btn bv-btn--primary" onClick={close} ref={go}>Answer a question <ArrowRight size={18} aria-hidden="true" /></Link>
              <button type="button" className="bv-btn bv-btn--secondary" onClick={close}>Look around first</button>
            </div>
          </div>
        )}
      </div>

      {!done && (
        <div className={styles.controls}>
          {film?.calm
            ? <button type="button" className="bv-btn bv-btn--primary" onClick={() => setNow(nextStill(scene))}>Next</button>
            : <button type="button" className="bv-icon-btn" aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused((p) => !p)}>{paused ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}</button>}
          <button type="button" className="bv-btn bv-btn--secondary" onClick={close}>Skip</button>
        </div>
      )}
    </dialog>
  );
}
