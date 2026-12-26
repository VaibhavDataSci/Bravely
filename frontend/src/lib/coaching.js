// Coaching copy shared by the dashboard and the report.
export const PART_TIPS = {
  pace: 'Aim for 120 to 160 words a minute. Pause briefly after each key point.',
  fillers: 'Swap "um" and "like" for a short silent pause.',
  vocabulary: 'Replace general words with specific, concrete ones.',
  pauses: 'Long gaps break the flow. Plan your first sentence before you start.',
  structure: 'Open with the point, give one example, close with the result.',
  relevance: 'Answer the question that was asked first, then add detail.',
};

export const PART_PRAISE = {
  pace: 'Your pace was comfortable to follow.',
  fillers: 'You kept filler words low.',
  vocabulary: 'You used varied, specific words.',
  pauses: 'You kept a steady flow without long gaps.',
  structure: 'Your answer had a clear shape.',
  relevance: 'You stayed on the question.',
};

// Keep in sync with HARD_FILLERS, FILLER_PHRASES and SOFT_FILLERS in server/src/ai/metrics.js.
export const HARD_FILLERS = ['um', 'umm', 'uh', 'uhh', 'er', 'erm', 'ah', 'hmm', 'mm'];
export const FILLER_PHRASES = ['you know', 'i mean', 'sort of', 'kind of', 'you see'];
export const SOFT_FILLERS = ['basically', 'literally', 'actually', 'honestly', 'like'];

const norm = (w) => w.toLowerCase().replace(/[^a-z']/g, '');

/** Splits a transcript into segments tagged 'filler', 'soft' or null, keeping the original text. */
export function markFillers(text) {
  const words = text.split(/(\s+)/);
  const out = [];
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (/^\s+$/.test(w) || !w) { out.push({ text: w, kind: null }); continue; }
    const next = words[i + 2];
    const pair = next ? `${norm(w)} ${norm(next)}` : '';
    if (pair && FILLER_PHRASES.includes(pair)) {
      out.push({ text: `${w}${words[i + 1]}${next}`, kind: 'filler' });
      i += 2;
    } else if (HARD_FILLERS.includes(norm(w))) out.push({ text: w, kind: 'filler' });
    else if (SOFT_FILLERS.includes(norm(w))) out.push({ text: w, kind: 'soft' });
    else out.push({ text: w, kind: null });
  }
  return out;
}

/** What to say next to a pace that is worth changing. A steady pace needs no remark. */
export const PACE_WORDS = { slow: 'too slow', 'slightly slow': 'a little slow', 'slightly fast': 'a little fast', fast: 'too fast' };

/** The weakest part, said as the next thing to work on. */
export const PART_NEXT = {
  pace: 'Your pace is the next thing to fix.',
  fillers: 'Filler words are the next thing to fix.',
  vocabulary: 'Word choice is the next thing to fix.',
  pauses: 'Long pauses are the next thing to fix.',
  structure: 'Order is the next thing to fix.',
  relevance: 'Staying on the question is the next thing to fix.',
};
