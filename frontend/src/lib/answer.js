// "Your answer" in Play: a sheet that fills with the person's own words, one short try at a time. The server decides what comes next.
import { plural } from './play';

export const LINES = 6;

const MIDDLE = 140;
const withBefore = (text, before) => (before == null ? text : `${text} Last time it was ${before}.`);

/** What to say about each goal: met, and not yet. */
const NOTES = {
  pauses: [() => 'No long pauses. That sounds sure.', (n) => `${plural(n, 'long pause')}. Try it in one go.`],
  pace: [(n) => `${n} words a minute. Easy to follow.`, (n) => `${n} words a minute. ${n > MIDDLE ? 'Slow down a little.' : 'Go a little faster.'}`],
  fillers: [() => 'No filler words. Clean.', (n) => `${plural(n, 'filler word')}. Pause instead.`],
  number: [() => 'A real number. People remember those.', () => 'No number yet. Say it again with one.'],
  because: [() => 'You said why. That makes it stick.', () => 'Say “because”, then the reason.'],
  own: [() => 'You said “I”. They hear what you did.', (n) => `You said “we” ${n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`}. Say what you did.`],
};
// These are yes or no, so an earlier number means nothing.
const COUNTED = ['pauses', 'pace', 'fillers', 'own'];

/** One short sentence about the line just said. Empty when it could not be measured. */
export function noteFor({ goal, met, value, before }) {
  if (value == null || !NOTES[goal]) return '';
  return withBefore(NOTES[goal][met ? 0 : 1](value), COUNTED.includes(goal) ? before : null);
}

/** What the yellow note on the table says. */
export function slipFor(nudges) {
  if (!nudges?.length) return null;
  const names = nudges.map((n) => n.name);
  const who = names.length === 1 ? names[0] : `${names[0]} and ${names.length === 2 ? names[1] : plural(names.length - 1, 'other')}`;
  if (nudges.every((n) => n.today)) return `${who} spoke today.`;
  return `${who} ${names.length === 1 ? 'is' : 'are'} waiting.`;
}

/** A question as a heading: no full stop. */
export const asTitle = (question) => question.replace(/\.$/, '');

/** The setup for the interview after a full sheet. It keeps the job picked last time, and opens with the question on the sheet. */
export function chairConfig(question, saved) {
  return { ...(saved?.role ? saved : { role: 'Any job' }), interviewRound: 'hr', roundName: 'HR', interviewContext: undefined, minutes: undefined, opening: question };
}

const CONFIG_KEY = 'aia_session_config';
export function setUpChair(question) {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(CONFIG_KEY)); } catch { /* nothing picked yet */ }
  try { sessionStorage.setItem(CONFIG_KEY, JSON.stringify(chairConfig(question, saved))); } catch { /* the interview then opens with its own question */ }
}
