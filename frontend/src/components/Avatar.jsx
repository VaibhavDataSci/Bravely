import React, { useMemo } from 'react';
import { avatarFor } from '@/lib/avatar';

const round = (n) => Math.round(n * 10) / 10;

function Shape({ shape, folds, parts, ink, accent }) {
  const [a, b, c, d] = parts;
  const step = 360 / folds;
  const spin = (deg, key, child) => <g key={key} transform={`rotate(${round(deg)})`}>{child}</g>;
  const each = (fn) => Array.from({ length: folds }, (_, i) => fn(i * step, i));

  if (shape === 'voice') { // a spoken word, bent round into a circle
    const heights = [a, b, c, b].map((h) => 7 + h * 15);
    return (
      <>
        <g stroke={ink} strokeWidth="5" strokeLinecap="round">
          {each((deg, i) => heights.map((h, j) => spin(deg + (j * step) / 4, `${i}-${j}`, <line y1={-17} y2={round(-17 - h)} />)))}
        </g>
        <circle r={round(6 + d * 4)} fill={accent} />
      </>
    );
  }
  if (shape === 'petals') {
    const length = 15 + a * 4;
    return (
      <>
        {each((deg, i) => spin(deg, i, <ellipse cy={round(-19 - b * 3)} rx={round(6 + c * 4)} ry={round(length)} fill={ink} />))}
        {each((deg, i) => spin(deg + step / 2, `s${i}`, <circle cy="-33" r={round(2.5 + d * 2.5)} fill={accent} />))}
        <circle r="8" fill={accent} />
      </>
    );
  }
  if (shape === 'rings') { // half circles turning round each other
    return [38, 27, 16].map((r, i) => {
      const long = 2 * Math.PI * r;
      const cover = 0.42 + parts[i] * 0.34;
      return <circle key={r} r={r} fill="none" stroke={i === 1 ? accent : ink} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${round(long * cover)} ${round(long)}`} transform={`rotate(${Math.round(parts[(i + 1) % 4] * 360)})`} />;
    }).concat(<circle key="mid" r="5" fill={ink} />);
  }
  return (
    <>
      {each((deg, i) => spin(deg, i, <><circle cy="-33" r={round(5 + a * 4)} fill={ink} /><circle cy="-17" r={round(3.5 + b * 3.5)} fill={accent} /></>))}
      {each((deg, i) => spin(deg + step / 2, `h${i}`, <circle cy={round(-25 - c * 4)} r={round(3 + d * 3)} fill={ink} />))}
      <circle r="6" fill={ink} />
    </>
  );
}

/** Decorative: the person's name is always written next to it. */
export function Avatar({ name, size = 40, className }) {
  const art = useMemo(() => avatarFor(name), [name]);
  return (
    <svg className={className} width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true" focusable="false" style={{ display: 'block', flex: 'none', borderRadius: '50%', background: art.ground }}>
      <g transform={`rotate(${art.turn})`}><Shape {...art} /></g>
    </svg>
  );
}
