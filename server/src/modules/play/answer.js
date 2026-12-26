// "Your answer": a sheet on the interview table with one common question on it. Each short try adds one line in the person's own
// words. Six lines are a full answer, which they then say to Meera or Arjun.
import { countFillers, tokenize } from '../../ai/metrics.js';

export const LINES = 6;
const FINISHED = LINES + 1;
export const SPEAK_SECONDS = 20;
export const MIN_LINE_WORDS = 8;

// One thing to work on for each line, always in this order.
const GOALS = ['pauses', 'pace', 'fillers', 'number', 'because', 'own'];

// `question` is what the interviewer opens with, word for word. Keep in sync with OPENINGS in the app's script.js,
// where both interviewers have a recording of it. The six lines read as one answer from top to bottom.
export const SHEETS = [
  { question: 'Tell me about yourself.', asks: [
    'Say who you are and what you do.',
    'Say what you are good at.',
    'Name one thing you made better, and how.',
    'Now say one result, with a number.',
    'Say why you like this work.',
    'Say what you did yourself in your last project.',
  ] },
  { question: 'Why do you want this job?', asks: [
    'Say what you enjoy about this kind of work.',
    'Say what you want to do every day.',
    'Name one thing you could help with first.',
    'Say how long you have worked towards this, with a number.',
    'Say why this job, and not a different one.',
    'Say what you did to get ready for it.',
  ] },
  { question: 'What is your greatest strength?', asks: [
    'Say what people thank you for.',
    'Tell a time when it helped someone.',
    'Say how you got good at it.',
    'Say how often you use it, with a number.',
    'Say why it matters at work.',
    'Say what you did with it last month.',
  ] },
  { question: 'Tell me about a time you failed.', asks: [
    'Say what you were trying to do.',
    'Say what went wrong, plainly.',
    'Say how you told the people around you.',
    'Say what it cost, with a number.',
    'Say why it happened.',
    'Say what you did next.',
  ] },
  { question: 'Where do you see yourself in five years?', asks: [
    'Say what you want to be known for.',
    'Describe a good working day, five years from now.',
    'Say what you still need to learn.',
    'Say what you will finish this year, with a number.',
    'Say why that matters to you.',
    'Say what you have already started.',
  ] },
];

const NUMBER_WORDS = new Set(`zero two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen
  twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion lakh lakhs crore crores half twice double dozen percent`.split(/\s+/));
const WE = new Set(['we', "we're", "we've", "we'd", "we'll"]);

/** What is counted in one try. Each number is worked out in code from the words and the sound, never guessed by a model. */
export function measure(text, metrics) {
  // Speech-to-text writes curly apostrophes too.
  const words = tokenize(text.replace(/’/g, "'"));
  return {
    pauses: metrics.longPauses,
    pace: metrics.wpm,
    fillers: countFillers(words).counted,
    // "One" is left out: "one thing" is not a number anybody remembers.
    number: words.filter((w) => /\d/.test(w) || NUMBER_WORDS.has(w)).length,
    because: words.filter((w) => w === 'because' || w === "'cause").length,
    own: words.filter((w) => WE.has(w)).length,
  };
}

const MIDDLE = 140;
// How far from right a value is, 0 being exactly right. Twenty seconds is a small sample, so pace gets a wide target.
const MISS = {
  pauses: (n) => n, fillers: (n) => n, own: (n) => n,
  number: (n) => (n ? 0 : 1), because: (n) => (n ? 0 : 1),
  pace: (n) => Math.max(0, Math.abs(n - MIDDLE) - 30),
};

/** True or false, or null when it could not be measured. */
export const metGoal = (goal, value) => (value == null ? null : MISS[goal](value) === 0);

/** The earlier number, only when today's is better, so the last screen never shows somebody going backwards. */
export const improvedFrom = (goal, before, now) =>
  (before != null && now != null && MISS[goal](now) < MISS[goal](before) ? before : null);

const contentOf = (sheet) => SHEETS[sheet % SHEETS.length];
export const askFor = (sheet, place) => contentOf(sheet).asks[place - 1];
export const goalFor = (place) => GOALS[place - 1];

/** The next empty line after the newest one. A finished sheet is followed by a new one, and the last question by the first again. */
export const placeAfter = (last) => {
  if (!last) return { sheet: 0, place: 1 };
  return last.place < FINISHED ? { sheet: last.sheet, place: last.place + 1 } : { sheet: last.sheet + 1, place: 1 };
};

const newest = async (client, userId) => (await client.query(
  'SELECT sheet, place, "createdAt" FROM answer_lines WHERE "userId" = $1 ORDER BY sheet DESC, place DESC LIMIT 1', [userId])).rows[0];

// Two pages opening together may both get here. The second changes nothing.
const finish = (client, userId, sheet, said) => client.query(
  'INSERT INTO answer_lines ("userId", sheet, place, met) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [userId, sheet, FINISHED, said]);

/** Where someone is. A full sheet is finished once an interview that opened with its question has been saved. */
async function whereIs(client, userId) {
  const last = await newest(client, userId);
  const now = placeAfter(last);
  if (now.place < FINISHED) return now;
  const { rowCount } = await client.query(
    `SELECT 1 FROM sessions WHERE "userId" = $1 AND mode = 'interview' AND "createdAt" >= $2 AND starts_with(question, $3) LIMIT 1`,
    [userId, last.createdAt, `1. ${contentOf(now.sheet).question}`]);
  if (!rowCount) return now;
  await finish(client, userId, now.sheet, true);
  return placeAfter(now);
}

/** Leaves a full sheet for the next question without the interview. False when the sheet is not full. */
export async function skipInterview(client, userId, sheet) {
  const now = placeAfter(await newest(client, userId));
  if (now.sheet !== sheet || now.place !== FINISHED) return false;
  await finish(client, userId, sheet, false);
  return true;
}

const EARLIER = 5;

/** The sheet as its owner sees it, with the last few answers they finished. */
export async function sheetFor(client, userId) {
  const { sheet, place } = await whereIs(client, userId);
  const { rows } = await client.query(
    'SELECT sheet, line FROM answer_lines WHERE "userId" = $1 AND sheet >= $2 AND line IS NOT NULL ORDER BY sheet DESC, place', [userId, sheet - EARLIER]);
  const linesOf = (n) => rows.filter((r) => r.sheet === n).map((r) => r.line);
  const { question, asks } = contentOf(sheet);
  return {
    sheet, question, seconds: SPEAK_SECONDS,
    asks: asks.map((ask, i) => ({ ask, goal: GOALS[i] })),
    lines: linesOf(sheet),
    full: place === FINISHED,
    earlier: [...new Set(rows.map((r) => r.sheet))].filter((n) => n < sheet).map((n) => ({ sheet: n, question: contentOf(n).question, lines: linesOf(n) })),
  };
}

const XP_LINE = 10;
const XP_MET = 5;

/**
 * Writes one line. Call inside a transaction, with the person's row locked.
 * Any line on the open sheet can be said again. That replaces it, but earns nothing more.
 * @returns null when the line is not on the open sheet, or skips one
 */
export async function writeLine(client, userId, { sheet, place, measures, line }) {
  const next = placeAfter(await newest(client, userId));
  if (sheet !== next.sheet || place > next.place || place > LINES) return null;
  const again = place < next.place;
  const goal = goalFor(place);
  const value = measures[goal];
  const met = metGoal(goal, value) === true;
  // Said again: against the same line. A new line: against the one before it.
  const { rows: [other] } = await client.query(
    'SELECT measures FROM answer_lines WHERE "userId" = $1 AND measures IS NOT NULL AND (sheet, place) <= ($2, $3) ORDER BY sheet DESC, place DESC LIMIT 1', [userId, sheet, place]);
  const before = other?.measures?.[goal] ?? null;
  await client.query(
    `INSERT INTO answer_lines ("userId", sheet, place, met, measures, line) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT ("userId", sheet, place) DO UPDATE SET met = excluded.met, measures = excluded.measures, line = excluded.line`,
    [userId, sheet, place, met, measures, line]);
  return { goal, met, value, before: improvedFrom(goal, before, value), xp: again ? 0 : XP_LINE + (met ? XP_MET : 0) };
}
