import { describe, expect, it } from 'vitest';
import { INTERVIEWERS, dress, kindOf } from './interviewers';
import { pickVoice } from './voice';

const voice = (name, lang) => ({ name, lang });

describe('pickVoice', () => {
  const [meera] = INTERVIEWERS;
  it('prefers a matching Indian English voice', () => {
    const neerja = voice('Microsoft Neerja Online', 'en-IN');
    expect(pickVoice([voice('Samantha', 'en-US'), voice('Microsoft Prabhat Online', 'en-IN'), neerja], meera)).toBe(neerja);
  });
  it('falls back to another matching English voice, then to the device default', () => {
    const samantha = voice('Samantha', 'en-US');
    expect(pickVoice([voice('Daniel', 'en-GB'), samantha], meera)).toBe(samantha);
    expect(pickVoice([voice('Daniel', 'en-GB'), voice('Google Hindi Female', 'hi-IN')], meera)).toBeNull();
    expect(pickVoice([], meera)).toBeNull();
  });
});

const real = (id) => ({ id, photo: `${id}.webp`, real: { face: `/${id}/face/`, photo: `${id}-real.webp` } });

describe('portraits', () => {
  it('uses the portraits when everyone has one', () => {
    const [a, b] = dress([real('meera'), real('arjun')]);
    expect([a.face, b.face]).toEqual(['/meera/face/', '/arjun/face/']);
    expect(a.photo).toBe('meera-real.webp');
    expect(kindOf(a)).toBe('Not a real person');
  });

  it('keeps everyone a 3D character while one portrait is missing', () => {
    const people = dress([real('meera'), { id: 'arjun', photo: 'arjun.webp' }]);
    expect(people.map((p) => p.face)).toEqual([undefined, undefined]);
    expect(people.map(kindOf)).toEqual(['3D character', '3D character']);
  });
});
