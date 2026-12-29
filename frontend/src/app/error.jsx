"use client";
import { useEffect } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { Scene } from '@/components/Scene';

// Catches render errors in any route below the root layout, so one broken page never blanks the whole app.
export default function RouteError({ error, reset }) {
  useEffect(() => {
    // TODO(monitoring): send to an error tracker (for example Sentry) with error.digest.
    console.error(error);
  }, [error]);

  return (
    <main role="alert">
      <Scene room="own1" full>
        <h1 className="bv-scene-title">Something went wrong</h1>
        <p className="bv-scene-sub">
          This page hit an unexpected problem. Your work on other pages is not affected.
          {error?.digest ? ` Reference: ${error.digest}.` : ''}
        </p>
        <div className="bv-scene-actions">
          <button type="button" className="bv-btn bv-btn--primary" onClick={() => reset()}><RotateCcw size={18} aria-hidden="true" /> Try again</button>
          <Link href="/" className="bv-btn bv-btn--secondary">Go home</Link>
        </div>
      </Scene>
    </main>
  );
}
