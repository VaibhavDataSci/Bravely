"use client";
import React, { useState } from 'react';
import { SpeakingDrill } from '@/components/practice/SpeakingDrill';
import { topicOfTheDay } from '@/lib/topics';

const TIPS = [
  'Start with your main point, in one sentence.',
  'Now give one real example.',
  'Say what happened in the end.',
  'Finish by saying your point again in new words.',
];

export default function TopicPracticePage() {
  const [topic] = useState(() => topicOfTheDay());
  return <SpeakingDrill room="stage" title="Topic of the day" prompt={topic.prompt} topic="Topic of the day" tips={TIPS} />;
}
