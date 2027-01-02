// How an interview with a set length is divided, like a real one: hello, your resume, the main part, one hard case, your questions.

export const TIMES = [30, 60, 90];

const LEVEL_TIME = { fresher: 30, junior: 30, mid: 60, senior: 60 };
/** How long an interview at this level usually is. */
export const usualTime = (level) => LEVEL_TIME[level] ?? 90;

const MINUTES = {
  30: { hello: 2, resume: 8, focus: 12, case: 5, yours: 3 },
  60: { hello: 4, resume: 14, focus: 25, case: 12, yours: 5 },
  90: { hello: 5, resume: 20, focus: 37, case: 20, yours: 8 },
};

// A kind of company is a way of asking, not a subject, so the main part is then named after the round.
const COMPANIES = /^(General|FAANG|Startup|Product-Based|Service-Based|Enterprise|Remote Hiring|Consulting|Government)( PM)?$/;
const ROUND_NAMES = { hr: 'People and teamwork', system_design: 'System design', technical: 'Core skills' };
export const focusName = (round, context) => (!context || COMPANIES.test(context) ? ROUND_NAMES[round] ?? ROUND_NAMES.technical : context.replace(/ Focus$/, ''));

/** The parts in order, each with its length in minutes. Null for a short talk without a set length. */
export function partsOf({ minutes, interviewRound, interviewContext, useResume } = {}) {
  const share = MINUTES[minutes];
  if (!share) return null;
  const names = { hello: 'Hello', resume: useResume ? 'Your resume' : 'Your work', focus: focusName(interviewRound, interviewContext), case: 'Hard case', yours: 'Your questions' };
  return Object.entries(share).map(([id, length]) => ({ id, label: names[id], minutes: length }));
}

/** Which part it is after so many minutes. -1 when the time is over, so nothing new is asked in the last moments. */
export function partAt(parts, spent) {
  const total = parts.reduce((n, p) => n + p.minutes, 0);
  if (spent >= total - 0.5) return -1;
  let end = 0;
  return parts.findIndex((p) => { end += p.minutes; return spent < end; });
}

/** How much of each part is over, from 0 to 1. */
export function doneOf(parts, spent) {
  let from = 0;
  return parts.map((p) => { const done = Math.min(1, Math.max(0, (spent - from) / p.minutes)); from += p.minutes; return done; });
}

export function timeLeft(parts, spent) {
  const left = Math.ceil(parts.reduce((n, p) => n + p.minutes, 0) - spent);
  return left > 1 ? `${left} min left` : 'Last minute';
}

/**
 * The parts that get a score, with the answers given in each: [{ id, label, answers }]. The hello belongs to the resume part.
 * Every answer is in exactly one part, in the order it was given, because the server counts them.
 */
export function sectionsOf(parts, answers) {
  const home = (id) => (id === 'hello' ? 'resume' : id);
  return parts.filter((p) => p.id !== 'hello').map(({ id, label }) => ({ id, label, answers: answers.filter((a) => home(a.part) === id) })).filter((s) => s.answers.length);
}
