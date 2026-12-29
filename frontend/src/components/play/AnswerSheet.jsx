"use client";
import { useRouter } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Mic, RotateCcw, Square } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { LINES, asTitle, noteFor, setUpChair, slipFor } from '@/lib/answer';
import { INTERVIEWERS, saveInterviewer, savedInterviewer } from '@/lib/interviewers';
import { audioForm, useRecorder } from '@/lib/useRecorder';
import styles from './Answer.module.css';

const messageFor = (err) => (err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
const BARS = 40;
const EMPTY = 1;

/** The person's voice, filling the line from left to right in the time there is. */
function Wave({ level, seconds, live }) {
  const [bars, setBars] = useState(() => Array(BARS).fill(null));
  const now = useRef(level);
  useEffect(() => { now.current = level; }, [level]);
  useEffect(() => {
    if (!live) return undefined;
    const from = performance.now();
    const t = setInterval(() => {
      const at = Math.min(BARS - 1, Math.floor(((performance.now() - from) / (seconds * 1000)) * BARS));
      setBars((b) => b.map((v, i) => (i === at ? Math.max(v ?? 0, now.current) : i < at ? v ?? 0 : v)));
    }, 80);
    return () => clearInterval(t);
  }, [live, seconds]);
  return <div className={styles.wave} aria-hidden="true">{bars.map((v, i) => <i key={i}>{v != null && <s style={{ '--v': Math.max(0.09, Math.min(1, v * 1.7)) }} />}</i>)}</div>;
}

/** The table and the paper, before anything is on it. */
export function BlankSheet() {
  return (
    <section className={styles.table} aria-busy="true" aria-label="Loading">
      <div className={styles.paper}><ol className={styles.lines} style={{ marginTop: '4.6em' }}>{Array.from({ length: 3 }, (_, i) => <li key={i} className={styles.empty} />)}</ol></div>
    </section>
  );
}

/**
 * One question, six lines. ready -> recording -> writing -> written, then the next line.
 * @param onSheet called with the sheet after every change
 * @param onSpoke called with what the try earned, once the person has read their line
 */
export function AnswerSheet({ sheet, nudges, onSheet, reload, onSpoke }) {
  const router = useRouter();
  const [phase, setPhase] = useState('ready');
  // The line being said again, or null when it is the next empty one.
  const [again, setAgain] = useState(null);
  const [written, setWritten] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [first] = useState(() => savedInterviewer());
  const focus = useRef(null);
  const moved = useRef(false);
  const earned = useRef(null);
  const sendRef = useRef(null);
  const recorder = useRecorder({ maxSeconds: sheet.seconds, onAutoStop: (rec) => sendRef.current?.(rec) });

  const { lines, asks } = sheet;
  const showing = phase === 'written';
  const full = lines.length >= LINES;
  const open = again ?? (showing || full ? null : lines.length + 1);
  const done = full && !again && !showing;

  // The button that was pressed is gone, so the keyboard moves on to the one that took its place.
  useEffect(() => { if (moved.current) focus.current?.focus({ preventScroll: true }); }, [phase, again]);
  const go = (next, place = null) => { moved.current = true; setAgain(place); setPhase(next); };

  const send = async (rec) => {
    if (!rec) { setPhase('ready'); return; }
    const place = open;
    setPhase('writing');
    try {
      const r = await api(`/api/play/line?sheet=${sheet.sheet}&place=${place}`, { method: 'POST', body: audioForm(rec.blob) });
      if (r.progress?.streakGrew) earned.current = r.progress;
      setWritten({ place, note: noteFor(r) });
      onSheet({ ...sheet, lines: place > lines.length ? [...lines, r.line] : lines.map((l, i) => (i === place - 1 ? r.line : l)) });
      go('written');
      reload();
    } catch (err) {
      setError(messageFor(err));
      go('ready', err?.code === 'sheet_moved' ? null : again);
      if (err?.code === 'sheet_moved') reload();
    }
  };
  useEffect(() => { sendRef.current = send; });

  const speak = async () => { setError(null); moved.current = true; if (await recorder.start()) setPhase('recording'); };
  const stop = async () => send(await recorder.stop());
  const onward = () => {
    go('ready');
    if (earned.current) { onSpoke(earned.current); earned.current = null; }
  };
  const sit = (person) => { saveInterviewer(person.id); setUpChair(sheet.question); router.push('/solo-session'); };
  const skip = async () => {
    setBusy(true);
    setError(null);
    try { onSheet((await api('/api/play/sheet/next', { method: 'POST', body: { sheet: sheet.sheet } })).sheet); reload(); } catch (err) { setError(messageFor(err)); }
    setBusy(false);
  };

  const recording = phase === 'recording';
  const talking = recording || phase === 'writing';
  const problem = error || recorder.error;
  const other = INTERVIEWERS.find((p) => p.id !== first.id);
  const slip = slipFor(nudges);

  const ask = open && (
    <li key="ask" className={styles.ask}>
      <small>Line {open} of {LINES}</small>
      <b>{asks[open - 1].ask}</b>
      {talking ? (
        <>
          <div className={styles.voice}>
            <Wave level={recorder.level} seconds={sheet.seconds} live={recording} />
            {recording ? <u role="timer" aria-label="Seconds left">{Math.max(0, sheet.seconds - recorder.seconds)}</u> : <em>Writing it down</em>}
          </div>
          {recording && <button ref={focus} type="button" className={styles.go} onClick={stop}><Square size={15} fill="currentColor" aria-hidden="true" /> Done</button>}
        </>
      ) : (
        <>
          {problem && <p className={styles.problem} role="alert">{problem}</p>}
          <div className={styles.acts}>
            <button ref={focus} type="button" className={styles.go} onClick={speak} disabled={recorder.status === 'requesting'}><Mic size={20} strokeWidth={2.2} aria-hidden="true" /> Speak <em>{sheet.seconds} seconds</em></button>
            {again && <button type="button" className={styles.plain} onClick={() => { setError(null); go('ready'); }}>Keep the old line</button>}
          </div>
        </>
      )}
    </li>
  );

  return (
    <section className={styles.table} data-talking={talking} aria-labelledby="answer-h">
      {slip && <p className={styles.slip}><b>{slip}</b> Your turn?</p>}
      <div className={styles.paper}>
        <h1 id="answer-h">{asTitle(sheet.question)}</h1>
        <p className="sr-only" role="status">{recording ? 'Recording' : phase === 'writing' ? 'Writing it down' : showing ? `Written: ${lines[written.place - 1]} ${written.note}` : ''}</p>
        <ol className={styles.lines}>
          {lines.map((line, i) => {
            const place = i + 1;
            if (place === open) return ask;
            const fresh = showing && place === written.place;
            return (
              <React.Fragment key={place}>
                <li className={styles.line} data-fresh={fresh}>
                  <span>{line}</span>
                  <button type="button" hidden={fresh} disabled={talking} onClick={() => { setError(null); go('ready', place); }} aria-label={`Say line ${place} again`} title="Say it again"><RotateCcw size={18} aria-hidden="true" /></button>
                </li>
                {fresh && (
                  <li className={styles.after}>
                    {written.note && <p>{written.note}</p>}
                    <div className={styles.acts}>
                      <button ref={focus} type="button" className={styles.go} onClick={onward}>{full ? 'Finish' : 'Next line'}</button>
                      <button type="button" className={styles.plain} onClick={() => go('ready', place)}><RotateCcw size={18} aria-hidden="true" /> Say it again</button>
                    </div>
                  </li>
                )}
              </React.Fragment>
            );
          })}
          {open > lines.length && ask}
          {done && (
            <li className={styles.after}>
              {problem && <p className={styles.problem} role="alert">{problem}</p>}
              <div className={styles.acts}>
                <button ref={focus} type="button" className={styles.go} onClick={() => sit(first)}>Say it to {first.name}</button>
                <button type="button" className={styles.plain} onClick={() => sit(other)}>or {other.name}</button>
                <button type="button" className={`${styles.plain} ${styles.skip}`} onClick={skip} disabled={busy}>Next question <ArrowRight size={18} aria-hidden="true" /></button>
              </div>
            </li>
          )}
          {/* Only the next few empty lines, so the page below is not pushed far away. */}
          {Array.from({ length: Math.min(EMPTY, LINES - lines.length - (open > lines.length ? 1 : 0)) }, (_, i) => <li key={`e${i}`} className={styles.empty} aria-hidden="true" />)}
        </ol>
      </div>
    </section>
  );
}
