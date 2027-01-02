"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AUDIO, ERRORS, canRecord, codeFor, pickMimeType } from './useRecorder';
import { createTurn } from './turns';

const EVERY = 60;
const MAX_SECONDS = 180;
// Speech-to-text invents words in a long silence, so the recording is sent only up to just after the last word.
const TAIL = 900;

/**
 * A microphone that stays open for a whole conversation, and records only the answers.
 * Nobody presses anything: pause() resolves when the person has finished, back() when they go on after all. See hearOut in turns.js.
 */
export function useListener({ maxSeconds = MAX_SECONDS, silentAfter } = {}) {
  const [errorCode, setErrorCode] = useState(null);
  const [level, setLevel] = useState(0);
  // What the screen needs to know about the answer: null when nothing is recorded.
  const [answer, setAnswer] = useState(null);
  const mic = useRef(null); // { stream, ctx, timer }
  const take = useRef(null); // the answer being recorded
  const patience = useRef(undefined);

  const tell = useCallback((why) => {
    const t = take.current;
    if (!t) return;
    if (t.wait) { const { on, resolve } = t.wait; if (on(why)) { t.wait = null; resolve(why); } }
  }, []);

  const end = useCallback(() => {
    const t = take.current;
    take.current = null;
    if (t?.rec.state === 'recording') t.rec.stop();
    t?.wait?.resolve('gone');
    setAnswer(null);
  }, []);

  const close = useCallback(() => {
    end();
    const m = mic.current;
    mic.current = null;
    if (!m) return;
    clearInterval(m.timer);
    m.ctx.close().catch(() => {});
    m.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    setLevel(0);
  }, [end]);

  const open = useCallback(async () => {
    setErrorCode(null);
    if (mic.current) return true;
    if (!canRecord()) { setErrorCode('unsupported'); return false; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO, autoGainControl: true } });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume?.().catch(() => {});
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      // A timer, because a page in the background gets no animation frames and would never hear the end of an answer.
      const timer = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
        const loud = Math.sqrt(sum / buf.length);
        setLevel(Math.min(1, loud * 4));
        const t = take.current;
        if (!t) return;
        const now = performance.now();
        const event = t.turn.hear(loud, now);
        patience.current = t.turn.patience;
        const seconds = Math.floor((now - t.from) / 1000);
        const quiet = Math.round(t.turn.quiet(now) * 10) / 10;
        const started = t.turn.state !== 'waiting';
        setAnswer((a) => (a && a.seconds === seconds && a.quiet === quiet && a.started === started ? a : { seconds, quiet, started }));
        if (event) tell(event);
        if (seconds >= maxSeconds) tell(started ? 'limit' : 'silent');
      }, EVERY);
      mic.current = { stream, ctx, timer };
      stream.getTracks().forEach((t) => { t.onended = () => { close(); setErrorCode('missing'); }; });
      return true;
    } catch (err) {
      setErrorCode(codeFor(err));
      return false;
    }
  }, [close, maxSeconds, tell]);

  const ear = useMemo(() => {
    const until = (on) => new Promise((resolve) => { if (take.current) take.current.wait = { on, resolve }; else resolve('gone'); });
    return {
      begin() {
        end();
        if (!mic.current) return false;
        const type = pickMimeType();
        const rec = new MediaRecorder(mic.current.stream, type ? { mimeType: type } : undefined);
        const t = { rec, type: rec.mimeType || type || 'audio/webm', chunks: [], from: performance.now(), turn: createTurn({ patience: patience.current, silentAfter }), wait: null };
        rec.ondataavailable = (e) => { if (e.data.size) t.chunks.push([performance.now(), e.data]); };
        rec.start(250);
        take.current = t;
        setAnswer({ seconds: 0, quiet: 0, started: false });
        return true;
      },
      pause: () => until((why) => ['pause', 'silent', 'limit', 'repeat'].includes(why)),
      back: () => until((why) => why === 'back'),
      /** The answer up to its last word. The recording itself goes on. */
      async soFar() {
        const t = take.current;
        if (!t) return null;
        await new Promise((r) => { setTimeout(r, 40); });
        const upTo = (t.turn.voiceAt ?? performance.now()) + TAIL;
        const parts = t.chunks.filter(([at], i) => i === 0 || at <= upTo);
        return { blob: new Blob(parts.map(([, data]) => data), { type: t.type }), durationSec: (Math.min(upTo, performance.now()) - t.from) / 1000 };
      },
      end,
    };
  }, [end, silentAfter]);

  /** The person says they are finished, or wants the question again. */
  const finish = useCallback(() => tell('pause'), [tell]);
  const repeat = useCallback(() => tell('repeat'), [tell]);

  useEffect(() => close, [close]);

  return { open, close, ear, finish, repeat, level, answer, errorCode, error: errorCode && ERRORS[errorCode] };
}
