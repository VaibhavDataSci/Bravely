// Knows from loudness alone when somebody has started to speak and when they have finished.
// Times are in milliseconds and levels are the plain loudness of the sound, from 0 to 1.

const WINDOW = 70; // about four seconds of levels
const BURST = 150; // shorter sounds are clicks, not words
const GAP = 160; // a gap this short is still inside a word
const START = 350;
const SHORT = 4000; // whoever has only said this much is probably still thinking
export const PATIENCE = 3400;
const MOST_PATIENCE = 7000;

/** How loud a voice has to be to count, in a quiet room as well as beside a fan. */
export function voiceLine(levels, peak) {
  const floor = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.15)];
  return Math.max(0.006, floor * 2.2, floor + 0.12 * (peak - floor));
}

/**
 * One answer. Feed it the loudness with hear(level, now); it returns what just happened, or null:
 * start (first words), pause (finished, as far as anyone can tell), back (it was only a pause for thought), silent (nobody spoke).
 * After "back" it waits longer from then on, because this person takes longer pauses.
 */
export function createTurn({ patience = PATIENCE, silentAfter = 30000 } = {}) {
  const levels = [];
  let state = 'waiting';
  let peak = 0;
  let from = null;
  let last = null;
  let run = 0; // how long the present sound has lasted
  let low = 0; // how long it has been quiet inside it
  let spoken = 0;
  let since = 0; // spoken after the pause
  let voiceAt = null;
  let needed = patience;

  const need = () => needed + (spoken < SHORT ? 1400 : 0);

  return {
    get state() { return state; },
    get patience() { return needed; },
    get voiceAt() { return voiceAt; },
    /** 0 while talking, 1 when the pause is long enough to be the end. */
    quiet: (now) => (state === 'talking' && voiceAt !== null ? Math.min(1, Math.max(0, (now - voiceAt) / need())) : 0),
    hear(level, now) {
      from ??= now;
      const dt = last === null ? 0 : now - last;
      last = now;
      peak = Math.max(level, peak * 0.996);
      // The first moments only show how loud the room is.
      const loud = levels.length >= 5 && level > voiceLine(levels, peak);
      levels.push(level);
      if (levels.length > WINDOW) levels.shift();

      if (loud) {
        const before = run;
        run += dt + low;
        low = 0;
        if (run >= BURST) {
          const more = before >= BURST ? run - before : run;
          spoken += more;
          since += more;
          voiceAt = now;
        }
      } else if (run) {
        low += dt;
        if (low > GAP) { run = 0; low = 0; }
      }

      if (state === 'waiting') {
        if (spoken >= START) { state = 'talking'; return 'start'; }
        if (now - from >= silentAfter) { from = now; return 'silent'; }
      } else if (state === 'talking' && now - voiceAt >= need()) {
        state = 'paused';
        since = 0;
        return 'pause';
      } else if (state === 'paused' && since >= START) {
        state = 'talking';
        needed = Math.min(MOST_PATIENCE, needed + 1200);
        return 'back';
      }
      return null;
    },
  };
}

/**
 * Listens to one whole answer. `ear` is what useListener gives. `send(recording, signal)` writes it down and thinks up the next question.
 * While that happens the microphone stays on: whoever goes on talking is not cut off, and the longer answer is sent instead.
 * Resolves to { value } | { error, recording } | { silent } | { repeat } | null when the listening was stopped.
 */
export async function hearOut({ ear, send, onState }) {
  if (!ear.begin()) return null;
  for (;;) {
    onState('listening');
    const why = await ear.pause();
    if (why === 'gone') return null;
    if (why === 'silent' || why === 'repeat') { ear.end(); return { [why]: true }; }
    onState('sending');
    const recording = await ear.soFar();
    const stop = new AbortController();
    const sent = send(recording, stop.signal).then((value) => ({ value }), (error) => ({ error, recording }));
    // At the time limit the recording is over, so there is nothing to go on with.
    const result = await (why === 'limit' ? sent : Promise.race([sent, ear.back()]));
    if (result === 'gone') { stop.abort(); return null; }
    if (result === 'back') { stop.abort(); continue; }
    ear.end();
    return result;
  }
}
