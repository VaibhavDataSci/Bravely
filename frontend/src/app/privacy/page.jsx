import React from 'react';
import Link from 'next/link';
import { LegalPage } from '@/components/legal/LegalPage';
import styles from '@/components/legal/legal.module.css';

export const metadata = { title: 'Privacy', description: 'What Bravely keeps, who else sees it, and how to delete it.' };

// Every line here describes something the code does. When the code changes, change the line and the date.
const GLANCE = [
  ['Your voice', 'Our server and Groq, the AI company that turns it into text', 'Bravely does not keep the recording'],
  ['Your camera', 'Nobody. Our server gets the results, never a picture', 'The results, until you delete the report'],
  ['Your words', 'Our server and Groq, for the feedback and the next question', 'Until you delete them'],
  ['Your resume', 'Our server. Groq gets a short part for interviews, unless you switch that off', 'Until you remove it'],
  ['Your account', 'Our server. Friends and your league see your first name', 'Until you delete it'],
];

const Glance = (
  <table className={styles.glance}>
    <caption className="sr-only">The short answer</caption>
    <thead><tr><th scope="col">What</th><th scope="col">Who gets it</th><th scope="col">How long we keep it</th></tr></thead>
    <tbody>{GLANCE.map(([what, who, long]) => <tr key={what}><th scope="row">{what}</th><td>{who}</td><td>{long}</td></tr>)}</tbody>
  </table>
);

const SECTIONS = [
  { id: 'voice', title: 'Your voice', body: (
    <>
      <p>The microphone is on while you record an answer, test it in setup, or are in a call. In an interview or a call with AI it stays on the whole time, so you can just talk. Only your turns are recorded and sent, not the interviewer’s. The test in setup never leaves your device. In a call with AI, your camera picture stays on your device too.</p>
      <p>An answer goes to our server, which passes it to Groq to be written down. Our server holds it only while that happens and never saves it.</p>
      <p>The interviewer’s lines are recordings, or are spoken by our own server. If neither works, the voice in your browser reads the line. A few browsers use an online voice for this, so the line may go to the company that makes your browser.</p>
    </>
  ) },
  { id: 'camera', title: 'Your camera', body: (
    <>
      <p>Camera feedback in an interview is off until you turn it on. Your own device reads the picture while you answer. No picture or video is saved or sent, to us or to anybody else.</p>
      <p>These results are saved with your report: when you looked away from the screen, how long you leaned to one side, and how often you smiled. They do not change your score, and we do not guess how you feel. They are deleted together with the report.</p>
    </>
  ) },
  { id: 'words', title: 'Your words', body: (
    <>
      <p>When a practice is saved, we keep the question, your words as text, how long you spoke, your scores and the feedback. In Play we keep one line from each try, and its numbers.</p>
      <p>In a coding round we keep your code and its test results. What you type to the interviewer there is not saved. Java and C++ are sent to a separate program that runs them.</p>
      <p>To write feedback and the next question, Groq gets the question, your words, and the role, level, round and focus you picked. It also gets the goal and career stage from setup. In a coding round it also gets your code. We do not add your name or email.</p>
    </>
  ) },
  { id: 'groq', title: 'What Groq does with it', body: (
    <p>Groq says it does not keep what we send by default. It may keep some of it for up to 30 days to fix a fault or look into misuse. You can read this on <a href="https://console.groq.com/docs/your-data" rel="noreferrer">Groq’s own page</a>.</p>
  ) },
  { id: 'resume', title: 'Your resume', body: (
    <>
      <p>When you save a resume in your profile, we keep its text, its file name and the skills we found. We do not keep the file.</p>
      <p>Groq gets a short part of a saved resume for interview questions. This is on until you switch off “The interviewer can read” on the interview page. We take out the name, email addresses, phone numbers and links we can find first, but we can miss one.</p>
      <p>A resume you add only on the interview page is read for suggestions and then forgotten by our server.</p>
    </>
  ) },
  { id: 'account', title: 'Your account', body: (
    <>
      <p>We keep your name, email, setup answers, settings, streak, points, friends, duels and the people you blocked. Your password is kept in a scrambled form that we cannot read back.</p>
      <p>If you sign in with Google, we keep the name, email and account number Google gives us. We never get your Google password.</p>
      <p>Emails about your password go out through a mail service, which sees your address.</p>
    </>
  ) },
  { id: 'people', title: 'What other people see', body: (
    <>
      <p>People in your weekly league, up to nine others, see your first name, your buddy and your points. Friends also see your streak and if you practised today. In a duel, both see the marks. Somebody you are matched with for a call sees your first name. None of them sees your email or your words.</p>
      <p>Video calls go straight between browsers and Bravely does not record them. That means the other person’s device can see your internet address. To connect the call, your browser also asks a Google server for that address.</p>
      <p>If you report somebody, we keep the reason, your note, the room and both accounts. The person at Bravely who checks it can see the name and email of whoever was reported.</p>
    </>
  ) },
  { id: 'browser', title: 'In your browser', body: (
    <p>Bravely sets no cookies and has no ads or trackers. Your browser stores your sign-in, your theme, the interviewer you picked, that your camera was on, setup answers until they are sent, and that you said you are 18. Until you close the tab it also keeps your last interview setup, with the file name and skills of a resume you used, the answers of a long interview until its report is saved, and the code of a round you have not finished or chose to try again. If “Continue with Google” is shown, that button comes from Google, and Google’s own rules apply to it.</p>
  ) },
  { id: 'logs', title: 'Server logs', body: (
    <p>Our server writes down each request: the time, what was asked for and your internet address. When the AI service reports a fault, its message is written down too. We use this to find faults and stop misuse.</p>
  ) },
  { id: 'delete', title: 'See it, take it, delete it', body: (
    <>
      <ul>
        <li>Delete one session or coding round from its report.</li>
        <li>Remove your resume in <Link href="/profile">Profile</Link>.</li>
        <li>Download your account, answers, code, scores, points and resume in <Link href="/settings">Settings</Link>.</li>
        <li>Delete your account in <Link href="/settings">Settings</Link>. Everything tied to it is deleted from our database at once.</li>
      </ul>
      <p>The download leaves out friends, duels, blocked people and reports, because they are about other people too.</p>
      <p>One thing stays: a report you made about somebody else, without your name on it.</p>
    </>
  ) },
  { id: 'age', title: 'Age', body: <p>You must be 18 or older to be matched with people you do not know.</p> },
  { id: 'ask', title: 'Ask us', body: <p>Questions about your data go to our <Link href="/contact">contact page</Link>.</p> },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy" lead="What Bravely keeps, who else sees it, and how to delete it." changed="29 December 2026" glance={Glance} sections={SECTIONS} />;
}
