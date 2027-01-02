"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lookOf, usual } from './look';

const EVERY = 250;
const WIDTH = 480;
const KEY = 'bv-camera';
// How somebody usually sits is taken from the last minute in which the interviewer was asking.
const ASKING_KEPT = 240;

/** True when the camera was on last time and the browser may use it without asking. */
async function wantedBefore() {
  try { return localStorage.getItem(KEY) === 'on' && (await navigator.permissions.query({ name: 'camera' })).state === 'granted'; } catch { return false; }
}
const remember = (on) => { try { if (on) localStorage.setItem(KEY, 'on'); else localStorage.removeItem(KEY); } catch { /* it starts off next time */ } };

/**
 * The person's own camera, for feedback about how they sit and look. The pictures are read by a worker on this device and dropped.
 * note('asking' | 'answer' | null) says what is going on, take() gives the numbers for the answer that just ended, or null.
 */
export function useCamera({ watch = true } = {}) {
  // off -> opening -> on, or 'blocked', 'missing'
  const [state, setState] = useState('off');
  const [stream, setStream] = useState(null);
  const live = useRef(null);
  const asked = useRef(0);
  const now = useRef(null);
  const asking = useRef([]);
  const answer = useRef([]);

  const stop = useCallback(() => {
    asked.current += 1;
    live.current?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    live.current = null;
    setStream(null);
  }, []);

  const open = useCallback(async () => {
    stop();
    const mine = asked.current;
    setState('opening');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user', frameRate: { ideal: 24 } } });
      if (mine !== asked.current) { s.getTracks().forEach((t) => t.stop()); return; }
      live.current = s;
      s.getVideoTracks()[0].onended = () => { stop(); setState('missing'); };
      setStream(s);
      setState('on');
      remember(true);
    } catch (err) {
      if (mine === asked.current) setState(err?.name === 'NotAllowedError' ? 'blocked' : 'missing');
    }
  }, [stop]);

  const close = useCallback(() => { stop(); setState('off'); remember(false); }, [stop]);

  useEffect(() => {
    let gone = false;
    wantedBefore().then((yes) => { if (yes && !gone) open(); });
    return () => { gone = true; stop(); };
  }, [open, stop]);

  useEffect(() => {
    if (!stream || !watch || typeof Worker === 'undefined') return undefined;
    const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: stream });
    video.play().catch(() => {});
    const worker = new Worker('/watch/worker.mjs', { type: 'module' });
    let busy = true;
    worker.onmessage = ({ data }) => {
      busy = false;
      if (data.ready) return;
      // Without the worker the interview goes on as usual, and the report has no camera part.
      if (data.failed) { clearInterval(timer); worker.terminate(); return; }
      if (data.during === 'answer') answer.current.push(data);
      if (data.during === 'asking') { asking.current.push(data); if (asking.current.length > ASKING_KEPT) asking.current.shift(); }
    };
    const timer = setInterval(async () => {
      if (busy || !now.current || document.hidden || video.readyState < 2) return;
      busy = true;
      try {
        const frame = await createImageBitmap(video, { resizeWidth: WIDTH, resizeHeight: Math.round((WIDTH * video.videoHeight) / video.videoWidth) });
        worker.postMessage({ frame, at: performance.now(), during: now.current }, [frame]);
      } catch { busy = false; }
    }, EVERY);
    return () => { clearInterval(timer); worker.terminate(); video.srcObject = null; };
  }, [stream, watch]);

  const note = useCallback((what) => { now.current = what; }, []);
  const take = useCallback(() => { const look = lookOf(answer.current, usual(asking.current)); answer.current = []; return look; }, []);

  return useMemo(() => ({ state, stream, on: state === 'on', open, close, note, take }), [state, stream, open, close, note, take]);
}
