"use client";
import React from 'react';
import { SpeakingDrill } from '@/components/practice/SpeakingDrill';

const TIPS = [
  'Talk as if you were telling a friend.',
  'Pick one moment and describe it.',
  'Say how it felt, and why.',
  'End with what you will do tomorrow.',
];

export default function DaySummaryPage() {
  return <SpeakingDrill room="evening" title="Day summary" prompt="Tell me about your day: one thing that went well, one that was hard, and one you learned." topic="Day summary" tips={TIPS} />;
}
