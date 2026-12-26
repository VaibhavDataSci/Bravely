// Curated speaking prompts. "Topic of the day" rotates through them by date, so everyone
// gets the same topic on the same date and it changes at their own midnight.
export const DAILY_TOPICS = [
  { prompt: 'Describe a time you had to change your plan quickly. What happened, and what did you do?', kind: 'Story' },
  { prompt: 'Should remote work be the default for office jobs? Give your view and one strong reason.', kind: 'Opinion' },
  { prompt: 'Explain something you know well to someone who has never heard of it.', kind: 'Explain' },
  { prompt: 'Tell me about a disagreement you handled well. What made it work?', kind: 'Story' },
  { prompt: 'What is one habit that made you better at your work or studies? Convince me to try it.', kind: 'Persuade' },
  { prompt: 'Describe a product you use every day and one change that would make it better.', kind: 'Explain' },
  { prompt: 'Is it better to be a specialist or a generalist early in a career? Pick a side.', kind: 'Opinion' },
  { prompt: 'Tell me about a mistake you made and what you do differently now.', kind: 'Story' },
  { prompt: 'Pitch an idea for improving your neighbourhood in under a minute.', kind: 'Persuade' },
  { prompt: 'Describe the best teacher or manager you have had. What did they do differently?', kind: 'Story' },
  { prompt: 'Should students learn to code at school? Give your view with an example.', kind: 'Opinion' },
  { prompt: 'Walk me through how you plan a busy week.', kind: 'Explain' },
  { prompt: 'Tell me about a goal you reached that took longer than you expected.', kind: 'Story' },
  { prompt: 'Convince a friend to start a new hobby you enjoy.', kind: 'Persuade' },
];

const DAY_MS = 86400000;

export function topicOfTheDay(now = new Date()) {
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS);
  return DAILY_TOPICS[day % DAILY_TOPICS.length];
}
