"use client";
import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Place } from '@/components/motion/Turn';

// The picture leans a little towards the pointer.
const lean = (e) => {
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--x', (0.5 - (e.clientX - box.left) / box.width).toFixed(3));
  e.currentTarget.style.setProperty('--y', (0.5 - (e.clientY - box.top) / box.height).toFixed(3));
};

/** Large picture links: each shows the place it leads to. */
export function Doors({ items, label }) {
  return (
    <ul className="bv-doors" aria-label={label}>
      {items.map(({ href, look, title, minutes, desc }, i) => (
        <li key={href} className="bv-rise" style={{ '--i': i, '--d': '160ms' }}>
          <Link href={href} className="bv-door" onPointerMove={lean}>
            <Place room={look}><span className="bv-door-view" data-look={look} aria-hidden="true"><i /></span></Place>
            <span className="bv-door-text"><b>{title}</b><span>{desc}</span><small>{minutes}</small></span>
            <ArrowRight size={20} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
