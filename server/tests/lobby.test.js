// Peer matching, blocks and public rooms over real Socket.IO clients and a real database.
import { test, before, after, afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
const { POSTGRES_URL } = await import('../src/config/env.js');

describe('lobby', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, () => {
  let app; let io; let url; let query; let lobby; let TOPICS;
  const sockets = [];
  const userIds = [];

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    const { default: register, authenticateSocket } = await import('../src/socket/index.js');
    ({ lobby, TOPICS } = await import('../src/socket/lobby.js'));
    ({ query } = await import('../src/config/db.js'));
    app = await buildApp({ logger: false });
    await app.ready();
    io = new Server(app.server);
    io.use(authenticateSocket((t) => app.jwt.verify(t)));
    register(io);
    await app.listen({ port: 0, host: '127.0.0.1' });
    url = `http://127.0.0.1:${app.server.address().port}`;
  });
  afterEach(async () => {
    sockets.splice(0).forEach((s) => s.close());
    await sleep(50);
    lobby.reset();
    lobby.emptyMs = 60_000;
  });
  after(async () => {
    await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
    await io.close();
    await app.close();
    const { closePool } = await import('../src/config/db.js');
    await closePool();
  });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const user = async (name) => {
    const { rows } = await query('INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id', [`lobby-${randomUUID()}@example.com`, name]);
    userIds.push(rows[0].id);
    return { id: rows[0].id, token: app.jwt.sign({ id: rows[0].id, role: 'user' }) };
  };
  const client = async (who) => {
    const socket = connect(url, { auth: { token: who.token }, transports: ['websocket'], reconnection: false });
    socket.seen = [];
    socket.onAny((event, data) => socket.seen.push([event, data]));
    sockets.push(socket);
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    return socket;
  };
  const next = (socket, event) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no ${event}`)), 2000);
    socket.once(event, (data) => { clearTimeout(t); resolve(data); });
  });
  const ask = (socket, event, ...args) => socket.timeout(2000).emitWithAck(event, ...args);
  const saw = (socket, event) => socket.seen.filter(([e]) => e === event).map(([, d]) => d);
  const join = async (socket, roomId) => {
    const answer = Promise.race([
      next(socket, 'existing-users').then(() => 'joined'),
      next(socket, 'error-message'),
    ]);
    socket.emit('join-room', { roomId });
    return answer;
  };
  const matchPair = async (a, b) => {
    const found = [next(a, 'match:found'), next(b, 'match:found')];
    assert.deepEqual(await ask(a, 'match:find'), { ok: true });
    assert.deepEqual(await ask(b, 'match:find'), { ok: true });
    return Promise.all(found);
  };
  const rest = (who, method, path, payload) => app.inject({ method, url: path, payload, headers: { authorization: `Bearer ${who.token}` } });

  test('null and odd payloads never crash the server', async () => {
    const a = await client(await user('Asha Rao'));
    const events = ['join-room', 'offer', 'answer', 'ice-candidate', 'leave-room', 'lobby:enter', 'lobby:leave', 'match:find', 'match:cancel', 'rooms:list', 'rooms:create', 'disconnecting-not-real', 'error'];
    const payloads = [null, undefined, 0, 'x', true, [], [null], {}, { roomId: null }, { roomId: {} }, { target: { toString: null } }, { topicId: {} }];
    for (const event of events) {
      if (event === 'error') continue; // reserved on the client
      for (const payload of payloads) a.emit(event, payload);
      a.emit(event);
      a.emit(event, null, () => {});
    }
    await sleep(200);
    const b = await client(await user('Bala'));
    assert.equal(await join(b, 'ABCD-EFGH-JKMN'), 'joined');
    assert.equal(a.connected, true);
  });

  test('joining a room named after a socket id does not let offers through', async () => {
    const victim = await client(await user('Victim'));
    const attacker = await client(await user('Attacker'));
    assert.equal(await join(attacker, victim.id.slice(0, 64)), 'joined');
    attacker.emit('offer', { target: victim.id, sdp: 'x' });
    await sleep(150);
    assert.deepEqual(saw(victim, 'offer'), []);
  });

  test('two people match by first name only, and a third cannot enter', async () => {
    const a = await client(await user('Asha Rao'));
    const b = await client(await user('someone@example.com'));
    const c = await client(await user('Chitra'));
    const [forA, forB] = await matchPair(a, b);
    assert.equal(forA.roomId, forB.roomId);
    assert.match(forA.roomId, /^m-/);
    assert.deepEqual([forA.partner, forA.role, forB.partner, forB.role], [{ name: 'Player' }, 'asks', { name: 'Asha' }, 'answers']);
    assert.deepEqual(Object.keys(forA).sort(), ['partner', 'role', 'roomId']);
    const info = next(a, 'room:info');
    assert.equal(await join(a, forA.roomId), 'joined');
    assert.deepEqual(await info, { partner: { name: 'Player' }, role: 'asks' });
    assert.equal(await join(c, forA.roomId), 'room_full');
    assert.equal(await join(b, forA.roomId), 'joined');
    assert.equal(await join(c, `m-${randomUUID()}`), 'room_closed');
  });

  test('whoever searched first asks first, even when both searches overlap', async () => {
    for (let i = 0; i < 5; i += 1) {
      const a = await client(await user('Asha'));
      const b = await client(await user('Bala'));
      const found = [next(a, 'match:found'), next(b, 'match:found')];
      a.emit('match:find');
      await sleep(1); // b arrives while a's own pairing is still querying the database
      b.emit('match:find');
      assert.deepEqual((await Promise.all(found)).map((f) => f.role), ['asks', 'answers']);
    }
  });

  test('one person in two tabs never matches themselves', async () => {
    const who = await user('Asha');
    const one = await client(who);
    const two = await client(who);
    await ask(one, 'match:find');
    assert.match((await ask(two, 'match:find')).error, /another tab/);
    await sleep(150);
    assert.deepEqual([...saw(one, 'match:found'), ...saw(two, 'match:found')], []);
  });

  test('the lobby counts distinct people, and a disconnect leaves the queue', async () => {
    const asha = await user('Asha');
    const a = await client(asha);
    const tab = await client(asha);
    const b = await client(await user('Bala'));
    a.emit('lobby:enter');
    tab.emit('lobby:enter');
    await sleep(100);
    assert.equal(saw(a, 'lobby:count').at(-1).online, 1);
    b.emit('lobby:enter');
    await sleep(100);
    assert.equal(saw(a, 'lobby:count').at(-1).online, 2);
    assert.deepEqual((await rest(asha, 'GET', '/api/peers/online')).json(), { online: 2 });

    await ask(a, 'match:find');
    a.close();
    await sleep(100);
    await ask(b, 'match:find');
    await sleep(150);
    assert.deepEqual(saw(b, 'match:found'), []);
  });

  test('cancel stops the search', async () => {
    const a = await client(await user('Asha'));
    const b = await client(await user('Bala'));
    await ask(a, 'match:find');
    a.emit('match:cancel');
    await ask(b, 'match:find');
    await sleep(150);
    assert.deepEqual(saw(b, 'match:found'), []);
  });

  test('the same pair is not matched twice in a day', async () => {
    const a = await client(await user('Asha'));
    const b = await client(await user('Bala'));
    await matchPair(a, b);
    await ask(a, 'match:find');
    await ask(b, 'match:find');
    await sleep(150);
    assert.equal(saw(a, 'match:found').length, 1);
  });

  test('block stops rematching, and each blocked person is kept out of the other one\'s room', async () => {
    const asha = await user('Asha');
    const bala = await user('Bala');
    const a = await client(asha);
    const b = await client(bala);
    const [{ roomId }] = await matchPair(a, b);

    const outsider = await user('Chitra');
    assert.equal((await rest(outsider, 'POST', '/api/peers/block', { roomId })).statusCode, 404);
    assert.equal((await rest(asha, 'POST', '/api/peers/block', { roomId })).statusCode, 200);
    assert.equal(await join(b, roomId), 'room_closed');

    lobby.reset(); // forget today's pairs and the call, so only the stored block can stop them
    const gone = await rest(asha, 'POST', '/api/peers/block', { roomId });
    assert.equal(gone.statusCode, 404);
    assert.equal(gone.json().code, 'room_unknown');
    await ask(a, 'match:find');
    await ask(b, 'match:find');
    await sleep(200);
    assert.equal(saw(a, 'match:found').length, 1);
    a.emit('match:cancel');
    b.emit('match:cancel');

    for (const [host, hostSocket, other] of [[asha, a, b], [bala, b, a]]) {
      lobby.reset();
      const created = await ask(hostSocket, 'rooms:create', { topicId: TOPICS[0].id });
      assert.deepEqual(await ask(other, 'rooms:list'), [], `${host.id} room is hidden`);
      assert.equal(await join(other, created.roomId), 'room_full'); // even before the host is in
      assert.equal(await join(hostSocket, created.roomId), 'joined');
      assert.equal(await join(other, created.roomId), 'room_full');
      hostSocket.emit('leave-room', created.roomId);
    }
  });

  test('a report from a call is saved, blocks, and only works for people who were in it', async () => {
    const asha = await user('Asha');
    const bala = await user('Bala');
    const a = await client(asha);
    const b = await client(bala);
    const [{ roomId }] = await matchPair(a, b);
    const report = (who, extra) => rest(who, 'POST', '/api/peers/report', { roomId, reason: 'abuse', ...extra });
    assert.equal((await report(await user('Chitra'))).statusCode, 404);
    assert.equal((await report(asha, { reason: 'because' })).statusCode, 400);
    assert.equal((await report(asha, { note: 'x'.repeat(501) })).statusCode, 400);
    assert.equal((await report(asha, { note: 'He \u001b[31mshouted\nat me ' })).statusCode, 200);
    assert.equal((await report(asha, { reason: 'spam', note: 'Selling a course' })).statusCode, 200); // corrected, not counted twice
    const { rows } = await query('SELECT reporter, reason, note, outcome FROM people_reports WHERE reported = $1', [bala.id]);
    assert.deepEqual(rows, [{ reporter: asha.id, reason: 'spam', note: 'Selling a course', outcome: null }]);
    assert.equal((await query('SELECT 1 FROM blocks WHERE blocker = $1 AND blocked = $2', [asha.id, bala.id])).rowCount, 1);
    assert.equal(await join(b, roomId), 'room_closed');
  });

  test('three different reporters take a person out of rooms with strangers until it is checked', async () => {
    const bad = await user('Bad');
    const x = await client(bad);
    const { roomId } = await ask(x, 'rooms:create', { topicId: TOPICS[0].id });
    await join(x, roomId);
    const people = await Promise.all(['A', 'B', 'C'].map(user));
    const inside = await Promise.all(people.map(client));
    for (const s of inside) assert.equal(await join(s, roomId), 'joined');
    const report = (who, target) => rest(who, 'POST', '/api/peers/report', { roomId, who: target, reason: 'sexual' });

    assert.equal((await report(await user('Outside'), x.id)).statusCode, 404, 'was never in the room');
    assert.equal((await report(people[0], inside[0].id)).statusCode, 404, 'not about yourself');
    assert.equal((await report(people[0], 'nobody')).statusCode, 404);
    for (const p of people.slice(0, 2)) for (let i = 0; i < 2; i += 1) assert.equal((await report(p, x.id)).statusCode, 200);
    await sleep(50);
    assert.deepEqual(saw(x, 'error-message'), [], 'two people are not enough, however often they report');

    const left = next(inside[2], 'user-left');
    assert.equal((await report(people[2], x.id)).statusCode, 200);
    assert.equal(await left, x.id);
    assert.deepEqual(saw(x, 'error-message'), ['paused']);
    assert.equal(await join(x, roomId), 'paused');
    assert.match((await ask(x, 'rooms:create', { topicId: TOPICS[1].id })).error, /already|new people/);
    const refused = next(x, 'match:error');
    await ask(x, 'match:find');
    assert.match((await refused).error, /new people/);
    assert.equal(await join(x, 'ABCD-EFGH-JKMN'), 'joined', 'private rooms still work');

    await query(`UPDATE people_reports SET outcome = 'dismissed' WHERE reported = $1`, [bad.id]);
    inside.forEach((s) => s.close()); // they blocked this person, so the room stays shut while they are in it
    await sleep(50);
    assert.equal(await join(x, roomId), 'joined');
    await query('UPDATE users SET "strangersOff" = true WHERE id = $1', [bad.id]);
    assert.equal(await join(x, roomId), 'paused');
  });

  test('somebody who already left a public room can still be reported', async () => {
    const asha = await user('Asha');
    const a = await client(asha);
    const b = await client(await user('Bala'));
    const { roomId } = await ask(a, 'rooms:create', { topicId: TOPICS[0].id });
    await join(a, roomId);
    await join(b, roomId);
    const { id } = b;
    b.close();
    await sleep(50);
    assert.equal((await rest(asha, 'POST', '/api/peers/report', { roomId, who: id, reason: 'minor' })).statusCode, 200);
  });

  test('public rooms: fixed topics, one per host, distinct people counts, live updates', async () => {
    const asha = await user('Asha');
    const a = await client(asha);
    const tab = await client(asha);
    const b = await client(await user('Bala'));
    assert.deepEqual(await ask(b, 'rooms:list'), []);
    assert.match((await ask(a, 'rooms:create', { topicId: 'anything I like' })).error, /topic/);

    const changed = next(b, 'rooms:changed');
    const { roomId } = await ask(a, 'rooms:create', { topicId: TOPICS[1].id });
    assert.match(roomId, /^g-/);
    await changed;
    const again = await ask(a, 'rooms:create', { topicId: TOPICS[2].id });
    assert.equal(again.roomId, roomId);
    assert.match(again.error, /already/);

    const info = next(a, 'room:info');
    await join(a, roomId);
    assert.deepEqual(await info, { topic: TOPICS[1].topic });
    await join(tab, roomId);
    assert.deepEqual(await ask(b, 'rooms:list'), [{ id: roomId, topic: TOPICS[1].topic, people: 1, max: 8 }]);
    await join(b, roomId);
    assert.equal((await ask(b, 'rooms:list'))[0].people, 2);
  });

  test('a full public room cannot be joined', async () => {
    const host = await client(await user('Host'));
    const { roomId } = await ask(host, 'rooms:create', { topicId: TOPICS[0].id });
    for (let i = 0; i < 8; i += 1) assert.equal(await join(await client(await user(`P${i}`)), roomId), 'joined');
    assert.equal(await join(host, roomId), 'room_full');
  });

  test('a room that stays empty disappears', async () => {
    lobby.emptyMs = 300;
    const a = await client(await user('Asha'));
    const b = await client(await user('Bala'));
    const { roomId } = await ask(a, 'rooms:create', { topicId: TOPICS[0].id });
    await join(b, roomId);
    await sleep(450);
    assert.equal((await ask(a, 'rooms:list')).length, 1, 'occupied rooms stay');
    b.emit('leave-room', roomId);
    await sleep(450);
    assert.deepEqual(await ask(a, 'rooms:list'), []);
    assert.equal(await join(b, roomId), 'room_closed');
  });
});
