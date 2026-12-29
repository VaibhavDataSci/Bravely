"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import io from 'socket.io-client';
import { getToken } from '@/lib/api';

const SERVER = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
const OFFLINE = "Can't reach the server. Check your connection and try again.";

/**
 * Live lobby connection. 'peers' enters the matching lobby (count, find, cancel);
 * 'rooms' watches the list of open public rooms. Every number shown comes from the server.
 */
export function useLobby(kind) {
  const [status, setStatus] = useState('connecting'); // connecting | ready | offline
  const [online, setOnline] = useState(null);
  const [rooms, setRooms] = useState(null);
  const [search, setSearch] = useState('idle'); // idle | searching | found
  const [match, setMatch] = useState(null);
  const [error, setError] = useState('');
  const socketRef = useRef(null);
  const searching = useRef(false);

  useEffect(() => {
    const socket = io(SERVER, { auth: { token: getToken() } });
    socketRef.current = socket;
    const loadRooms = () => socket.emit('rooms:list', (list) => { setRooms((now) => (Array.isArray(list) ? list : now || false)); });
    const stopSearch = (message) => {
      searching.current = false;
      setSearch('idle');
      setError(message);
    };
    const lost = () => {
      setStatus('offline');
      setOnline(null);
      // The server drops a disconnected person from the queue, so say so.
      if (searching.current) stopSearch('Connection lost. Search again.');
    };
    socket.on('connect', () => {
      setStatus('ready');
      if (kind === 'peers') socket.emit('lobby:enter');
      else loadRooms();
    });
    socket.on('disconnect', lost);
    socket.on('connect_error', lost);
    socket.on('lobby:count', (data) => setOnline(data.online));
    socket.on('rooms:changed', loadRooms);
    socket.on('match:found', (data) => { searching.current = false; setMatch(data); setSearch('found'); });
    socket.on('match:error', (data) => stopSearch(data.error));
    return () => { socket.disconnect(); };
  }, [kind]);

  const ask = useCallback((event, payload) => new Promise((resolve) => {
    const args = payload === undefined ? [] : [payload];
    socketRef.current.timeout(8000).emit(event, ...args, (err, res) => resolve(err ? { error: OFFLINE } : res));
  }), []);

  const find = useCallback(async () => {
    setError('');
    searching.current = true;
    setSearch('searching');
    const res = await ask('match:find');
    if (res?.error && searching.current) {
      searching.current = false;
      setSearch('idle');
      setError(res.error);
    }
  }, [ask]);

  const cancel = useCallback(() => {
    searching.current = false;
    socketRef.current.emit('match:cancel');
    setSearch('idle');
  }, []);

  const createRoom = useCallback((topicId) => ask('rooms:create', { topicId }), [ask]);

  return { status, online, rooms, search, match, error, find, cancel, createRoom };
}
