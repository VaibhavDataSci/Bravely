import { describe, it, expect } from 'vitest';
import { markFillers } from './coaching';

const kinds = (text) => markFillers(text).filter((s) => s.kind).map((s) => [s.text, s.kind]);

describe('markFillers', () => {
  it('marks hesitations and two-word filler phrases, keeping the original text', () => {
    const text = 'Um, I think, you know, it worked.';
    expect(markFillers(text).map((s) => s.text).join('')).toBe(text);
    expect(kinds(text)).toEqual([['Um,', 'filler'], ['you know,', 'filler']]);
  });

  it('flags words that are only sometimes fillers as soft', () => {
    expect(kinds('It was like basically done')).toEqual([['like', 'soft'], ['basically', 'soft']]);
  });

  it('does not mark ordinary words', () => {
    expect(kinds('We shipped the release on time')).toEqual([]);
  });
});
