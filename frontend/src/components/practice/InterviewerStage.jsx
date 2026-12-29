"use client";
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { kindOf } from '@/lib/interviewers';
import styles from './InterviewerStage.module.css';

const subscribe = (tell) => {
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const forced = new MutationObserver(tell);
  forced.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  system.addEventListener('change', tell);
  return () => { forced.disconnect(); system.removeEventListener('change', tell); };
};
const shownTheme = () => {
  const forced = document.documentElement.dataset.theme;
  if (forced === 'light' || forced === 'dark') return forced;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

/**
 * The interviewer live in the interview room, with the AI label that must always go with them.
 * mode: idle | speaking | listening | thinking | reading. paper: they hold the user's resume. level (0 to 1): how loud the user is, so the interviewer nods at pauses.
 * wide: the person stands at the right of a room that fills the space, with the wall at the left free for words.
 * A still picture shows first, and stays if this device cannot draw 3D.
 */
export function InterviewerStage({ person, face, mode = 'idle', level = 0, paper = false, theme, role = 'AI interviewer', wide = false, className = '', children }) {
  const pageTheme = useSyncExternalStore(subscribe, shownTheme, () => 'light');
  const room = theme || pageTheme;
  const canvasRef = useRef(null);
  const modelRef = useRef(null);
  const roomRef = useRef(room);
  const [live, setLive] = useState(null);

  useEffect(() => { roomRef.current = room; modelRef.current?.set({ theme: room }); }, [room]);
  useEffect(() => { modelRef.current?.set({ mode, level, paper }); }, [mode, level, paper, live]);

  useEffect(() => {
    let gone = false;
    let model = null;
    const f = face?.current;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const make = person.face
      ? import('@/lib/personReal').then((m) => (at) => m.createRealPerson(at, { url: person.face, theme: roomRef.current, calm, ...person.manner }))
      : import('@/lib/person3d').then((m) => (at) => m.createPerson(at, { url: person.model, theme: roomRef.current, calm }));
    make
      .then((create) => (gone ? null : create(canvasRef.current)))
      .then((made) => {
        if (!made) return;
        if (gone) { made.dispose(); return; }
        model = made;
        modelRef.current = made;
        made.set({ theme: roomRef.current });
        if (f) { f.model = made; if (f.speech) made.speak(...f.speech); }
        setLive(person.id);
      })
      .catch(() => { /* no 3D here: the still picture stays */ });
    return () => {
      gone = true;
      if (f?.model === model) f.model = null;
      modelRef.current = null;
      model?.dispose();
    };
  }, [person, face]);

  return (
    <figure className={`${styles.stage} ${className}`} data-room={room} data-wide={wide} data-real={Boolean(person.face)} data-live={live === person.id}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={person.photo} alt="" width={1180} height={948} />
      {/* A canvas keeps its old drawing when the person changes, so each person gets a new one. */}
      <canvas key={person.id} ref={canvasRef} aria-hidden="true" />
      <figcaption><span>{person.name}, {role}</span><small>{kindOf(person)}</small></figcaption>
      {children}
    </figure>
  );
}
