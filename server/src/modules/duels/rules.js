// Both people answer the same question. Four marks are compared, one point each.
export const MARKS = ['pace', 'pauses', 'fillers', 'words'];
export const DUEL_HOURS = 48;

export const QUESTIONS = [
  'Tell me about a time you changed your mind about something important.',
  'What is one skill everyone should learn, and why?',
  'Describe a problem you solved that you are proud of.',
  'If you could change one thing about your city, what would it be?',
  'Tell me about someone you admire and what you learned from them.',
  'Is it better to plan everything or to work things out as you go?',
  'Describe a mistake that taught you something useful.',
  'What makes a good teammate? Give an example.',
  'Convince me to visit your favourite place.',
  'Would you rather lead a small team or be an expert on a big one? Why?',
  'Tell me about a time you had to learn something quickly.',
  'What is a small habit that made your life better?',
];

/** Marks from 0 to 100 out of the parts of a speech score. */
export const marksFrom = (parts) => ({
  pace: Math.round(parts.pace ?? 0),
  pauses: Math.round(parts.pauses ?? 0),
  fillers: Math.round(parts.fillers ?? 0),
  words: Math.round(parts.vocabulary ?? 0),
});

/** Points for each side. Equal marks give nobody a point, so a duel can end level. */
export function points(mine, theirs) {
  let me = 0;
  let them = 0;
  for (const k of MARKS) {
    if (mine[k] > theirs[k]) me += 1;
    else if (theirs[k] > mine[k]) them += 1;
  }
  return { me, them };
}
