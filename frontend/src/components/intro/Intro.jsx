"use client";
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import styles from './Intro.module.css';

/** The film in still pictures: for people who turn motion off, and for connections where the film will not play. */
export const STEPS = [
  ['ask', 'The question “Tell me about yourself.” Under it, someone has only written “Um, I am”.'],
  ['setup', 'The setup page: My job: Data Analyst. My level: mid. My round: technical. My focus: analytics.'],
  ['meera', 'Meera, an AI interviewer, asks: How do you handle missing or corrupt data in a dataset?'],
  ['words', 'The spoken answer in writing. The filler words “um” and “You know” stand out.'],
  ['score', 'See what to fix. An example score of 86. Next time: plan your first sentence before you start.'],
  ['helps', 'Bravely helps with job interviews, coding rounds, group discussions and everyday speaking.'],
  ['days', 'A minute a day fills your room: seven pictures of a room, from one chair on day 1 to a full room on day 100.'],
];
const STUCK_MS = 6000;

const wantsCalm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
// Phones get an upright film of their own, which is also the lighter one.
const shapeNow = () => (window.innerHeight > window.innerWidth ? 'tall' : 'wide');

/** The first-visit film: the problem, one interview, what to fix, what it helps with. Starts silent, and is easy to skip. */
export function Intro({ onClose }) {
  const { user } = useAuth();
  const dialog = useRef(null);
  const video = useRef(null);
  const go = useRef(null);
  const titleId = useId();
  const aboutId = useId();
  const [shape, setShape] = useState(null);
  const [steps, setSteps] = useState(false);
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) { d.showModal(); d.focus(); }
    const t = setTimeout(() => { setSteps(wantsCalm()); setShape(shapeNow()); }, 0);
    return () => clearTimeout(t);
  }, []);

  const playing = Boolean(shape) && !steps && !done;

  useEffect(() => {
    const v = video.current;
    if (!v || !playing) return;
    if (paused) v.pause();
    // Some phones do not start a film by themselves. The play button is there for them.
    else v.play()?.catch((e) => { if (e?.name === 'NotAllowedError') setPaused(true); });
  }, [paused, playing]);

  useEffect(() => { if (video.current) video.current.muted = muted; }, [muted, playing]);

  // A film that does not move for six seconds is dropped, and the still pictures tell the same story.
  useEffect(() => {
    if (!playing || paused) return undefined;
    let at = -1;
    const look = setInterval(() => {
      if (document.hidden) return;
      const now = video.current?.currentTime ?? 0;
      if (now === at) setSteps(true);
      at = now;
    }, STUCK_MS);
    return () => clearInterval(look);
  }, [playing, paused]);

  // Some computers fail half way into a film, because their graphics chip gives up. The other kind of video takes over
  // from the same moment, then the first kind once more, and after that the still pictures.
  const at = useRef(0);
  const tries = useRef(0);
  const tryAgain = () => {
    const v = video.current;
    if (!v?.error) return;
    tries.current += 1;
    if (tries.current > 2) { setSteps(true); return; }
    v.src = `/intro/${shape}.${tries.current === 1 ? 'mp4' : 'webm'}`;
    v.currentTime = at.current;
    if (!paused) v.play()?.catch(() => { /* the next try follows */ });
  };

  const close = useCallback(() => dialog.current?.close(), []);
  // The Skip button is gone at the end, so the keyboard moves on to the next step.
  useEffect(() => { if (done) go.current?.focus(); }, [done]);

  const next = () => (step === STEPS.length - 1 ? setDone(true) : setStep(step + 1));
  const [picture, says] = STEPS[step];

  return (
    <dialog ref={dialog} tabIndex={-1} className={styles.intro} aria-labelledby={titleId} aria-describedby={aboutId} onClose={onClose}>
      <h2 id={titleId} className="sr-only">How Bravely works</h2>
      <p id={aboutId} className="sr-only">A film of 39 seconds. You choose an interview, Meera, an AI interviewer, asks a question, and you answer out loud. Bravely writes down your words, marks the filler words and gives one thing to fix. It helps with job interviews, coding rounds, group discussions and everyday speaking.</p>

      {playing && (
        <video ref={video} className={styles.film} poster={`/intro/${shape}-ask.webp`} muted playsInline autoPlay preload="auto" tabIndex={-1} aria-hidden="true" disablePictureInPicture onTimeUpdate={(e) => { at.current = e.currentTarget.currentTime || at.current; }} onError={tryAgain} onEnded={() => setDone(true)}>
          <source src={`/intro/${shape}.webm`} type='video/webm; codecs="av01.0.09M.08, opus"' />
          <source src={`/intro/${shape}.mp4`} type="video/mp4" onError={() => setSteps(true)} />
        </video>
      )}
      {shape && steps && !done && (
        <div className={styles.step} aria-live="polite">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={picture} className={styles.film} src={`/intro/${shape}-${picture}.webp`} alt={says} />
        </div>
      )}

      {done && (
        <div className={styles.end} style={{ backgroundImage: `url(/intro/${shape}-end.webp)` }}>
          <div className={styles.turn}>
            <p className={styles.line}>Your turn.</p>
            <p className={styles.small}>One question, about one minute.</p>
            <div className={styles.go}>
              <Link href={user ? '/daily-practice/topic-practice' : '/auth?mode=signup'} className="bv-btn bv-btn--primary" onClick={close} ref={go}>Answer a question <ArrowRight size={18} aria-hidden="true" /></Link>
              <button type="button" className="bv-btn bv-btn--secondary" onClick={close}>Look around first</button>
            </div>
            <p className={styles.note}>The answer and the score in the film are an example. Meera is an AI, not a real person.</p>
          </div>
        </div>
      )}

      {!done && (
        <div className={styles.controls}>
          {steps
            ? <button type="button" className="bv-btn bv-btn--primary" onClick={next}>Next</button>
            : (
              <>
                <button type="button" className="bv-icon-btn" aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused((p) => !p)}>{paused ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}</button>
                <button type="button" className="bv-icon-btn" aria-label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={() => setMuted((m) => !m)}>{muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}</button>
              </>
            )}
          <button type="button" className="bv-btn bv-btn--secondary" onClick={close}>Skip</button>
        </div>
      )}
    </dialog>
  );
}
