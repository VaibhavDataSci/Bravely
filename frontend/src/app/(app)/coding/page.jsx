"use client";
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Scene } from '@/components/Scene';
import { RETRY_KEY } from '@/lib/codingReport';
import CodingSession from '../solo-session/CodingSession';
import { PROBLEMS } from '../solo-session/codingProblems';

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

// /coding?again=1 opens one problem from a report, with the answer that was given there.
function readRetry() {
  try {
    if (!new URLSearchParams(window.location.search).has('again')) return null;
    const retry = JSON.parse(sessionStorage.getItem(RETRY_KEY));
    return PROBLEMS.some((p) => p.id === retry?.problemId) ? { role: 'Coding round', retry } : null;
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
  // null until the browser has read what was chosen on the setup page.
  const [setup, setSetup] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => { const config = readSessionConfig(); setSetup({ config: readRetry() ?? (isValidConfig(config) ? config : false), resume: readSessionResume() }); }, 0);
    return () => clearTimeout(t);
  }, []);

  if (!setup) return null;
  if (setup.config) return <CodingSession config={setup.config} resume={setup.resume} />;
  return (
    <Scene room="code" full>
      <button type="button" className="bv-btn bv-btn--ghost bv-back" onClick={() => router.push('/dashboard')}><ArrowLeft size={16} aria-hidden="true" /> Dashboard</button>
      <h1 className="bv-scene-title">Solve it out loud</h1>
      <p className="bv-scene-sub">Pick a role, a level and the coding round. The editor opens with problems that fit.</p>
      <div className="bv-scene-actions">
        <button type="button" className="bv-btn bv-btn--primary" onClick={() => router.push('/solo-select')}>Set up a coding round <ArrowRight size={18} aria-hidden="true" /></button>
      </div>
    </Scene>
  );
}
