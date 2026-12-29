// The film's timetable, in seconds. The video in public/intro is cut to these same times.
export const SCENES = [
  { name: 'what', at: 0 },
  { name: 'choose', at: 3.8, beats: [5.5, 6.3, 7.1, 7.9, 9.7] },
  { name: 'walk', at: 10.4 },
  { name: 'ask', at: 12.4, beats: [14.9] },
  { name: 'answer', at: 18.4 },
  { name: 'report', at: 23 },
  { name: 'interviews', at: 28.6 },
  { name: 'coding', at: 30.5 },
  { name: 'groups', at: 32.4 },
  { name: 'daily', at: 34.3 },
  { name: 'days', at: 36.2 },
  { name: 'end', at: 39.8 },
];
export const END = SCENES.length - 1;

/** Which scene the film is in, and how many of that scene's own moments have passed. */
export function sceneAt(t) {
  const scene = SCENES.findLastIndex((s) => t >= s.at);
  return { scene, beat: (SCENES[scene].beats || []).filter((b) => t >= b).length };
}

/** The next scene that has something to say, with everything in it already there. For people who turn motion off. */
export function nextStill(scene) {
  const next = SCENES.findIndex((s, i) => i > scene && s.name !== 'walk');
  return { scene: next, beat: SCENES[next].beats?.length ?? 0 };
}
