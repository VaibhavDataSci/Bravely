"use client";
import { useRouter, useParams } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { VideoCall } from '@/components/video/VideoCall';
import { useAuth } from '@/contexts/AuthContext';
import { useReport } from '@/components/rooms/ReportDialog';
import { Checklist, Notes, RoomPanel, Stopwatch, StrangerDialog, isAdultOk } from '@/components/rooms/RoomPanel';

const FORMAT = [
  'Opening: everyone shares a view (1 min each)',
  'Discussion: respond and build on points',
  'Summary: one person sums up the group',
];

export default function GroupRoomPage() {
  const router = useRouter();
  const { roomId } = useParams();
  const { user } = useAuth();
  const userId = user?.email || `user-${roomId}`;
  const open = roomId.startsWith('g-'); // a public room: strangers, so the notice comes before the camera
  const [accepted, setAccepted] = useState(() => !open || isAdultOk(user?.id));
  // The lobby passes the topic in the invite link as ?topic=…; read after mount to match the server render.
  const [topic, setTopic] = useState('');
  useEffect(() => {
    const t = setTimeout(() => {
      // A public room's topic comes from the server, never from the address bar.
      if (!roomId.startsWith('g-')) setTopic(new URLSearchParams(window.location.search).get('topic') || '');
    }, 0);
    return () => clearTimeout(t);
  }, [roomId]);

  const [people, setPeople] = useState([]);
  const back = () => router.push('/group-lobby');
  const report = useReport({ roomId, people: open ? people : [], onBack: back, backText: 'Back to group discussion' });

  if (report.ended) return report.ended;
  if (!accepted) {
    return <StrangerDialog userId={user?.id} onAccept={() => setAccepted(true)} onClose={back} />;
  }

  return (
    <div className="bv-live-room">
      <VideoCall roomId={roomId} userId={userId} displayName={user?.name} mode="group" onEndCall={back} onRoomInfo={(info) => setTopic(info.topic)} onPeople={setPeople} extraControls={report.button} hold={report.open} />
      {report.dialog}
      <RoomPanel title="Discussion guide" subtitle={open ? 'Public room' : `Room ${roomId}`}>
        <section className="bv-room-section">
          <span className="bv-room-label">Topic</span>
          <div className="bv-room-box"><p className="bv-room-q">{topic || (open ? 'The topic appears once you are in the room.' : 'Agree a topic together, or pick one in the lobby and share the link again.')}</p></div>
        </section>
        <Stopwatch label="Speaking timer" limit={60} />
        <Checklist label="Format" items={FORMAT} />
        <Notes placeholder="Points you want to raise…" />
      </RoomPanel>
      <style>{`
        .bv-live-room { height: 100svh; display: grid; grid-template-columns: minmax(0, 1fr) 340px; background: var(--bv-s0); overflow: hidden; }
        @media (max-width: 1023px) { .bv-live-room { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; } }
      `}</style>
    </div>
  );
}
