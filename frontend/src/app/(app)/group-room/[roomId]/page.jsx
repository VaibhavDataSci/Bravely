"use client";
import { useRouter, useParams } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { VideoCall } from '@/components/video/VideoCall';
import { useAuth } from '@/contexts/AuthContext';
import { Checklist, Notes, RoomPanel, Stopwatch } from '@/components/rooms/RoomPanel';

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
  // The lobby passes the topic in the invite link as ?topic=…; read after mount to match the server render.
  const [topic, setTopic] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTopic(new URLSearchParams(window.location.search).get('topic') || ''), 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="bv-live-room">
      <VideoCall roomId={roomId} userId={userId} displayName={user?.name} mode="group" onEndCall={() => router.push('/group-lobby')} />
      <RoomPanel title="Discussion guide" subtitle={`Room ${roomId}`}>
        <section className="bv-room-section">
          <span className="bv-room-label">Topic</span>
          <div className="bv-room-box"><p className="bv-room-q">{topic || 'Agree a topic together, or pick one in the lobby and share the link again.'}</p></div>
        </section>
        <Stopwatch label="Speaking timer" limit={60} />
        <Checklist label="Format" items={FORMAT} />
        <Notes placeholder="Points you want to raise…" />
      </RoomPanel>
      <style>{`
        .bv-live-room { height: 100dvh; display: grid; grid-template-columns: minmax(0, 1fr) 340px; background: var(--bv-s0); overflow: hidden; }
        @media (max-width: 1023px) { .bv-live-room { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; } }
      `}</style>
    </div>
  );
}
