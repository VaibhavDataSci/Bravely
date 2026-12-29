import React from 'react';

/** One plain measurement on a report, inside a <dl>. */
export function Fact({ name, value, hint }) {
  return <div><dt>{name}</dt><dd>{value}{hint && <small>{hint}</small>}</dd></div>;
}

export const spokenTime = (s) => (s < 60 ? `${Math.round(s)} seconds` : `${Math.floor(s / 60)} min${s % 60 ? ` ${Math.round(s % 60)} s` : ''}`);
