import React from 'react';
import Link from 'next/link';
import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Contact', description: 'How to reach the people who make Bravely.' };

const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

const SECTIONS = [
  { id: 'write', title: 'Write to us', body: email
    ? <p>Send an email to <a href={`mailto:${email}`}>{email}</a>. For a question about your data, write from the address you signed up with.</p>
    : <p>Our email address is not ready yet. It will be on this page.</p> },
  { id: 'data', title: 'Your data', body: <p>In <Link href="/settings">Settings</Link> you can download your answers, scores and resume, or delete your account and everything in it. It happens at once.</p> },
  { id: 'person', title: 'Somebody in a call', body: <p>In a call with someone you do not know, press “Report or block”. We keep the report with your reason and your note, so a person can check it.</p> },
];

export default function ContactPage() {
  return <LegalPage title="Contact" lead="For questions, faults and anything about your data." sections={SECTIONS} />;
}
