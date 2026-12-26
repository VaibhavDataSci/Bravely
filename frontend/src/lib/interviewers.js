// The people who can ask the questions. They are invented and always labelled as AI.
// face: a talking portrait (personReal.js) with its own still picture. Without it the 3D character in model is used.
// manner: how this person moves. relax: how much it takes to bring the portrait's own smile to a calm face, Arjun's smiles more.
// wake: above 1 the eyes open sooner after a blink. steady: only small turns of the head while talking.
// even: those small turns keep coming, so the head never rests for long.
// early: a blink soon after the conversation starts.
// Models: Microsoft Rocketbox (MIT licence, see public/interviewers/LICENSE.txt). Voices: Kokoro.
const PEOPLE = [
  { id: 'meera', name: 'Meera', model: '/interviewers/meera/model.glb', photo: '/interviewers/meera/still.webp', real: { face: '/interviewers/meera/head/', photo: '/interviewers/meera/still-real.webp', manner: { relax: 1, steady: true } }, voices: /neerja|heera|veena|zira|samantha|jenny|sonia|female/i },
  { id: 'arjun', name: 'Arjun', model: '/interviewers/arjun/model.glb', photo: '/interviewers/arjun/still.webp', real: { face: '/interviewers/arjun/head/', photo: '/interviewers/arjun/still-real.webp', manner: { relax: 1.7, wake: 1.9, steady: true, even: true, early: true } }, voices: /prabhat|ravi|rishi|david|daniel|guy|ryan|\bmale/i },
];

/** Portraits are used only when everyone has one, so no interviewer looks more real than the other. */
export const dress = (people) => (people.every((p) => p.real) ? people.map((p) => ({ ...p, ...p.real })) : people);

export const INTERVIEWERS = dress(PEOPLE);

/** The small line under the name. Nobody should think this is a real person. */
export const kindOf = (person) => (person.face ? 'Not a real person' : '3D character');

const KEY = 'bv-interviewer';

export function savedInterviewer(list = INTERVIEWERS) {
  try { return list.find((p) => p.id === localStorage.getItem(KEY)) || list[0]; } catch { return list[0]; }
}

export function saveInterviewer(id) {
  try { localStorage.setItem(KEY, id); } catch { /* applies to this visit only */ }
}
