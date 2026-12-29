"use client";
import { useEffect } from 'react';
import { keyScroll } from '@/lib/keyScroll';

/** Lets the scroll keys work on every page before anything was clicked. */
export function KeyScroll() {
  useEffect(() => {
    window.addEventListener('keydown', keyScroll);
    return () => window.removeEventListener('keydown', keyScroll);
  }, []);
  return null;
}
