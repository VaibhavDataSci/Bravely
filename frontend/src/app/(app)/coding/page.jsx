"use client";
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Code2, Loader2 } from 'lucide-react';
import CodingSession from '../solo-session/CodingSession';

const REQUIRED_CONFIG_KEYS = ['role', 'roleId', 'experienceLevel', 'interviewRound', 'interviewContext'];

function readSessionConfig() {
  try {
    const raw = sessionStorage.getItem('aia_session_config');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function isValidConfig(config) {
  if (!config) return false;
  if (config.interviewRound !== 'coding') return false;
  return REQUIRED_CONFIG_KEYS.every((k) => typeof config[k] === 'string' && config[k].trim().length > 0);
}

function readSessionResume() {
  try {
    const raw = sessionStorage.getItem('aia_session_resume');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export default function CodingPage() {
  const router = useRouter();
  const [phase, setPhase] = useState('booting');
  const [error, setError] = useState('');
  const [config, setConfig] = useState(null);
  const [resume, setResume] = useState(null);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      setPhase('booting');
      setError('');

      const nextConfig = readSessionConfig();
      const nextResume = readSessionResume();

      if (!isValidConfig(nextConfig)) {
        setError('');
        setPhase('failed');
        return;
      }

      if (cancelled) return;
      setConfig(nextConfig);
      setResume(nextResume);

      setPhase('preparing');
      await new Promise((r) => setTimeout(r, 350));
      if (cancelled) return;

      setPhase('generating');
      await new Promise((r) => setTimeout(r, 350));
      if (cancelled) return;

      setPhase('initializing');
      await new Promise((r) => setTimeout(r, 350));
      if (cancelled) return;

      setPhase('ready');
    };

    boot().catch(() => {
      if (!cancelled) {
        setError('We could not initialize the coding interview environment. Please try again.');
        setPhase('failed');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [runId]);

  const steps = [
    { id: "preparing", label: "Preparing the editor" },
    { id: "generating", label: "Picking your problem" },
    { id: "initializing", label: "Starting the interviewer" },
  ];
  const at = steps.findIndex((s) => s.id === phase);

  if (phase === "ready" && config) {
    return <CodingSession config={config} resume={resume} />;
  }

  return (
    <div className="bv-coding-boot">
      <div className="bv-card bv-coding-card">
        {phase === "failed" ? (
          <>
            <span className="bv-icon-tile" style={{ "--tile": "var(--bv-coding)", width: 48, height: 48, borderRadius: 12 }}><Code2 size={22} aria-hidden="true" /></span>
            <h1 className="bv-h2" style={{ fontSize: 20 }}>Set up a coding round first</h1>
            <p className="bv-sub">{error || "Pick your role, level and the Coding round, and we will open the editor with a problem that fits."}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
              <button type="button" className="bv-btn bv-btn--primary" onClick={() => router.push("/solo-select")}>Set up interview <ArrowRight size={16} aria-hidden="true" /></button>
              <button type="button" className="bv-btn bv-btn--ghost" onClick={() => router.push("/dashboard")}>Back to dashboard</button>
            </div>
          </>
        ) : (
          <>
            <span className="bv-icon-tile" style={{ "--tile": "var(--bv-coding)", width: 48, height: 48, borderRadius: 12 }}><Code2 size={22} aria-hidden="true" /></span>
            <h1 className="bv-h2" style={{ fontSize: 20 }}>Getting your coding round ready</h1>
            <ol className="bv-coding-steps" aria-live="polite">
              {steps.map((s, i) => {
                const done = at > i;
                const active = at === i || (at < 0 && i === 0);
                return (
                  <li key={s.id} data-state={done ? "done" : active ? "active" : "todo"}>
                    <span aria-hidden="true">{done ? <Check size={13} /> : active ? <Loader2 size={13} className="bv-spin" /> : null}</span>
                    {s.label}{done ? <span className="sr-only"> done</span> : ""}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
      <style>{`
        .bv-coding-boot { width: 100vw; height: 100dvh; display: grid; place-items: center; padding: 20px; background: radial-gradient(900px 500px at 50% 20%, color-mix(in srgb, var(--bv-coding) 10%, var(--bv-s0)), var(--bv-s0) 70%); }
        .bv-coding-card { width: min(480px, 100%); padding: 28px; display: flex; flex-direction: column; gap: 14px; }
        .bv-coding-steps { list-style: none; display: flex; flex-direction: column; gap: 10px; margin-top: 4px; }
        .bv-coding-steps li { display: flex; align-items: center; gap: 10px; font-size: 14px; color: var(--bv-t3); }
        .bv-coding-steps li > span:first-child { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; border: 1px solid var(--bv-border); }
        .bv-coding-steps li[data-state="active"] { color: var(--bv-t1); }
        .bv-coding-steps li[data-state="active"] > span:first-child { border-color: var(--bv-brand); color: var(--bv-brand); }
        .bv-coding-steps li[data-state="done"] { color: var(--bv-t2); }
        .bv-coding-steps li[data-state="done"] > span:first-child { background: var(--bv-brand); border-color: var(--bv-brand); color: var(--bv-s0); }
        .bv-spin { animation: spin 1s linear infinite; }
      `}</style>
    </div>
  );
}
