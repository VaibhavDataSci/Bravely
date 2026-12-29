"use client";
import React, { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AppShell, FullScreenMessage } from '@/components/layout/AppShell';
import { navFor, sectionOf } from '@/components/layout/navConfig';
import { NeonButton } from '@/components/shared';
import { useAuth } from '@/contexts/AuthContext';

// Live interviews and video rooms run fullscreen without application navigation.
const IMMERSIVE_SECTIONS = ['solo-session', 'mock-room', 'group-room'];

export default function AppLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { status, retry } = useAuth();
  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (status === 'authenticated') wasSignedIn.current = true;
    if (status !== 'unauthenticated') return;
    // Someone arriving on an invite link gets back to it after signing in. After signing out there is nowhere to
    // return to: the next person on this browser may be someone else.
    const here = window.location.pathname + window.location.search;
    router.replace(wasSignedIn.current || here === '/dashboard' ? '/auth' : `/auth?next=${encodeURIComponent(here)}`);
  }, [status, router]);

  if (status === 'loading') {
    return <FullScreenMessage busy title="Loading your workspace" />;
  }
  if (status === 'unavailable') {
    return (
      <FullScreenMessage
        title="Can't reach the server"
        body="Check your connection. Your session is saved and will resume once the server responds."
        action={<NeonButton onClick={retry}>Try again</NeonButton>}
      />
    );
  }
  if (status !== 'authenticated') return null;

  if (IMMERSIVE_SECTIONS.includes(sectionOf(pathname))) {
    return <div className="bv-immersive" style={{ '--accent': navFor(pathname).accent }}>{children}</div>;
  }
  return <AppShell>{children}</AppShell>;
}
