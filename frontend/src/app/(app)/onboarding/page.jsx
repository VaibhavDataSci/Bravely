"use client";
import { useRouter } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Mic, MicOff } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder } from '@/lib/useRecorder';
import { markAnswer } from '@/lib/markAnswer';
import { DAILY_GOALS, GOALS, LEVELS, getPrefs, goalById, savePrefs, setupLeftAt, setupSteps } from '@/lib/prefs';
import styles from './Onboarding.module.css';

// welcome -> goal -> level (only for some goals) -> daily -> mic -> ready.
const BARS = 14;
const COUNT = { 2: 'Two', 3: 'Three' };

// A made-up answer, marked by the same code that marks a real one on the report.
const EXAMPLE = markAnswer('Um, our checkout page was slow. I found the cause and cut the wait from nine seconds to two.', [
  { quote: 'our checkout page was slow', note: 'Say what your own job was here' },
  { quote: 'cut the wait from nine seconds to two', note: 'A clear result, with numbers', good: true },
]);

function ExampleFeedback() {
  return (
    <figure className={styles.example}>
      <figcaption>Example of your feedback</figcaption>
      <p className={styles.said}>
        {EXAMPLE.map((piece, i) => {
          const words = piece.parts.map((part, k) => (part.kind === 'filler' ? <span key={k} className={styles.filler}>{part.text}</span> : part.text));
          return piece.note ? <mark key={i} data-good={Boolean(piece.good)} style={{ '--i': i }}>{words}</mark> : <React.Fragment key={i}>{words}</React.Fragment>;
        })}
      </p>
      <ul>
        {EXAMPLE.filter((p) => p.note).map((p) => <li key={p.note} data-good={Boolean(p.good)}>{p.note}</li>)}
      </ul>
    </figure>
  );
}

function Option({ name, value, checked, onChange, children, className = '' }) {
  return (
    <label className={`${styles.option} ${className}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} />
      {children}
      <span className={styles.tick} aria-hidden="true"><Check size={13} /></span>
    </label>
  );
}

// Live level meter so people know the mic works before their first session.
// Nothing is saved: the recorder hook discards the test and releases the mic on unmount.
function MicCheck() {
  const recorder = useRecorder();
  const [heard, setHeard] = useState(false);
  const live = recorder.status === 'recording';

  // Count it as heard once the input clearly rises above background noise.
  useEffect(() => {
    if (!live || heard || recorder.level < 0.12) return undefined;
    const t = setTimeout(() => setHeard(true), 0);
    return () => clearTimeout(t);
  }, [live, heard, recorder.level]);

  return (
    <div className={styles.mic}>
      <div className={styles.meter} data-live={live} aria-hidden="true">
        {Array.from({ length: BARS }, (_, i) => {
          const shape = Math.sin(((i + 0.5) / BARS) * Math.PI);
          return <span key={i} style={{ height: `${live ? 6 + shape * recorder.level * 34 : 6 + shape * 4}px` }} />;
        })}
      </div>
      <div role="status" aria-live="polite">
        {heard ? <span className={styles.heard}><Check size={16} aria-hidden="true" /> We can hear you clearly</span>
          : live ? <span className="bv-sub">Say a few words, like &ldquo;Hi, I&apos;m ready to practise.&rdquo;</span>
            : <span className="bv-sub">Bravely only listens while you practise. This test is not saved.</span>}
      </div>
      {recorder.error && <p className="bv-alert bv-alert--error" role="alert">{recorder.error}</p>}
      {!live ? (
        <button type="button" className="bv-btn bv-btn--secondary" onClick={() => recorder.start()}>
          <Mic size={16} aria-hidden="true" /> {heard ? 'Test again' : 'Test my microphone'}
        </button>
      ) : (
        <button type="button" className="bv-btn bv-btn--ghost" onClick={() => recorder.stop()}>
          <MicOff size={16} aria-hidden="true" /> Stop test
        </button>
      )}
    </div>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const { user, savePreferences } = useAuth();
  // Someone who left in the middle comes back to the same step, with the answers they gave.
  const [prefs, setPrefs] = useState(() => {
    const { goal, level, dailyMinutes } = getPrefs(user);
    return { goal, level, dailyMinutes };
  });
  const [step, setStep] = useState(() => {
    const left = setupLeftAt(user);
    // Someone who finished it comes back to change an answer.
    if (getPrefs(user).onboarded) return 'ready';
    return setupSteps(prefs.goal).includes(left) ? left : 'welcome';
  });
  const [returning] = useState(() => step === 'ready');
  // While changing one answer from the last page: the answers as they were, so Back can undo it.
  const [before, setBefore] = useState(null);
  const mainRef = useRef(null);
  const headingRef = useRef(null);
  const moved = useRef(false);
  // Steps slide the way you are going.
  const [way, setWay] = useState('on');

  // Every step starts at the top, with focus on its heading so screen readers announce it.
  useEffect(() => {
    if (!moved.current) return;
    if (mainRef.current) mainRef.current.scrollTop = 0;
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  // Each answer is kept as it is given. Setup counts as finished once the last page is reached.
  const go = (to, answers = prefs) => {
    const done = to === 'ready';
    const level = done && !setupSteps(answers.goal).includes('level') ? null : answers.level;
    savePrefs(user, { ...answers, level, ...(done ? { step: null, onboarded: true } : before ? {} : { step: to === 'welcome' ? null : to }) }, savePreferences);
    moved.current = true;
    setStep(to);
  };
  const name = (user?.name || '').split(' ')[0];
  const steps = setupSteps(prefs.goal);
  const at = steps.indexOf(step);
  const set = (k) => (v) => {
    const answers = { ...prefs, [k]: v };
    setPrefs(answers);
    if (!before) savePrefs(user, answers, savePreferences);
  };
  const canContinue = step === 'goal' ? Boolean(prefs.goal) : step === 'level' ? Boolean(prefs.level) : true;
  const goal = goalById(prefs.goal) || GOALS[1];
  const asksLevel = steps.includes('level');

  const next = () => {
    setWay('on');
    if (!before) return go(steps[at + 1] || 'ready');
    // A new goal can need a career level that was never asked.
    if (step === 'goal' && asksLevel && !prefs.level) { setStep('level'); return undefined; }
    setBefore(null);
    return go('ready');
  };
  const back = () => {
    setWay('back');
    if (!before) return go(steps[at - 1] || 'welcome');
    setPrefs(before);
    setBefore(null);
    return go('ready', before);
  };
  const change = (to) => { setWay('back'); setBefore(prefs); moved.current = true; setStep(to); };

  const answers = [
    ['goal', 'Goal', goal.label],
    ...(asksLevel ? [['level', 'Career', LEVELS.find((l) => l.id === prefs.level)?.label]] : []),
    ['daily', 'Daily goal', `${prefs.dailyMinutes} minutes a day`],
  ];

  const foot = (
    <div className={styles.foot}>
      <button type="button" className="bv-btn bv-btn--ghost" onClick={back}>{before ? 'Cancel' : <><ArrowLeft size={16} aria-hidden="true" /> Back</>}</button>
      <button type="button" className="bv-btn bv-btn--primary" onClick={next} disabled={!canContinue}>
        {before ? 'Save' : step === 'mic' ? 'Finish setup' : 'Continue'} {!before && <ArrowRight size={16} aria-hidden="true" />}
      </button>
    </div>
  );

  return (
    <div className={styles.root} data-way={way}>
      <header className={styles.top}>
        <span className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bravely-mark.png" alt="" /> Bravely
        </span>
        {step !== 'ready' && !before && <button type="button" className={styles.skip} onClick={() => router.push('/dashboard')}>Skip for now</button>}
      </header>

      {at >= 0 && !before && (
        <div className={styles.progress}>
          <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1} aria-valuetext={`Step ${at + 1} of ${steps.length}`}>
            {steps.map((s, i) => <span key={s} data-done={i <= at} />)}
          </div>
          <span aria-hidden="true">Step {at + 1} of {steps.length}</span>
        </div>
      )}

      <div ref={mainRef} className={styles.main}>
        {step === 'welcome' && (
          <section className={`${styles.step} ${styles.welcome}`} key="welcome">
            <div className={styles.intro}>
              <h1 ref={headingRef} tabIndex={-1} className={styles.title}>Let&apos;s set up your practice{name ? `, ${name}` : ''}</h1>
              <p className={styles.lead}>{prefs.goal ? COUNT[steps.length - 1] : 'Two or three'} quick questions and a microphone check. Your goal decides what you practise first.</p>
            </div>
            <ExampleFeedback />
            <div className={styles.foot}>
              <button type="button" className="bv-btn bv-btn--primary bv-btn--lg" onClick={next}>Get started <ArrowRight size={16} aria-hidden="true" /></button>
            </div>
          </section>
        )}

        {step === 'goal' && (
          <section className={styles.step} key="goal" aria-labelledby="ob-h">
            <h1 id="ob-h" ref={headingRef} tabIndex={-1} className={styles.title}>What do you want to get better at?</h1>
            <div className={styles.options} role="radiogroup" aria-labelledby="ob-h">
              {GOALS.map(({ id, icon: Icon, label, hint }) => (
                <Option key={id} name="goal" value={id} checked={prefs.goal === id} onChange={set('goal')}>
                  <span className="bv-icon-tile"><Icon size={20} aria-hidden="true" /></span>
                  <span className={styles.optionText}><strong>{label}</strong><span>{hint}</span></span>
                </Option>
              ))}
            </div>
            {foot}
          </section>
        )}

        {step === 'level' && (
          <section className={styles.step} key="level" aria-labelledby="ob-h">
            <h1 id="ob-h" ref={headingRef} tabIndex={-1} className={styles.title}>Where are you in your career?</h1>
            <div className={styles.options} role="radiogroup" aria-labelledby="ob-h">
              {LEVELS.map(({ id, icon: Icon, label }) => (
                <Option key={id} name="level" value={id} checked={prefs.level === id} onChange={set('level')}>
                  <span className="bv-icon-tile"><Icon size={20} aria-hidden="true" /></span>
                  <span className={styles.optionText}><strong>{label}</strong></span>
                </Option>
              ))}
            </div>
            {foot}
          </section>
        )}

        {step === 'daily' && (
          <section className={styles.step} key="daily" aria-labelledby="ob-h">
            <h1 id="ob-h" ref={headingRef} tabIndex={-1} className={styles.title}>Pick a daily goal</h1>
            <p className={styles.lead}>Short and regular beats long and rare.</p>
            <div className={styles.options} data-cols="4" role="radiogroup" aria-labelledby="ob-h">
              {DAILY_GOALS.map(({ minutes, label, recommended }) => (
                <Option key={minutes} name="daily" value={minutes} checked={prefs.dailyMinutes === minutes} onChange={set('dailyMinutes')} className={styles.daily}>
                  <b>{minutes} min <small>a day</small></b>
                  <span className={styles.optionText}><span>{label}</span>{recommended && <span className={styles.rec}>Recommended</span>}</span>
                </Option>
              ))}
            </div>
            {foot}
          </section>
        )}

        {step === 'mic' && (
          <section className={styles.step} key="mic" aria-labelledby="ob-h">
            <h1 id="ob-h" ref={headingRef} tabIndex={-1} className={styles.title}>Check your microphone</h1>
            <p className={styles.lead}>Your browser will ask for permission. A quiet room and a headset mic give the most accurate feedback.</p>
            <MicCheck />
            {foot}
          </section>
        )}

        {step === 'ready' && (
          <section className={styles.step} key="ready" aria-labelledby="ob-h">
            <h1 id="ob-h" ref={headingRef} tabIndex={-1} className={styles.title}>{returning ? 'Your practice' : <>You&apos;re all set</>}</h1>
            <p className={styles.lead}>{returning ? 'Change an answer whenever your goal changes.' : 'Start with one short session. You get a score and notes on what you said.'}</p>
            <dl className={styles.summary}>
              {answers.map(([id, label, value]) => (
                <div key={id}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                  <dd><button type="button" onClick={() => change(id)}>Change<span className="sr-only"> {label.toLowerCase()}</span></button></dd>
                </div>
              ))}
            </dl>
            <div className={`${styles.foot} ${styles.end}`}>
              <button type="button" className="bv-btn bv-btn--ghost" onClick={() => router.push('/dashboard')}>Go to dashboard</button>
              <button type="button" className="bv-btn bv-btn--primary" onClick={() => router.push(goal.start)}>{goal.startLabel} <ArrowRight size={16} aria-hidden="true" /></button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
