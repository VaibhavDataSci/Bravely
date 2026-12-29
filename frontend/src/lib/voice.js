import { api } from './api';
import { cuesForText } from './lipSync';

/** Short name for a line, used for its recording. scripts/record-voices.py makes the same one. */
export function lineKey(text) {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h.toString(36);
}

const books = {};
const cuesOf = (person) => {
  books[person.id] ||= fetch(`/interviewers/${person.id}/lines.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return books[person.id];
};
/** Saved as one flat list to keep the file small: shape, start, end, in hundredths of a second. */
export const unpack = (flat) => Array.from({ length: Math.floor(flat.length / 3) }, (_, i) => [flat[i * 3], flat[i * 3 + 1] / 100, flat[i * 3 + 2] / 100]);

// Lines without a recording are spoken by the server. They are kept, so a question that is asked again needs no second trip.
const live = new Map();
let noService = false;
/** Starts making the sound of a line before it is needed. Resolves to { url, cues }, or null when the server has no voice. */
export async function prepareLine(person, text) {
  if (noService || !text || lineKey(text) in await cuesOf(person)) return null;
  const key = `${person.id} ${text}`;
  if (!live.has(key)) {
    if (live.size > 40) live.delete(live.keys().next().value);
    live.set(key, api('/api/voice', { method: 'POST', body: { person: person.id, text }, signal: AbortSignal.timeout(6000) })
      .then(({ mp3, cues }) => ({ url: `data:audio/mpeg;base64,${mp3}`, cues: unpack(cues) }))
      .catch((err) => { live.delete(key); if (err.code === 'no_voice') noService = true; return null; }));
  }
  return live.get(key);
}

/** Best voice this device has: a matching Indian English one, then any matching English one, else the default. */
export function pickVoice(voices, person) {
  const english = voices.filter((v) => /^en/i.test(v.lang) && person.voices.test(v.name));
  return english.find((v) => /^en[-_]IN/i.test(v.lang)) || english[0] || null;
}

// Some browsers have no voice at all and never say so. Then the line is only on the screen, for as long as it takes to read it.
const NO_VOICE = 2000;
const readingTime = (text) => 900 + text.length * 55;

/**
 * Speaks for one interviewer. Uses the recording when there is one, then the server's voice, else the browser's own.
 * onSpeech(cues, clock, text) moves the lips and face, and gets null when the talking stops. onChange(true | false) says if a voice is on.
 */
export function createVoice(person, { onSpeech, onChange }) {
  let run = 0;
  let audio = null;
  const quiet = () => { onSpeech(null); onChange(false); };

  const play = (url, text, cues, mine) => new Promise((resolve) => {
    audio = new Audio(url);
    const mineOnly = audio;
    audio.onended = () => resolve(true);
    audio.onerror = () => resolve(false);
    audio.onpause = () => { if (mine !== run) resolve(true); };
    audio.play().then(() => {
      if (mine !== run) { mineOnly.pause(); return; }
      onChange(true);
      onSpeech(cues, () => mineOnly.currentTime, text);
    }).catch(() => resolve(false));
  });

  const readAloud = (text, mine) => new Promise((done) => {
    let watch;
    const resolve = () => { clearTimeout(watch); done(); };
    const synth = window.speechSynthesis;
    if (!synth) { watch = setTimeout(resolve, readingTime(text)); return; }
    watch = setTimeout(() => { synth.cancel(); setTimeout(resolve, readingTime(text)); }, NO_VOICE);
    const u = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(synth.getVoices(), person);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'en-IN';
    u.rate = 0.98;
    // This voice only says when a word starts, and some only when they begin. So the line is planned ahead, and set right at every word.
    const { cues, words } = cuesForText(text);
    let from = 0;
    u.onstart = () => {
      if (mine !== run) return;
      // It may also start and never report the end.
      clearTimeout(watch);
      watch = setTimeout(resolve, 4000 + text.length * 130);
      from = performance.now(); onChange(true); if (cues.length) onSpeech(cues, () => (performance.now() - from) / 1000, text);
    };
    u.onend = resolve;
    u.onerror = (e) => { if (e.error === 'canceled' || e.error === 'interrupted') { if (mine !== run) resolve(); return; } clearTimeout(watch); watch = setTimeout(resolve, readingTime(text)); };
    u.onboundary = (e) => {
      if (mine !== run || (e.name && e.name !== 'word')) return;
      const word = words.findLast(([at]) => at <= e.charIndex);
      if (word) from = performance.now() - word[1] * 1000;
    };
    synth.speak(u);
  });

  const stop = () => {
    run += 1;
    audio?.pause();
    audio = null;
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    quiet();
  };

  /** Says one or more lines in turn. Anything being said is cut off. A function in the list is a silent moment: it runs, and the next line waits for it.
   * Resolves to true when all of it was said, and to false when it was cut off. */
  const say = async (...lines) => {
    stop();
    const mine = run;
    const book = await cuesOf(person);
    // The next lines are made while the first one is said.
    lines.forEach((text) => { if (typeof text === 'string') prepareLine(person, text); });
    for (const text of lines) {
      if (mine !== run) return false;
      if (typeof text === 'function') { quiet(); await text(); continue; }
      const cues = book[lineKey(text)];
      const made = cues ? { url: `/interviewers/${person.id}/${lineKey(text)}.mp3`, cues: unpack(cues) } : await prepareLine(person, text);
      if (mine !== run) return false;
      const played = made && await play(made.url, text, made.cues, mine);
      if (!played && mine === run) await readAloud(text, mine);
    }
    if (mine !== run) return false;
    quiet();
    return true;
  };

  return { say, stop };
}
