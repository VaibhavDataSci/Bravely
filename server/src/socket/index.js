// WebRTC signalling. Every socket must present a valid JWT, identity comes from that token
// (never from the client), and offers/answers/ICE can only reach sockets in a shared room.
import { CALL, isServerRoom, lobby as sharedLobby } from './lobby.js';

const ROOM_ID = /^[\w-]{1,64}$/;
export const MAX_ROOM_SIZE = 8;

/** Socket.IO middleware. `verify` may be async. It throws when the token is missing, invalid or expired. */
export function authenticateSocket(verify) {
  return async (socket, next) => {
    try {
      socket.data.user = await verify(socket.handshake.auth?.token);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  };
}

const callRooms = (socket) => [...socket.rooms].filter((room) => room.startsWith(CALL));
const sharesRoom = (a, b) => callRooms(a).some((room) => b.rooms.has(room));
const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

export default function registerSocketHandlers(io, lobby = sharedLobby) {
  lobby.attach(io);
  io.on('connection', (socket) => {
    let leftOnDisconnect = [];

    // Payloads are whatever a client chooses to send, so no handler may take the server down.
    const on = (event, handler) => socket.on(event, async (...args) => {
      const ack = typeof args.at(-1) === 'function' ? args.pop() : () => {};
      try {
        await handler(args[0], ack);
      } catch (err) {
        console.error(`socket ${event} failed: ${err.message}`);
        ack({ error: 'Something went wrong. Please try again.' });
      }
    });

    lobby.register(socket, on);

    on('join-room', async (payload) => {
      const { roomId } = asObject(payload);
      if (typeof roomId !== 'string' || !ROOM_ID.test(roomId)) return socket.emit('error-message', 'invalid_room');
      if (isServerRoom(roomId)) {
        const refusal = await lobby.admit(socket, roomId);
        if (refusal) return socket.emit('error-message', refusal);
        if (!socket.connected) return undefined;
      }
      const room = CALL + roomId;
      const clients = io.sockets.adapter.rooms.get(room);
      if (clients && !clients.has(socket.id) && clients.size >= MAX_ROOM_SIZE) return socket.emit('error-message', 'room_full');

      socket.join(room);
      socket.to(room).emit('user-joined', { socketId: socket.id });
      const existing = io.sockets.adapter.rooms.get(room);
      socket.emit('existing-users', existing ? Array.from(existing).filter((id) => id !== socket.id) : []);
      return lobby.joined(socket, roomId);
    });

    // `caller` is always the real sender, so one participant cannot impersonate another.
    ['offer', 'answer', 'ice-candidate'].forEach((event) => on(event, (payload) => {
      const data = asObject(payload);
      const target = typeof data.target === 'string' ? io.sockets.sockets.get(data.target) : null;
      if (!target || !sharesRoom(socket, target)) return;
      target.emit(event, { ...data, caller: socket.id });
    }));

    on('leave-room', (roomId) => {
      if (typeof roomId !== 'string' || !socket.rooms.has(CALL + roomId)) return;
      socket.leave(CALL + roomId);
      socket.to(CALL + roomId).emit('user-left', socket.id);
      lobby.left(roomId);
    });

    socket.on('disconnecting', () => {
      const joined = callRooms(socket);
      leftOnDisconnect = joined.map((room) => room.slice(CALL.length));
      joined.forEach((room) => socket.to(room).emit('user-left', socket.id));
    });
    socket.on('disconnect', () => lobby.disconnected(socket, leftOnDisconnect));
  });
}
