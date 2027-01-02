"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Blank } from '@/components/practice/Blank';
import { Scene } from '@/components/Scene';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import { LEVELS as CAREER, getPrefs } from '@/lib/prefs';
import { TIMES, partsOf, usualTime } from '@/lib/plan';
import { getResume, RESUME_ACCEPT, resumeFileError, uploadResume } from '@/lib/resume';
import {
  EXPERIENCE_LEVELS, INTERVIEW_ROUNDS, CONTEXT_TOOLTIPS, ROLE_CATEGORIES,
  getContextsForRole, suggestContextsFromResume, suggestRolesFromResume,
} from './roleData';
import styles from './SoloSelect.module.css';

// The same choices as roleData, worded to be read inside the sentence.
const LEVELS = EXPERIENCE_LEVELS.map((l) => ({ ...l, desc: `${l.years} years`, short: l.id === 'fresher' ? 'entry' : l.name.toLowerCase().replace('-level', '') }));
const ROUND_WORDS = { hr: ['HR', 'Stories, teamwork, difficult moments'], technical: ['technical', 'Concepts, debugging, past work'], coding: ['coding', 'Solve problems and explain them'], system_design: ['system design', 'Plan something large'] };
const ROUNDS = INTERVIEW_ROUNDS.map((r) => ({ ...r, short: ROUND_WORDS[r.id][0], desc: ROUND_WORDS[r.id][1] }));
const FOCUS_WORDS = { General: 'the basics', FAANG: 'big tech', Startup: 'startups', 'Product-Based': 'product companies', 'Service-Based': 'service companies', Enterprise: 'large companies', 'FAANG PM': 'big tech', 'Startup PM': 'startups', Azure: 'Azure' };
const plain = (word) => (/^[A-Z][a-z]+(-[A-Z][a-z]+)*$/.test(word) ? word.toLowerCase() : word);
const asOption = (name) => ({ id: name, name, desc: CONTEXT_TOOLTIPS[name], short: FOCUS_WORDS[name] || name.split(' ').map(plain).join(' ') });
const TIME_WORDS = { 30: 'A first interview', 60: 'A full round', 90: 'A long final round' };
const TIME_OPTIONS = TIMES.map((t) => ({ id: t, name: `${t} minutes`, short: `${t} minutes`, desc: TIME_WORDS[t] }));
const GAPS = { 4: 'Fill in the four gaps', 3: 'Fill in the three gaps', 2: 'Fill in the two gaps', 1: 'One gap left' };
const NEXT = { role: 'level', level: 'round', round: 'context', context: null };

export default function InterviewSetupPage() {
  const router = useRouter();
  const fileInputRef = useRef(null);
  const enter = useRef(null);
  const [role, setRole] = useState(null);
  const { user } = useAuth();
  // Starts with the career level from setup.
  const [level, setLevel] = useState(() => { const said = CAREER.find((l) => l.id === getPrefs(user).level); return LEVELS.find((l) => l.id === said?.interview) ?? null; });
  const [round, setRound] = useState(null);
  const [context, setContext] = useState(null);
  // The usual time for the level, until another one is picked.
  const [picked, setPicked] = useState(null);
  const minutes = picked ?? usualTime(level?.id ?? 'fresher');
  const [open, setOpen] = useState(null);

  // undefined while loading, null when nothing is saved.
  const [savedResume, setSavedResume] = useState(undefined);
  const [savedFailed, setSavedFailed] = useState(false);
  const [useSaved, setUseSaved] = useState(true);
  const [tempResume, setTempResume] = useState(null);
  const [reading, setReading] = useState(false);
  const [resumeError, setResumeError] = useState('');
  const savedOn = Boolean(savedResume) && useSaved && !tempResume;
  const activeResume = tempResume || (savedOn ? savedResume : null);

  useEffect(() => {
    let cancelled = false;
    getResume()
      .then((resume) => { if (!cancelled) setSavedResume(resume); })
      .catch(() => { if (!cancelled) { setSavedResume(null); setSavedFailed(true); } });
    return () => { cancelled = true; };
  }, []);

  const roleGroups = useMemo(() => {
    const suggested = activeResume ? suggestRolesFromResume(activeResume) : [];
    const rest = Object.entries(ROLE_CATEGORIES).map(([name, items]) => [name, items.filter((r) => !suggested.some((s) => s.id === r.id))]).filter(([, items]) => items.length);
    return suggested.length ? [['From your resume', suggested], ...rest] : rest;
  }, [activeResume]);
  const contextGroups = useMemo(() => {
    if (!role || !round) return [];
    const all = getContextsForRole(role.id, round.id);
    const suggested = activeResume ? suggestContextsFromResume(activeResume, role.id).filter((c) => all.includes(c)) : [];
    const rest = [suggested.length ? 'Everything' : null, all.filter((c) => !suggested.includes(c)).map(asOption)];
    return suggested.length ? [['From your resume', suggested.map(asOption)], rest] : [rest];
  }, [role, round, activeResume]);

  // What can be asked about depends on the role and the round, so changing either empties the last gap.
  const chosen = { role, level, round, context };
  const choose = (gap, value) => {
    ({ role: setRole, level: setLevel, round: setRound, context: setContext })[gap](value);
    const after = { ...chosen, [gap]: value };
    if ((gap === 'role' || gap === 'round') && value.id !== chosen[gap]?.id) { setContext(null); after.context = null; }
    // The next empty gap opens by itself, so the sentence fills in one go.
    let next = NEXT[gap];
    while (next && after[next]) next = NEXT[next];
    setOpen(next && !(next === 'context' && !(after.role && after.round)) ? next : null);
    if (Object.values(after).every(Boolean)) setTimeout(() => enter.current?.focus({ preventScroll: true }), 0);
  };
  const openers = useMemo(() => Object.fromEntries(Object.keys(NEXT).map((gap) => [gap, (on) => setOpen((now) => (on ? gap : now === gap ? null : now))])), []);
  const gap = useCallback((name) => ({ value: chosen[name], open: open === name, onOpen: openers[name], onPick: (v) => choose(name, v) }), [role, level, round, context, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const gapTime = { value: TIME_OPTIONS.find((t) => t.id === minutes), open: open === 'time', onOpen: useCallback((on) => setOpen((now) => (on ? 'time' : now === 'time' ? null : now)), []), onPick: (t) => { setPicked(t.id); setOpen(null); } };

  const attachResume = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const invalid = resumeFileError(file);
    setResumeError(invalid);
    if (invalid) return;
    setReading(true);
    try {
      setTempResume(await uploadResume(file, { save: false }));
    } catch (err) {
      setResumeError(err instanceof ApiError ? err.message : 'Could not read that file.');
    }
    setReading(false);
  };

  const ready = Boolean(role && level && round && context);
  const coding = round?.id === 'coding';
  const plan = ready && !coding ? partsOf({ minutes, interviewRound: round.id, interviewContext: context.id, useResume: savedOn }).slice(1).map((p) => p.label) : [];
  const start = () => {
    if (!ready) return;
    if (activeResume) sessionStorage.setItem('aia_session_resume', JSON.stringify(activeResume));
    else sessionStorage.removeItem('aia_session_resume');
    sessionStorage.setItem('aia_session_config', JSON.stringify({
      minutes: coding ? undefined : minutes,
      role: role.name,
      roleId: role.id,
      experienceLevel: level.id,
      interviewRound: round.id,
      interviewContext: context.id,
      levelName: level.name,
      roundName: round.name,
      useResume: savedOn,
    }));
    router.push(coding ? '/coding' : '/solo-session');
  };

  return (
    <Scene room="pair" full className={styles.scene}>
      <Link href="/dashboard" className="bv-btn bv-btn--ghost bv-back"><ArrowLeft size={16} aria-hidden="true" /> Dashboard</Link>
      <h1 className="sr-only">Set up your interview</h1>
      <div className={styles.sentence}>
        <div>My job: <Blank label="Role" empty="choose a job" search groups={roleGroups} {...gap('role')} /></div>
        <div>My level: <Blank label="Experience level" empty="choose a level" groups={[[null, LEVELS]]} {...gap('level')} /></div>
        <div>My round: <Blank label="Interview round" empty="choose a round" groups={[[null, ROUNDS]]} {...gap('round')} /></div>
        <div>My focus: <Blank label="Focus" empty="one thing" groups={contextGroups} disabled={!role || !round} {...gap('context')} /></div>
        {!coding && <div>My time: <Blank label="Time" empty="choose a time" groups={[[null, TIME_OPTIONS]]} {...gapTime} /></div>}
      </div>
      <div className={styles.go}>
        <button ref={enter} type="button" className="bv-btn bv-btn--primary" disabled={!ready} onClick={start}>Enter the room <ArrowRight size={20} aria-hidden="true" /></button>
        <span role="status">{!ready ? GAPS[Object.values(chosen).filter((v) => !v).length] : coding ? 'Up to 45 minutes' : plan.map((p, i) => (i && !/^(SQL|AWS|SRE|API|ML)/.test(p) ? p[0].toLowerCase() + p.slice(1) : p)).join(', ')}</span>
      </div>

      <div className={styles.resume}>
        {tempResume ? (
          <p><b>{tempResume.filename}</b> is used for suggestions here. The interviewer does not see it.
            <button type="button" className="bv-icon-btn" aria-label="Remove attached resume" onClick={() => setTempResume(null)}><X size={16} aria-hidden="true" /></button></p>
        ) : savedResume ? (
          <p>
            <label><input type="checkbox" role="switch" className={styles.switch} checked={useSaved} onChange={(e) => setUseSaved(e.target.checked)} /> The interviewer can read <b>{savedResume.filename}</b></label>
          </p>
        ) : savedResume === null ? (
          <p className={styles.two}>
            <span><button type="button" className={styles.link} disabled={reading} onClick={() => fileInputRef.current?.click()}>{reading ? 'Reading…' : 'Add a resume'}</button> for suggestions here</span>
            <span><Link href="/profile">Save one</Link> for the interviewer to read</span>
          </p>
        ) : null}
        {savedFailed && <p>Could not load your saved resume, so it is off for this interview.</p>}
        {resumeError && <p className={styles.error} role="alert">{resumeError}</p>}
        <input ref={fileInputRef} type="file" accept={RESUME_ACCEPT} hidden aria-label="Resume file" onChange={attachResume} />
      </div>
    </Scene>
  );
}
