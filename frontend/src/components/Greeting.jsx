"use client";
import React, { useEffect, useState } from 'react';
import { Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { greetingFor } from '@/lib/greeting';

const ICONS = { dawn: Sunrise, day: Sun, dusk: Sunset, night: Moon };

export function Greeting({ name, done, className }) {
  const [hour, setHour] = useState(() => new Date().getHours());
  // A page left open since the morning should not still say so at night.
  useEffect(() => {
    const check = () => setHour(new Date().getHours());
    const t = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  const { text, icon } = greetingFor(hour, name, done);
  const Icon = ICONS[icon];
  return <span className={className}><Icon size={22} strokeWidth={2} aria-hidden="true" />{text}</span>;
}
