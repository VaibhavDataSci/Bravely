import { api } from './api';
import { QUESTIONS } from './script';

const PATIENCE = 9000;

const FAMILY = { da: 'da', ds: 'da', mle: 'da', aie: 'da', de: 'da', pm: 'pm', projm: 'pm', em: 'pm', ba: 'pm', cons: 'pm', uiux: 'pm', prod_des: 'pm' };

/** The written questions for a setup. The round decides first, then the kind of role. */
export function writtenQuestions({ interviewRound, roleId, opening } = {}) {
  // After a full sheet in Play the interview opens with the question on it. The other two must not ask the same again.
  if (opening) return [[opening, 'explain'], QUESTIONS.hr[/years/.test(opening) ? 0 : 1], QUESTIONS.hr[2]];
  if (interviewRound === 'hr') return QUESTIONS.hr;
  if (interviewRound === 'system_design') return QUESTIONS.sd;
  return QUESTIONS[FAMILY[roleId]] || QUESTIONS.se;
}

/** Asks the AI what to say next. Resolves to { reaction, question, answerKind }, or null when it cannot answer in time. */
export async function askNext(body) {
  try {
    return await api('/api/ai/next', { method: 'POST', body, signal: AbortSignal.timeout(PATIENCE) });
  } catch {
    return null;
  }
}
