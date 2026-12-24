"use client";
import { useRouter, useParams } from 'next/navigation';
import React from 'react';
import { VideoCall } from '@/components/video/VideoCall';
import { useAuth } from '@/contexts/AuthContext';
import { Checklist, Notes, QuestionDeck, RoomPanel, Stopwatch } from '@/components/rooms/RoomPanel';

const QUESTIONS = [
  'Tell me about yourself in under two minutes.',
  'Describe a project you are proud of. What was your part?',
  'Tell me about a time you disagreed with a teammate. What happened?',
  'What is a mistake you made, and what did you change afterwards?',
  'Why are you interested in this role?',
  'Tell me about a time you had to learn something quickly.',
  'Where would you like to be in three years?',
  'What questions do you have for me?',
];

const LISTEN_FOR = [
  'Clear situation and their own role',
  'Specific actions, not just "we"',
  'A result, ideally with a number',
  'Steady pace, few fillers',
  'Answered the question asked',
];

export default function PeerRoomPage() {
  const router = useRouter();
  const { roomId } = useParams();
  const { user } = useAuth();
  const userId = user?.email || `user-${roomId}`;

  return (
    <div className="bv-live-room">
      <VideoCall roomId={roomId} userId={userId} displayName={user?.name} mode="mock" onEndCall={() => router.push('/peer-practice')} />
      <RoomPanel title="Interviewer kit" subtitle={`Room ${roomId} · swap roles halfway`}>
        <QuestionDeck questions={QUESTIONS} />
        <Stopwatch label="Answer timer" limit={120} />
        <Checklist label="Listen for" items={LISTEN_FOR} />
        <Notes placeholder="One strength and one thing to work on…" />
      </RoomPanel>
      <style>{`
        .bv-live-room { height: 100dvh; display: grid; grid-template-columns: minmax(0, 1fr) 340px; background: var(--bv-s0); overflow: hidden; }
        @media (max-width: 1023px) { .bv-live-room { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; } }
      `}</style>
    </div>
  );
}
