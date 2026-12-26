import { markFillers } from './coaching';

const clean = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');

/** The questions of a session, one for each answer. Empty when they cannot be told apart. */
export function splitQuestions(question, count) {
  if (!question) return [];
  if (count === 1) return [question.replace(/^1\. /, '')];
  const all = question.split(/(?:^|\s)\d{1,2}\. /).filter(Boolean);
  return all.length === count ? all : [];
}

/**
 * One answer cut into pieces: { text, note, good, parts }. `parts` carries the filler words inside each piece.
 * A note whose words are not in this answer is left out, and so is one that overlaps an earlier note.
 */
export function markAnswer(text, notes = []) {
  const words = [...text.matchAll(/\S+/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, key: clean(m[0]) })).filter((w) => w.key);
  const found = [];
  for (const { quote, note, good } of notes) {
    const want = quote.split(/\s+/).map(clean).filter(Boolean);
    const i = want.length ? words.findIndex((_, start) => want.every((w, k) => words[start + k]?.key === w)) : -1;
    if (i < 0) continue;
    const at = words[i].at, end = words[i + want.length - 1].end;
    if (!found.some((f) => at < f.end && end > f.at)) found.push({ at, end, note, good });
  }
  const pieces = [];
  let from = 0;
  const add = (piece, to) => { if (to > from) pieces.push({ ...piece, text: text.slice(from, to), parts: markFillers(text.slice(from, to)) }); from = to; };
  for (const { at, end, note, good } of found.sort((a, b) => a.at - b.at)) { add({}, at); add({ note, good }, end); }
  add({}, text.length);
  return pieces;
}

/** Every answer of a session. Each note is shown once, on the first answer that has its words. */
export function markAnswers(texts, notes = []) {
  const shown = new Set();
  return texts.map((text) => {
    const pieces = markAnswer(text, notes.filter((n) => !shown.has(n)));
    for (const n of notes) if (pieces.some((p) => p.note === n.note)) shown.add(n);
    return pieces;
  });
}
