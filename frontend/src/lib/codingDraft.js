// Browser Back leaves a coding round without asking, so the code written so far stays in this tab and is put back when the same round opens again.
const KEY = 'bv-coding-draft';

/** Keeps what was typed. `round` says whose round it is and which problems it has. */
export function keepDraft(round, lang, drafts) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ round, lang, drafts })); } catch { /* the round still works without it */ }
}

/** `{ lang, drafts }` when this tab left the same round unfinished, or null. */
export function takeDraft(round) {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY));
    return kept?.round === round && kept.drafts && typeof kept.drafts === 'object' ? { lang: kept.lang, drafts: kept.drafts } : null;
  } catch {
    return null;
  }
}

export function forgetDraft() {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ }
}
