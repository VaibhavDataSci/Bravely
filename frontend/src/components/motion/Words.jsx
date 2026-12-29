import React from 'react';

/** A sentence that arrives word by word, like someone asking it. Remount it (key) to play it again. */
export function Words({ text, delay = 0 }) {
  return text.split(' ').map((word, i) => (
    <React.Fragment key={`${i}-${word}`}>{i > 0 && ' '}<span className="bv-word" style={{ '--i': i, '--d': `${delay}ms` }}>{word}</span></React.Fragment>
  ));
}
