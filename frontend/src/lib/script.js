// Everything the interviewers say. Each line here has a recording for both of them:
// after changing one, run scripts/record-voices.py, or the browser's own voice reads it instead.

/** The first words of every session. Bravely always says out loud that this is an AI. */
export const greeting = (name) => `Hi, I'm ${name}, your AI interviewer.`;
export const callGreeting = (name) => `Hi, I'm ${name}, your AI coach.`;
export const CALL_END = 'Thanks, that was a great chat. I am getting your report ready.';

/** What an interviewer says between answers, so nobody has to press anything. */
export const TALK = {
  again: 'Sorry, I did not catch that. Could you say it again?',
  next: 'Thank you. Let us move on.',
  end: 'Thank you, that was my last question. I am preparing your report now.',
  yours: 'We have a few minutes left. What would you like to ask me?',
  more: 'What else would you like to know?',
  over: 'That is all the time we have. Thank you for talking with me. I am preparing your report now.',
};

/** More written questions for a long interview, by its part. They are only used while the AI cannot answer. */
export const SPARE = {
  hello: [['Tell me about yourself.', 'explain']],
  resume: [
    ['Tell me about a piece of work you are proud of. What was your own part in it?', 'story'],
    ['What was the hardest decision in that work, and why did you choose that way?', 'story'],
    ['What went wrong along the way, and what did you do about it?', 'story'],
    ['If you did that work again today, what would you change?', 'explain'],
    ['Tell me about a time you had to learn something quickly.', 'story'],
  ],
  focus: [
    ['How do you check that your work is correct before you share it?', 'explain'],
    ['Tell me about a time you explained something difficult in simple words.', 'story'],
    ['How do you decide what to do first when everything is urgent?', 'explain'],
    ['Which tool do you use most, and what are its limits?', 'explain'],
    ['How do you find the cause when something suddenly stops working?', 'explain'],
  ],
  case: [
    ['A result you shared last week turns out to be wrong, and people already used it. What do you do?', 'design'],
    ['You have half the time you asked for. How do you change your plan?', 'design'],
    ['Two people you work with want opposite things. How do you move on?', 'design'],
  ],
};

/** Interview questions by role: the question, then the kind of answer it needs. */
export const QUESTIONS = {
  se: [
    ['Tell me about a challenging bug you fixed and how you approached it.', 'story'],
    ['How do you handle performance bottlenecks in a web application?', 'explain'],
    ['Explain the difference between REST and GraphQL.', 'explain'],
  ],
  pm: [
    ['How do you prioritize features when there are conflicting requests?', 'explain'],
    ['Design an elevator system for a blind person.', 'design'],
    ['Tell me about a product you love and how you would improve it.', 'explain'],
  ],
  da: [
    ['Explain p-value to a non-technical stakeholder.', 'explain'],
    ['Describe how you would find the top users by engagement and what you would check first.', 'explain'],
    ['How do you handle missing or corrupt data in a dataset?', 'explain'],
  ],
  hr: [
    ['Tell me about a time you failed and what you learned.', 'story'],
    ['Where do you see your career in 5 years?', 'explain'],
    ['How do you handle conflicts with a team member?', 'explain'],
  ],
  sd: [
    ['How would you design a system like Twitter from scratch?', 'design'],
    ['Explain how a load balancer works and when you need one.', 'explain'],
    ['Can you explain the CAP theorem and the trade-offs involved?', 'explain'],
  ],
};

/** The questions of "your answer" in Play. The interview after a full sheet opens with one of them. Keep in sync with SHEETS in the server's answer.js. */
export const OPENINGS = [
  'Tell me about yourself.',
  'Why do you want this job?',
  'What is your greatest strength?',
  'Tell me about a time you failed.',
  'Where do you see yourself in five years?',
];

// Scripted for now: the coach asks a fixed set of friendly prompts per theme.
export const CALL_THEMES = {
  everyday: { label: 'Everyday chat', prompts: [
    'How has your day been so far?',
    'What is something you are looking forward to this week?',
    'Tell me about a place you love to spend time. What makes it special?',
    'If you had a free afternoon tomorrow, how would you spend it?',
  ] },
  work: { label: 'Work and study', prompts: [
    'What are you working on or studying at the moment?',
    'What part of it do you enjoy most, and why?',
    'Tell me about something that was harder than you expected recently.',
    'What would you like to get better at in the next few months?',
  ] },
  opinions: { label: 'Opinions', prompts: [
    'Is it better to read the book or watch the film first? Why?',
    'Should phones be allowed in classrooms? Give me your view.',
    'What is one change that would make your city a better place to live?',
    'Is it more important to be good at many things or great at one?',
  ] },
};

export const CODING_LINES = {
  broken: 'Your code stopped with an error. The message is under the editor.',
  cannotRun: 'I cannot run this language yet. Check it by hand with the examples, and tell me what you find.',
  next: 'Thank you. Here is the next problem.',
  complete: 'That was the last problem. Your results are on the screen.',
  hashMap: 'What would you store in it, and when would you look it up?',
  complexity: 'How did you work that out? Count what happens for each item.',
  trace: 'Good idea. Pick an awkward example and go through it step by step.',
};
