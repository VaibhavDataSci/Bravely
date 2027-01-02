// An hour of answers must survive a reload. They wait in this tab until the report is saved, and closing the tab removes them.
const KEY = 'bv-interview-so-far';
// The signed notes about each answer are only good for a day.
const GOOD_FOR = 20 * 60 * 60 * 1000;

export function keepAnswers(state) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...state, at: Date.now() })); } catch { /* the interview goes on, only a reload would lose it */ }
}

/** { config, person, answers, spent } of an interview that was cut off, or null. */
export function keptAnswers() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY));
    return kept?.answers?.length && Date.now() - kept.at < GOOD_FOR ? kept : null;
  } catch { return null; }
}

export function forgetAnswers() {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ }
}
