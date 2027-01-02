"use client";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setToken, setUnauthorizedHandler } from '@/lib/api';
import { forgetAnswers } from '@/lib/unfinished';

const AuthContext = createContext(null);
const TOKEN_KEY = 'bravely_token';
const EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';

// status: 'loading' (checking a stored token) | 'authenticated' | 'unauthenticated' | 'unavailable' (API unreachable)
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');
  const [notice, setNotice] = useState('');

  const clearSession = useCallback((message = '') => {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ }
    forgetAnswers();
    setToken(null);
    setUser(null);
    setNotice(message);
    setStatus('unauthenticated');
  }, []);

  const restore = useCallback(async () => {
    let stored = null;
    try { stored = localStorage.getItem(TOKEN_KEY); } catch { /* storage unavailable */ }
    if (!stored) {
      setStatus('unauthenticated');
      return;
    }
    setToken(stored);
    setStatus('loading');
    try {
      const { user: me } = await api('/api/auth/me');
      setUser(me);
      setStatus('authenticated');
    } catch (err) {
      // 401 is already handled by the unauthorized handler; keep the token on network errors so retry works.
      if (err.code === 'network' || err.status >= 500) setStatus('unavailable');
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((code) => clearSession(code === 'token_expired' ? EXPIRED_MESSAGE : ''));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    restore();
  }, [clearSession, restore]);

  const startSession = useCallback(({ token, user: nextUser }) => {
    try { localStorage.setItem(TOKEN_KEY, token); } catch { /* storage unavailable */ }
    setToken(token);
    setUser(nextUser);
    setNotice('');
    setStatus('authenticated');
    return nextUser;
  }, []);

  // login/signup throw ApiError (message + per-field `fields`) for the form to display.
  const login = useCallback(
    async ({ email, password }) => startSession(await api('/api/auth/login', { method: 'POST', body: { email, password } })),
    [startSession]
  );
  const signup = useCallback(
    async ({ name, email, password }) => startSession(await api('/api/auth/signup', { method: 'POST', body: { name, email, password } })),
    [startSession]
  );
  const loginWithGoogle = useCallback(
    async (credential) => startSession(await api('/api/auth/google', { method: 'POST', body: { credential } })),
    [startSession]
  );
  // The link in the email proves who it is, so a new password also signs in.
  const resetPassword = useCallback(
    async (body) => startSession(await api('/api/auth/reset', { method: 'POST', body })),
    [startSession]
  );
  // The token carries the email, so changing it starts a new session with the new one.
  const changeEmail = useCallback(
    async (body) => startSession(await api('/api/settings/email', { method: 'POST', body })),
    [startSession]
  );
  // Both end every other sign-in, so this device continues with the new token that comes back.
  const changePassword = useCallback(
    async (body) => startSession(await api('/api/settings/password', { method: 'POST', body })),
    [startSession]
  );
  const signOutOthers = useCallback(
    async () => startSession(await api('/api/settings/sign-out-others', { method: 'POST' })),
    [startSession]
  );
  const logout = useCallback(() => clearSession(''), [clearSession]);

  // Re-reads the user after something changed it on the server (a saved session updates XP and streak).
  const refreshUser = useCallback(async () => {
    try {
      const { user: me } = await api('/api/auth/me');
      setUser(me);
    } catch { /* keep the current user; the next page load retries */ }
  }, []);

  // Setup answers and whether the film was seen. Throws when the server cannot be reached.
  const savePreferences = useCallback(async (body) => {
    const { user: me } = await api('/api/settings/preferences', { method: 'PATCH', body });
    if (me) setUser(me);
  }, []);

  const value = useMemo(() => ({
    user, status, notice, isAuthenticated: status === 'authenticated',
    login, signup, loginWithGoogle, resetPassword, changeEmail, changePassword, signOutOthers, logout, retry: restore, refreshUser, savePreferences,
  }), [user, status, notice, login, signup, loginWithGoogle, resetPassword, changeEmail, changePassword, signOutOthers, logout, restore, refreshUser, savePreferences]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
