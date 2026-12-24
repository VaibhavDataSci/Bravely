"use client";
import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { SpeakingDrill } from '@/components/practice/SpeakingDrill';

const TIPS = [
  'Talk as if you were telling a friend, not reading a list.',
  'Name one specific moment rather than summarising the whole day.',
  'Say how it felt and why. That builds expressive vocabulary.',
  'End with what you will do tomorrow.',
];

export default function DaySummaryPage() {
  return (
    <div className="bv-page">
      <div>
        <Link href="/daily-practice" className="bv-btn bv-btn--ghost bv-btn--sm" style={{ paddingLeft: 0 }}><ArrowLeft size={14} aria-hidden="true" /> Daily practice</Link>
        <h1 className="bv-h1" style={{ marginTop: 8 }}>Day summary</h1>
        <p className="bv-sub" style={{ marginTop: 6 }}>A spoken journal. Reflecting out loud every day builds fluency faster than reading.</p>
      </div>
      <SpeakingDrill
        eyebrow="Spoken journal"
        prompt="Tell me about your day: one thing that went well, one thing that was hard, and one thing you learned."
        help="There are no wrong answers. Speak naturally for about a minute."
        topic="Day summary"
        tips={TIPS}
      />
    </div>
  );
}
