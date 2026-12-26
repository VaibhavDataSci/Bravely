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

/** Best voice this device has: a matching Indian English one, then any matching English one, else the default. */
export function pickVoice(voices, person) {
  const english = voices.filter((v) => /^en/i.test(v.lang) && person.voices.test(v.name));
  return english.find((v) => /^en[-_]IN/i.test(v.lang)) || english[0] || null;
}

/**
 * Speaks for one interviewer. Uses the recording when there is one, else the browser's own voice.
 * onSpeech(cues, clock, text) moves the lips and face, and gets null when the talking stops. onChange(true | false) says if a voice is on.
 */
export function createVoice(person, { onSpeech, onChange }) {
  let run = 0;
  let audio = null;
  const quiet = () => { onSpeech(null); onChange(false); };

  const playRecording = (text, cues, mine) => new Promise((resolve) => {
    audio = new Audio(`/interviewers/${person.id}/${lineKey(text)}.mp3`);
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

  const readAloud = (text, mine) => new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(synth.getVoices(), person);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'en-IN';
    u.rate = 0.98;
    // This voice only says when a word starts, and some only when they begin. So the line is planned ahead, and set right at every word.
    const { cues, words } = cuesForText(text);
    let from = 0;
    u.onstart = () => { if (mine !== run) return; from = performance.now(); onChange(true); if (cues.length) onSpeech(cues, () => (performance.now() - from) / 1000, text); };
    u.onend = resolve;
    u.onerror = resolve;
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

  /** Says one or more lines in turn. Anything being said is cut off. A function in the list is a silent moment: it runs, and the next line waits for it. */
  const say = async (...lines) => {
    stop();
    const mine = run;
    const book = await cuesOf(person);
    for (const text of lines) {
      if (mine !== run) return;
      if (typeof text === 'function') { quiet(); await text(); continue; }
      const cues = book[lineKey(text)];
      const played = cues && await playRecording(text, unpack(cues), mine);
      if (!played && mine === run) await readAloud(text, mine);
    }
    if (mine === run) quiet();
  };

  return { say, stop };
}
