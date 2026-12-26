// Peer matching and public group rooms. All state is in memory, so this assumes ONE server
// instance; running several would need a shared store and the Socket.IO Redis adapter.
import { randomUUID } from 'node:crypto';
import { query } from '../config/db.js';
import { isPaused } from '../modules/peers/reports.js';

/** Prefix of real call rooms inside Socket.IO, so a socket's own id room never counts as shared. */
export const CALL = 'call:';
const LOBBY = 'lobby'; // people on the peer practice page
const WATCHERS = 'room-watchers'; // people looking at the open-rooms list

// Public rooms have no free text: strangers see the topic. The group lobby page holds the same ids.
export const TOPICS = [
  { id: 'ai-interviews', topic: 'Should AI tools be allowed in job interviews?' },
  { id: 'four-day-week', topic: 'Is a four-day work week good for companies?' },
  { id: 'remote-hybrid', topic: 'Remote, hybrid or office: which builds better teams?' },
  { id: 'social-under-16', topic: 'Should social media be restricted for under-16s?' },
  { id: 'college-degree', topic: 'Is a college degree still worth it?' },
  { id: 'car-free', topic: 'Should cities ban cars from their centres?' },
  { id: 'performance-reviews', topic: 'Do performance reviews do more harm than good?' },
  { id: 'startup-or-large', topic: 'Is it better to start a career at a startup or a large company?' },
];

export const PUBLIC_MAX = 8;
const MAX_PUBLIC_ROOMS = 100;
const MATCH_TTL_MS = 24 * 60 * 60 * 1000;
const PAUSED = 'You cannot meet new people right now, because of reports about your account. Private rooms still work.';
const LIMITS = { find: 10, create: 5 }; // per person per minute

/** Matched (`m-`) and public (`g-`) ids are issued here; unknown ones are refused, never treated as private links. */
export const isServerRoom = (roomId) => /^[mg]-/.test(roomId);

const firstName = (name) => {
  const word = String(name || '').trim().split(/\s+/)[0];
  return !word || word.includes('@') ? 'Player' : word.slice(0, 24);
};
const pairKey = (a, b) => [a, b].sort().join(':');

/** Everyone this person has blocked, plus everyone who has blocked them. */
async function blockedWith(userId) {
  const { rows } = await query(
    'SELECT blocked AS id FROM blocks WHERE blocker = $1 UNION SELECT blocker FROM blocks WHERE blocked = $1',
    [userId],
  );
  return new Set(rows.map((r) => r.id));
}

export function createLobby({ emptyMs = 60_000 } = {}) {
  let io;
  let chain = Promise.resolve(); // pairing runs one at a time, so nobody is matched twice
  let metDay = '';
  const queue = new Map(); // userId -> { socketId }
  const matches = new Map(); // roomId -> { users: [asks, answers], names, at, closed }
  const met = new Set(); // pairs already matched today (UTC)
  const rooms = new Map(); // roomId -> { hostId, topic, timer, seen: socketId -> userId }
  const hits = new Map(); // "kind:userId" -> recent timestamps

  const usersIn = (name) => {
    const users = new Set();
    for (const id of io?.sockets.adapter.rooms.get(name) || []) {
      const userId = io.sockets.sockets.get(id)?.data.user?.id;
      if (userId) users.add(userId);
    }
    return users;
  };
  const sendCount = () => io.to(LOBBY).emit('lobby:count', { online: usersIn(LOBBY).size });
  const roomsChanged = () => io.to(WATCHERS).emit('rooms:changed');
  const occupants = (roomId) => usersIn(CALL + roomId).add(rooms.get(roomId).hostId);

  function limited(kind, userId) {
    const now = Date.now();
    const key = `${kind}:${userId}`;
    const recent = (hits.get(key) || []).filter((t) => now - t < 60_000);
    if (recent.length >= LIMITS[kind]) return true;
    hits.set(key, [...recent, now]);
    return false;
  }

  function expireWhenEmpty(roomId) {
    const room = rooms.get(roomId);
    if (!room) return;
    clearTimeout(room.timer);
    if (usersIn(CALL + roomId).size) return;
    room.timer = setTimeout(() => { rooms.delete(roomId); roomsChanged(); }, api.emptyMs);
    room.timer.unref?.();
  }

  async function pair(userId, entry) {
    if (queue.get(userId) !== entry) return; // cancelled or disconnected meanwhile
    if (await isPaused(userId)) { api.remove(userId); return; }
    const today = new Date().toISOString().slice(0, 10);
    if (today !== metDay) { met.clear(); metDay = today; }
    for (const [id, match] of matches) if (Date.now() - match.at > MATCH_TTL_MS) matches.delete(id);

    const blocked = await blockedWith(userId);
    const found = [...queue].find(([id]) => id !== userId && !blocked.has(id) && !met.has(pairKey(id, userId)));
    if (!found) return;
    const [partnerId, partnerEntry] = found;

    const { rows } = await query('SELECT id, name FROM users WHERE id = ANY($1::uuid[])', [[partnerId, userId]]);
    const names = new Map(rows.map((r) => [r.id, firstName(r.name)]));
    if (queue.get(userId) !== entry || queue.get(partnerId) !== partnerEntry) return;

    const roomId = `m-${randomUUID()}`;
    // Whoever has waited longer asks first. The queue keeps arrival order.
    const users = [...queue.keys()].filter((id) => id === userId || id === partnerId);
    const entries = users.map((id) => queue.get(id));
    queue.delete(userId);
    queue.delete(partnerId);
    met.add(pairKey(userId, partnerId));
    matches.set(roomId, { users, names: users.map((id) => names.get(id) || 'Player'), at: Date.now(), closed: false });
    const match = matches.get(roomId);
    entries.forEach((e, i) => io.to(e.socketId).emit('match:found', {
      roomId, partner: { name: match.names[1 - i] }, role: i === 0 ? 'asks' : 'answers',
    }));
  }

  const api = {
    emptyMs,
    attach(server) { io = server; },
    reset() {
      rooms.forEach((r) => clearTimeout(r.timer));
      [queue, matches, met, rooms, hits].forEach((c) => c.clear());
    },
    onlineCount: () => usersIn(LOBBY).size,

    /** Lobby, matching and room-list events. `on` is the crash-safe listener from index.js. */
    register(socket, on) {
      const userId = socket.data.user?.id;
      const leaveQueue = () => { if (queue.get(userId)?.socketId === socket.id) queue.delete(userId); };

      on('lobby:enter', () => { socket.join(LOBBY); sendCount(); });
      on('lobby:leave', () => { leaveQueue(); socket.leave(LOBBY); sendCount(); });

      on('match:find', async (_, ack) => {
        const waiting = queue.get(userId);
        if (waiting) return ack(waiting.socketId === socket.id ? { ok: true } : { error: 'You are already searching in another tab.' });
        if (limited('find', userId)) return ack({ error: 'Too many searches. Wait a minute and try again.' });
        const entry = { socketId: socket.id };
        queue.set(userId, entry);
        socket.join(LOBBY);
        sendCount();
        ack({ ok: true });
        const run = chain.then(() => pair(userId, entry));
        chain = run.catch(() => {});
        try {
          await run;
        } catch (err) {
          leaveQueue();
          socket.emit('match:error', { error: 'Matching is not working right now. Please try again.' });
          throw err;
        }
      });
      on('match:cancel', leaveQueue);

      on('rooms:list', async (_, ack) => {
        socket.join(WATCHERS);
        const hidden = await blockedWith(userId);
        ack([...rooms]
          .filter(([id]) => ![...occupants(id)].some((u) => hidden.has(u)))
          .map(([id, room]) => ({ id, topic: room.topic, people: usersIn(CALL + id).size, max: PUBLIC_MAX })));
      });

      on('rooms:create', async (payload, ack) => {
        const topic = TOPICS.find((t) => t.id === payload?.topicId)?.topic;
        if (!topic) return ack({ error: 'Pick a topic from the list.' });
        const own = [...rooms].find(([, r]) => r.hostId === userId);
        if (own) return ack({ error: 'You already have an open room.', roomId: own[0] });
        if (rooms.size >= MAX_PUBLIC_ROOMS) return ack({ error: 'There are too many open rooms right now. Join one, or try again soon.' });
        if (limited('create', userId)) return ack({ error: 'Too many new rooms. Wait a minute and try again.' });
        if (await isPaused(userId)) return ack({ error: PAUSED });
        const again = [...rooms].find(([, r]) => r.hostId === userId); // a second click during the check
        if (again) return ack({ error: 'You already have an open room.', roomId: again[0] });
        const roomId = `g-${randomUUID()}`;
        rooms.set(roomId, { hostId: userId, topic, seen: new Map() });
        expireWhenEmpty(roomId);
        roomsChanged();
        ack({ roomId });
      });
    },

    /** Returns why this socket may not enter a matched or public room, or null when it may. */
    async admit(socket, roomId) {
      const userId = socket.data.user?.id;
      if (await isPaused(userId)) return 'paused';
      if (roomId.startsWith('m-')) {
        const match = matches.get(roomId);
        if (!match || match.closed) return 'room_closed';
        return match.users.includes(userId) ? null : 'room_full';
      }
      let checked;
      do {
        if (!rooms.has(roomId)) return 'room_closed';
        checked = [...occupants(roomId)].sort().join();
        const blocked = await blockedWith(userId);
        if (!rooms.has(roomId)) return 'room_closed';
        // Same answer as a full room, so a block is never announced.
        if ([...occupants(roomId)].some((u) => blocked.has(u))) return 'room_full';
      } while (checked !== [...occupants(roomId)].sort().join()); // someone came or went during the query
      const inside = usersIn(CALL + roomId);
      return inside.size >= PUBLIC_MAX && !inside.has(userId) ? 'room_full' : null;
    },

    joined(socket, roomId) {
      const room = rooms.get(roomId);
      if (room) {
        clearTimeout(room.timer);
        room.seen.set(socket.id, socket.data.user?.id);
        socket.emit('room:info', { topic: room.topic });
        roomsChanged();
      }
      const match = matches.get(roomId);
      if (match) {
        const me = match.users.indexOf(socket.data.user?.id);
        socket.emit('room:info', { partner: { name: match.names[1 - me] }, role: me === 0 ? 'asks' : 'answers' });
      }
    },

    left(roomId) {
      if (!rooms.has(roomId)) return;
      expireWhenEmpty(roomId);
      roomsChanged();
    },

    disconnected(socket, roomIds) {
      const userId = socket.data.user?.id;
      if (queue.get(userId)?.socketId === socket.id) queue.delete(userId);
      sendCount();
      roomIds.forEach((id) => api.left(id));
    },

    /** The user id of the other person in a matched call, or of connection `who` in a public room both have been in. */
    otherIn(roomId, userId, who) {
      const match = matches.get(roomId);
      if (match) return match.users.includes(userId) ? match.users.find((id) => id !== userId) : null;
      const seen = rooms.get(roomId)?.seen;
      const other = seen?.get(who);
      return other && other !== userId && [...seen.values()].includes(userId) ? other : null;
    },
    /** Takes a paused person out of the queue and out of every call with strangers. */
    remove(userId) {
      const waiting = queue.get(userId);
      queue.delete(userId);
      if (waiting) io.to(waiting.socketId).emit('match:error', { error: PAUSED });
      for (const socket of io?.sockets.sockets.values() ?? []) {
        if (socket.data.user?.id !== userId) continue;
        const inside = [...socket.rooms].filter((r) => r.startsWith(CALL) && isServerRoom(r.slice(CALL.length)));
        if (inside.length) socket.emit('error-message', 'paused');
        inside.forEach((r) => { socket.leave(r); socket.to(r).emit('user-left', socket.id); api.left(r.slice(CALL.length)); });
      }
    },
    closeMatch(roomId) {
      const match = matches.get(roomId);
      if (match) match.closed = true;
    },
  };
  return api;
}

export const lobby = createLobby();
