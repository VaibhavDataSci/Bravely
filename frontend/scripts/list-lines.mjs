// Prints every line the interviewers can say, for record-voices.py. Run from frontend/.
import { register } from 'node:module';

// The app's files import each other without ".js", which plain Node does not accept.
register(`data:text/javascript,export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith('.'))return n(s+'.js',c);throw e}}`);
const { QUESTIONS, SPARE, OPENINGS, CALL_THEMES, CALL_END, CODING_LINES, TALK, greeting, callGreeting } = await import('../src/lib/script.js');
const { CODING_AI_MESSAGES, PROBLEMS } = await import('../src/app/(app)/solo-session/codingProblems.js');
const { INTERVIEWERS } = await import('../src/lib/interviewers.js');
const { lineKey } = await import('../src/lib/voice.js');

const shared = [
  ...[QUESTIONS, SPARE].flatMap((book) => Object.values(book).flat()).map(([q]) => q), ...OPENINGS, ...Object.values(CALL_THEMES).flatMap((t) => t.prompts), CALL_END, ...Object.values(TALK),
  ...Object.values(CODING_LINES).flat(), ...Object.values(CODING_AI_MESSAGES).flat(), ...PROBLEMS.flatMap((p) => p.hints || []),
];
console.log(JSON.stringify(Object.fromEntries(INTERVIEWERS.map((p) => [p.id, [...new Set([greeting(p.name), callGreeting(p.name), ...shared])].map((text) => [lineKey(text), text])]))));
