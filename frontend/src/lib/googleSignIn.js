"use client";
import { createElement, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

// Google Identity Services. Nothing is requested from Google unless the server has a client id
// and a screen that needs the button is showing.
const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let configPromise = null;
let scriptPromise = null;
let initialisedFor = null;
// Google keeps one callback per page, so it is routed to whichever button is on screen.
let activeHandler = null;

/** What this server offers at sign-in. Everything counts as off until it says otherwise. */
export function getAuthConfig() {
  configPromise ??= api('/api/auth/config')
    .then((config) => ({ googleClientId: config?.googleClientId || null, passwordReset: Boolean(config?.passwordReset) }))
    .catch(() => { configPromise = null; return { googleClientId: null, passwordReset: false }; });
  return configPromise;
}

export function loadGoogleScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => { script.remove(); scriptPromise = null; reject(new Error('Google script did not load')); };
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/** The address inside a Google credential, only used to prefill the sign-in form. */
export function emailFromCredential(credential) {
  try {
    const part = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0));
    const { email } = JSON.parse(new TextDecoder().decode(bytes));
    return typeof email === 'string' ? email : '';
  } catch {
    return '';
  }
}

/** Empty while asking. */
export function useAuthConfig() {
  const [config, setConfig] = useState({});
  useEffect(() => {
    let cancelled = false;
    getAuthConfig().then((next) => { if (!cancelled) setConfig(next); });
    return () => { cancelled = true; };
  }, []);
  return config;
}

/** undefined while asking, null when Google sign-in is off. */
export const useGoogleClientId = () => useAuthConfig().googleClientId;

const isDark = () => {
  const theme = document.documentElement.dataset.theme;
  if (theme === 'light') return false;
  if (theme === 'system') return !window.matchMedia?.('(prefers-color-scheme: light)').matches;
  return true;
};

/** Google's own button. `onCredential` receives a fresh ID token each time it is used. */
export function GoogleButton({ clientId, onCredential, text = 'continue_with', failedText }) {
  const [box, setBox] = useState(null);
  const handlerRef = useRef(onCredential);
  const [failed, setFailed] = useState(false);

  useEffect(() => { handlerRef.current = onCredential; }, [onCredential]);

  useEffect(() => {
    let cancelled = false;
    let observer = null;
    if (!box) return undefined;
    const handler = (credential) => handlerRef.current(credential);
    activeHandler = handler;
    loadGoogleScript().then((google) => {
      if (cancelled) return;
      if (initialisedFor !== clientId) {
        google.initialize({ client_id: clientId, callback: (response) => activeHandler?.(response.credential) });
        initialisedFor = clientId;
      }
      let drawn = 0;
      const draw = () => {
        // The button takes a pixel width between 200 and 400.
        const width = Math.max(200, Math.min(400, Math.floor(box.clientWidth) || 320));
        if (width === drawn) return;
        drawn = width;
        box.replaceChildren();
        google.renderButton(box, { type: 'standard', theme: isDark() ? 'filled_black' : 'outline', size: 'large', shape: 'rectangular', logo_alignment: 'center', text, width });
      };
      draw();
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(draw);
        observer.observe(box);
      }
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      observer?.disconnect();
      if (activeHandler === handler) activeHandler = null;
    };
  }, [box, clientId, text]);

  if (failed) return createElement('p', { className: 'bv-caption', role: 'status' }, failedText || 'Google could not load. Reload the page to try again.');
  // color-scheme: light stops the browser painting a white box behind Google's frame in dark mode.
  return createElement('div', { ref: setBox, style: { display: 'flex', justifyContent: 'center', minHeight: 40, width: '100%', colorScheme: 'light' } });
}
