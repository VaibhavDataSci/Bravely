"use client";
import React, { useEffect, useRef } from 'react';

/**
 * The AI interviewer as a living voice orb (no face, so no uncanny valley).
 * state: idle | speaking | listening | thinking. `level` (0..1) is live mic loudness while listening.
 * Colours come from the theme tokens, so it follows dark and light mode.
 */
const AMPLITUDE = { idle: 0.025, speaking: 0.06, listening: 0.035, thinking: 0.03 };
const TAU = Math.PI * 2;

// Canvas gradients need plain colours, so hex tokens are converted here (CSS color-mix() would throw).
function rgba(hex, alpha) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return `rgba(63, 183, 197, ${alpha})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function readColours(el) {
  const s = getComputedStyle(el);
  const v = (name, fallback) => s.getPropertyValue(name).trim() || fallback;
  return { brand: v('--bv-brand', '#3FB7C5'), hover: v('--bv-brand-hover', '#5CC8D4'), solid: v('--bv-brand-solid', '#1E5C6B') };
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
    let glow = 0.4;
    const c = size / 2;
    const R = size * 0.3;

    const frame = (ms) => {
      const t = reduced.matches ? 0 : ms / 1000;
      const { state: st, level: lv } = live.current;
      // Ease toward the target so state changes never jump.
      const speakingPulse = st === 'speaking' ? (Math.sin(t * 6.3) * 0.5 + 0.5) * (Math.sin(t * 2.1) * 0.5 + 0.5) : 0;
      const targetAmp = AMPLITUDE[st] + (st === 'listening' ? lv * 0.16 : 0) + speakingPulse * 0.07;
      amp += (targetAmp - amp) * 0.12;
      const targetGlow = st === 'listening' ? 0.45 + lv * 0.5 : st === 'speaking' ? 0.55 + speakingPulse * 0.3 : st === 'thinking' ? 0.5 : 0.35;
      glow += (targetGlow - glow) * 0.08;

      ctx.clearRect(0, 0, size, size);

      // Soft outer glow.
      const halo = ctx.createRadialGradient(c, c, R * 0.6, c, c, c);
      halo.addColorStop(0, rgba(colours.brand, glow * 0.45));
      halo.addColorStop(1, rgba(colours.brand, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, size, size);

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
      const body = ctx.createRadialGradient(c - R * 0.35, c - R * 0.4, R * 0.1, c, c, R * 1.15);
      body.addColorStop(0, colours.hover);
      body.addColorStop(0.45, colours.brand);
      body.addColorStop(1, colours.solid);
      ctx.fillStyle = body;
      ctx.fill();

      // Slow inner sheen gives depth without a face.
      ctx.save();
      ctx.clip();
      const sx = c + Math.cos(t * 0.5) * R * 0.35;
      const sy = c - R * 0.35 + Math.sin(t * 0.7) * R * 0.15;
      const sheen = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 0.9);
      sheen.addColorStop(0, 'rgba(255,255,255,0.35)');
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, size, size);
      ctx.restore();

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
