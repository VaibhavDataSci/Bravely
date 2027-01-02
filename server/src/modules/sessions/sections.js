// The parts of a long interview. Each one was judged as soon as it was over, because an hour of talking is too much
// for one request, and the report should not make anybody wait.
import { analyzeSpeech } from '../../ai/metrics.js';
import { readReceipt, textHash } from '../../ai/receipts.js';
import { scoreSpeech } from '../../ai/scoring.js';
import { readTakes } from '../../ai/takes.js';

/** In the last part the candidate asks the questions. There is no fair score for that, so it only says how many there were. */
const UNSCORED = 'yours';

/** `parts` come from the browser, but every score is worked out here from the signed takes and judgements. */
export function readSections(userId, takes, parts) {
  let from = 0;
  return parts.map(({ id, label, takes: count, question, judgement }) => {
    const spoken = readTakes(userId, takes.slice(from, from += count));
    const section = { id, label, answers: count };
    if (id === UNSCORED) return { ...section, score: null, feedback: null };
    const metrics = analyzeSpeech(spoken.transcript, { spoken });
    const judged = readReceipt('judgement', userId, judgement);
    const feedback = judged && judged.text === textHash(spoken.transcript) && judged.question === (question || null) ? judged.feedback : null;
    const { score } = scoreSpeech(metrics, { structure: feedback?.structure, relevance: question ? feedback?.relevance : null, evidenceVerified: feedback?.evidenceVerified });
    // A score without a judgement would only be about the way of speaking, and the parts are compared by what was said.
    return { ...section, words: metrics.wordCount, score: feedback ? score : null, feedback };
  });
}

const mostCommon = (list) => [...list].sort((a, b) => list.filter((x) => x === b).length - list.filter((x) => x === a).length)[0];

/** One judgement for the whole interview. Longer parts count for more. Null when no part was judged. */
export function wholeFeedback(sections) {
  const judged = sections.filter((s) => s.feedback);
  if (!judged.length) return null;
  const words = judged.reduce((n, s) => n + s.words, 0) || 1;
  const mean = (key) => Math.round(judged.reduce((n, s) => n + s.feedback[key] * s.words, 0) / words);
  const weakest = judged.reduce((low, s) => ((s.score ?? 100) < (low.score ?? 100) ? s : low));
  const star = Object.fromEntries(['situation', 'task', 'action', 'result'].map((k) => [k, judged.some((s) => s.feedback.star?.[k])]));
  return {
    structure: mean('structure'),
    relevance: mean('relevance'),
    evidenceVerified: judged.every((s) => s.feedback.evidenceVerified),
    improvement: weakest.feedback.improvement,
    strengths: judged.flatMap((s) => (s.feedback.strengths || []).slice(0, 1)).slice(0, 3),
    notes: [],
    star,
    tone: mostCommon(judged.map((s) => s.feedback.tone)),
  };
}
