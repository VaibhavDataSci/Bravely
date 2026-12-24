"use client";
import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { SpeakingDrill } from '@/components/practice/SpeakingDrill';
import { topicOfTheDay } from '@/lib/topics';

const TIPS = [
  'Open with your main point in one sentence.',
  'Give one concrete example: a situation, what you did, the result.',
  'Close by repeating the point in fresh words.',
  'Pause instead of saying "um". Silence sounds confident.',
];

export default function TopicPracticePage() {
  const [topic] = useState(() => topicOfTheDay());
  return (
    <div className="bv-page">
      <div>
        <Link href="/daily-practice" className="bv-btn bv-btn--ghost bv-btn--sm" style={{ paddingLeft: 0 }}><ArrowLeft size={14} aria-hidden="true" /> Daily practice</Link>
        <h1 className="bv-h1" style={{ marginTop: 8 }}>Topic of the day</h1>
        <p className="bv-sub" style={{ marginTop: 6 }}>One prompt, one minute. Structure your answer, then see how it sounded.</p>
      </div>
      <SpeakingDrill
        eyebrow={`Today · ${topic.kind}`}
        prompt={topic.prompt}
        help="Think for a few seconds first. Aim for 60 to 90 seconds of speech."
        topic="Topic of the day"
        tips={TIPS}
      />
    </div>
  );
}
