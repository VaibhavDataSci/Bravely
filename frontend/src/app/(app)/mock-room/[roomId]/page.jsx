"use client";
import { useRouter, useParams } from 'next/navigation';
import React, { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { VideoCall } from '@/components/video/VideoCall';
import { useAuth } from '@/contexts/AuthContext';
import { useReport } from '@/components/rooms/ReportDialog';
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
  const matched = roomId.startsWith('m-');
  const [info, setInfo] = useState(null); // { partner: { name }, role } from the server, matched calls only
  const [swapped, setSwapped] = useState(false);

  const asks = info ? (info.role === 'asks') !== swapped : true;
  const name = info?.partner.name;
  const back = () => router.push('/peer-practice');

  // Only for strangers. A private room is for people who know each other, and the server does not know who is in it.
  const report = useReport({ roomId, people: matched ? [{ label: name || 'your partner' }] : [], onBack: back, backText: 'Back to peer practice' });

  if (report.ended) return report.ended;

  const subtitle = matched ? 'Matched partner · swap roles halfway' : `Room ${roomId} · swap roles halfway`;

  return (
    <div className="bv-live-room">
      <VideoCall
        roomId={roomId}
        userId={userId}
        displayName={user?.name}
        mode="mock"
        onEndCall={back}
        onRoomInfo={setInfo}
        localLabel={info ? `You ${asks ? 'ask' : 'answer'}` : 'You'}
        partnerName={name}
        partnerLabel={name && `${name} ${asks ? 'answers' : 'asks'}`}
        extraControls={report.button}
        hold={report.open}
      />
      {report.dialog}
      <RoomPanel title={asks ? 'Interviewer kit' : 'Your turn to answer'} subtitle={subtitle}>
        {info && (
          <section className="bv-room-section" aria-live="polite">
            <div className="bv-room-box bv-room-row">
              <p className="bv-room-q">{asks ? `You ask, ${name} answers` : `${name} asks, you answer`}</p>
              <button type="button" className="bv-btn bv-btn--secondary bv-btn--sm" onClick={() => setSwapped((s) => !s)}>
                <ArrowLeftRight size={14} aria-hidden="true" /> Swap
              </button>
            </div>
          </section>
        )}
        {asks && <QuestionDeck questions={QUESTIONS} />}
        <Stopwatch label="Answer timer" limit={120} />
        {asks && <Checklist label="Listen for" items={LISTEN_FOR} />}
        <Notes key="notes" placeholder="One strength and one thing to work on…" />
      </RoomPanel>
      <style>{`
        .bv-live-room { height: 100svh; display: grid; grid-template-columns: minmax(0, 1fr) 340px; background: var(--bv-s0); overflow: hidden; }
        @media (max-width: 1023px) { .bv-live-room { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; } }
      `}</style>
    </div>
  );
}
