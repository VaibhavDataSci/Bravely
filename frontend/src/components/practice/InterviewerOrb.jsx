"use client";
import React, { useEffect, useRef } from 'react';

/**
 * The AI interviewer as a living voice orb (no face, so no uncanny valley).
 * state: idle | speaking | listening | thinking. `level` (0..1) is live mic loudness while listening.
 * Colours come from the theme tokens, so it follows dark and light mode.
 */
const AMPLITUDE = { idle: 0.025, speaking: 0.06, listening: 0.035, thinking: 0.03 };
const TAU = Math.PI * 2;

// The canvas needs plain colours, so hex tokens are converted here (CSS color-mix() would throw).
function rgba(hex, alpha) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return `rgba(52, 192, 139, ${alpha})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function readColours(el) {
  const s = getComputedStyle(el);
  const v = (name, fallback) => s.getPropertyValue(name).trim() || fallback;
  return { brand: v('--bv-brand', '#34C08B') };
}

export function InterviewerOrb({ state = 'idle', level = 0, size = 280, label }) {
  const canvasRef = useRef(null);
  const live = useRef({ state, level });
  useEffect(() => { live.current = { state, level }; }, [state, level]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    let colours = readColours(canvas);
    const themeObserver = new MutationObserver(() => { colours = readColours(canvas); });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

    let raf = 0;
    let amp = AMPLITUDE.idle;
    const c = size / 2;
    const R = size * 0.3;

    const frame = (ms) => {
      const t = reduced.matches ? 0 : ms / 1000;
      const { state: st, level: lv } = live.current;
      // Ease toward the target so state changes never jump.
      const speakingPulse = st === 'speaking' ? (Math.sin(t * 6.3) * 0.5 + 0.5) * (Math.sin(t * 2.1) * 0.5 + 0.5) : 0;
      const targetAmp = AMPLITUDE[st] + (st === 'listening' ? lv * 0.16 : 0) + speakingPulse * 0.07;
      amp += (targetAmp - amp) * 0.12;

      ctx.clearRect(0, 0, size, size);

      // Organic blob: a circle bent by three slow sine waves.
      ctx.beginPath();
      const N = 96;
      for (let i = 0; i <= N; i += 1) {
        const a = (i / N) * TAU;
        const wobble = Math.sin(3 * a + t * 1.1) * 0.5 + Math.sin(5 * a - t * 1.7) * 0.3 + Math.sin(2 * a + t * 0.6) * 0.2;
        const r = R * (1 + amp * wobble);
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = colours.brand;
      ctx.fill();

      // Thinking: a thin sweeping arc around the orb.
      if (st === 'thinking') {
        const start = (t * 2.4) % TAU;
        ctx.beginPath();
        ctx.arc(c, c, R * 1.28, start, start + Math.PI * 0.6);
        ctx.strokeStyle = rgba(colours.brand, 0.85);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); themeObserver.disconnect(); };
  }, [size]);

  return <canvas ref={canvasRef} role="img" aria-label={label || `AI interviewer, ${state}`} style={{ width: size, height: size, display: 'block' }} />;
}
