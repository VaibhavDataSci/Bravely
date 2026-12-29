import React from 'react';
import Link from 'next/link';
import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Terms', description: 'The rules for using Bravely, in plain words.' };

const SECTIONS = [
  { id: 'what', title: 'What Bravely is', body: (
    <>
      <p>Bravely is a place to practise interviews and speaking. Meera and Arjun, the interviewers, are AI. They are not real people.</p>
      <p>Bravely is free now.</p>
    </>
  ) },
  { id: 'scores', title: 'Scores are estimates', body: (
    <p>Scores and feedback come from software and can be wrong. Accents, noise and short answers make them less exact. Use them to follow your own progress. They are not an exam result, and Bravely does not promise you a job.</p>
  ) },
  { id: 'account', title: 'Your account', body: (
    <p>Use an email address that is yours, and keep your password to yourself. If somebody else gets in, change it in Settings, which signs out every other device.</p>
  ) },
  { id: 'people', title: 'Practising with other people', body: (
    <>
      <p>You must be 18 or older to be matched with people you do not know. In every call:</p>
      <ul>
        <li>be polite, also when you give feedback</li>
        <li>no nudity, threats, hate or selling</li>
        <li>do not record anybody without asking them</li>
        <li>do not ask for private details, and do not share yours</li>
      </ul>
      <p>In a call with people you do not know, you can report or block a person. Somebody reported by several people is not matched with strangers for up to 30 days. A person who checks the reports can end that sooner or make it last.</p>
    </>
  ) },
  { id: 'yours', title: 'What you say is yours', body: (
    <p>Your answers, code and resume belong to you. We use them to give you feedback and to show your progress. The <Link href="/privacy">privacy page</Link> says who else gets them.</p>
  ) },
  { id: 'fair', title: 'Fair use', body: (
    <p>Do not try to break Bravely, get into other accounts, or send it requests by machine. There is a daily limit on AI practice, so there is enough for everybody.</p>
  ) },
  { id: 'working', title: 'When it does not work', body: (
    <p>The AI can be busy, and Bravely can be down. We cannot promise it is always there, so keep your own copy of anything important. You can download your data in Settings.</p>
  ) },
  { id: 'leaving', title: 'Leaving', body: (
    <p>You can delete your account in <Link href="/settings">Settings</Link> at any time.</p>
  ) },
  { id: 'changes', title: 'Changes', body: (
    <p>When these terms change, the date below changes too. Questions go to our <Link href="/contact">contact page</Link>.</p>
  ) },
];

export default function TermsPage() {
  return <LegalPage title="Terms" lead="The rules for using Bravely, in plain words." changed="26 December 2026" sections={SECTIONS} />;
}
