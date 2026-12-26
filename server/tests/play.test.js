import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.GROQ_API_KEY = 'test-key';

const { POSTGRES_URL } = await import('../src/config/env.js');
const { GROUP_SIZE, weekOf, joinLeague, settleOld, standings, tierOf } = await import('../src/modules/play/league.js');
const { points } = await import('../src/modules/duels/rules.js');
const { publicName } = await import('../src/modules/play/people.js');
const { countNewWords } = await import('../src/modules/play/routes.js');
const { award, transaction } = await import('../src/modules/sessions/award.js');

test('a league week starts on Monday in UTC', () => {
  assert.equal(weekOf('2026-12-21T00:00:00Z'), '2026-12-21');
  assert.equal(weekOf('2026-12-27T23:59:59Z'), '2026-12-21');
  assert.equal(weekOf('2026-12-28T00:00:00Z'), '2026-12-28');
  assert.equal(weekOf('2027-01-01T10:00:00Z'), '2026-12-28');
});

test('duel points: one for each better mark, none for equal ones', () => {
  const even = { pace: 80, pauses: 80, fillers: 80, words: 80 };
  assert.deepEqual(points(even, even), { me: 0, them: 0 });
  assert.deepEqual(points({ ...even, pace: 90, words: 90 }, { ...even, pauses: 90 }), { me: 2, them: 1 });
});

test('other people see a first name only', () => {
  assert.equal(publicName('  Asha Rao '), 'Asha');
  assert.equal(publicName('asha@example.com'), 'Player');
  assert.equal(publicName(''), 'Player');
});

test('new words are the ones never used before, ignoring short words', () => {
  assert.equal(countNewWords(['We measured latency and latency again', 'We measured nothing']), 2);
  assert.equal(countNewWords(['only four here now']), 3);
});

describe('leagues, friends and duels', { skip: !POSTGRES_URL && 'POSTGRES_URL not set', concurrency: false }, () => {
  let app;
  let db;
  const made = [];
  const realFetch = globalThis.fetch;

  const signup = async (name) => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/signup', remoteAddress: `10.0.${made.length}.1`, payload: { email: `play-${randomUUID()}@example.com`, name, password: 'password123' } });
    const { token, user } = res.json();
    made.push(user.id);
    const call = (method, url, payload, extra = {}) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...extra }, payload });
    return { id: user.id, name, call };
  };
  // Password hashing is slow and not what these tests are about.
  const player = async (name = 'Player') => {
    const { rows: [u] } = await db.query('INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id', [`play-${randomUUID()}@example.com`, name]);
    made.push(u.id);
    const token = app.jwt.sign({ id: u.id, role: 'user', email: 'x' });
    const call = (method, url, payload, extra = {}) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...extra }, payload });
    return { id: u.id, name, call };
  };
  const give = (id, xp, at = new Date(), source = 'daily') => transaction(db, (c) => award(c, id, xp, source, { now: at }));
  const befriend = async (a, b) => {
    const { code } = (await b.call('GET', '/api/friends')).json();
    assert.equal((await a.call('POST', '/api/friends', { code })).statusCode, 201);
    assert.equal((await b.call('POST', `/api/friends/${a.id}/accept`)).statusCode, 200);
  };

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
    await app.ready();
    db = await import('../src/config/db.js');
  });
  after(async () => {
    globalThis.fetch = realFetch;
    await db.query('DELETE FROM users WHERE id = ANY($1)', [made]);
    await db.query('DELETE FROM leagues WHERE NOT EXISTS (SELECT 1 FROM league_members m WHERE m."leagueId" = leagues.id)');
    await app.close();
    await db.closePool();
  });

  // ---- leagues. Weeks far in the past keep these apart from each other.
  const monday = (n) => new Date(Date.parse('2020-01-06T12:00:00Z') + n * 7 * 86400000);

  test('the first award of a week enters a league, later ones do not enter another', async () => {
    const p = await player();
    await give(p.id, 20, monday(0));
    await give(p.id, 20, monday(0));
    const { rows } = await db.query('SELECT "leagueId" FROM league_members WHERE "userId" = $1', [p.id]);
    assert.equal(rows.length, 1);
    assert.equal((await standings(db, rows[0].leagueId))[0].xp, 40);
  });

  test('people joining at the same moment never overfill a league', async () => {
    const crowd = await Promise.all(Array.from({ length: GROUP_SIZE + 3 }, () => player()));
    await Promise.all(crowd.map((p) => give(p.id, 10, monday(10))));
    const { rows } = await db.query('SELECT count(*)::int AS n FROM league_members WHERE week = $1 GROUP BY "leagueId" ORDER BY n', [weekOf(monday(10))]);
    assert.deepEqual(rows.map((r) => r.n), [3, GROUP_SIZE]);
  });

  test('closing a league twice at once moves the top three up exactly one tier', async () => {
    const five = await Promise.all(['A', 'B', 'C', 'D', 'E'].map((n) => player(n)));
    for (const [i, p] of five.entries()) await give(p.id, 100 - i * 10, monday(20));
    await Promise.all([...five, ...five].map((p) => transaction(db, (c) => settleOld(c, p.id, monday(21)))));
    assert.deepEqual(await Promise.all(five.map((p) => tierOf(db, p.id))), [1, 1, 1, 0, 0]);
    // Next week they are placed by tier, and the tiers do not mix.
    const [a, , , d] = five;
    await give(a.id, 10, monday(21));
    await give(d.id, 10, monday(21));
    const { rows } = await db.query('SELECT l.tier, m."userId" FROM leagues l JOIN league_members m ON m."leagueId" = l.id WHERE m.week = $1 ORDER BY l.tier', [weekOf(monday(21))]);
    assert.deepEqual(rows, [{ tier: 0, userId: d.id }, { tier: 1, userId: a.id }]);
  });

  test('nobody moves up in a league too small to be a contest', async () => {
    const three = await Promise.all([player(), player(), player()]);
    for (const p of three) await give(p.id, 50, monday(30));
    await transaction(db, (c) => settleOld(c, three[0].id, monday(31)));
    assert.deepEqual(await Promise.all(three.map((p) => tierOf(db, p.id))), [0, 0, 0]);
  });

  test('coding XP and XP from another week do not count in the table', async () => {
    const p = await player();
    const league = await transaction(db, async (c) => { await award(c, p.id, 10, 'daily', { now: monday(40) }); return joinLeague(c, p.id, monday(40)); });
    await give(p.id, 500, monday(40), 'coding');
    await give(p.id, 500, new Date('2020-10-19T00:00:00Z'));
    await give(p.id, 7, new Date('2020-10-18T23:59:59Z'));
    assert.equal(weekOf(monday(40)), '2020-10-12');
    assert.equal((await standings(db, league))[0].xp, 17);
  });

  test('the play page is honest for a new person, then shows the league without private data', async () => {
    const a = await signup('Asha Rao');
    const empty = (await a.call('GET', '/api/play')).json();
    assert.equal(empty.latest, null);
    assert.equal(empty.league.table, null);
    assert.deepEqual(empty.streak, { days: 0, best: 0, today: false });
    await give(a.id, 30);
    const now = (await a.call('GET', '/api/play')).json();
    assert.deepEqual(now.streak, { days: 1, best: 1, today: true });
    const row = now.league.table.find((p) => p.you);
    assert.deepEqual(Object.keys(row).sort(), ['buddy', 'name', 'rank', 'xp', 'you']);
    assert.equal(row.name, 'Asha');
    assert.equal((await a.call('PUT', '/api/play/buddy', { buddy: 'leo' })).json().buddy, 'leo');
    assert.equal((await a.call('PUT', '/api/play/buddy', { buddy: 'pikachu' })).statusCode, 400);
  });

  // ---- friends
  test('friends: asking, accepting, and what is not allowed', async () => {
    const [a, b, c] = await Promise.all([player('Asha Rao'), player('Rohan Das'), player('Cat')]);
    const own = (await a.call('GET', '/api/friends')).json();
    assert.match(own.code, /^[A-Z2-9]{8}$/);
    assert.equal((await a.call('GET', '/api/friends')).json().code, own.code);
    assert.equal((await a.call('POST', '/api/friends', { code: own.code })).json().code, 'own_code');
    assert.equal((await b.call('POST', '/api/friends', { code: 'ZZZZZZZZ' })).json().code, 'unknown_code');

    assert.deepEqual((await b.call('POST', '/api/friends', { code: own.code.toLowerCase() })).json(), { accepted: false });
    // Asking twice, or accepting your own request, does not make you friends.
    assert.deepEqual((await b.call('POST', '/api/friends', { code: own.code })).json(), { accepted: false });
    assert.equal((await b.call('POST', `/api/friends/${a.id}/accept`)).statusCode, 404);
    assert.equal((await c.call('POST', `/api/friends/${a.id}/accept`)).statusCode, 404);
    const waiting = (await b.call('GET', '/api/friends')).json();
    assert.deepEqual(waiting.waiting, [{ id: a.id }]);

    assert.equal((await a.call('GET', '/api/friends')).json().requests[0].name, 'Rohan');
    assert.equal((await a.call('POST', `/api/friends/${b.id}/accept`)).statusCode, 200);
    const [f] = (await a.call('GET', '/api/friends')).json().friends;
    assert.deepEqual(Object.keys(f).sort(), ['buddy', 'id', 'name', 'nudged', 'streak', 'today', 'xp']);
    await a.call('DELETE', `/api/friends/${b.id}`);
    assert.deepEqual((await b.call('GET', '/api/friends')).json().friends, []);
  });

  test('two people asking each other at the same moment become friends once', async () => {
    const [a, b] = await Promise.all([player(), player()]);
    const [ca, cb] = await Promise.all([a, b].map(async (p) => (await p.call('GET', '/api/friends')).json().code));
    await Promise.all([a.call('POST', '/api/friends', { code: cb }), b.call('POST', '/api/friends', { code: ca })]);
    assert.equal((await a.call('GET', '/api/friends')).json().friends.length, 1);
    assert.equal((await b.call('GET', '/api/friends')).json().friends.length, 1);
  });

  // ---- duels
  const words = (n, make = (i) => `word${i}`) => Array.from({ length: n }, (_, i) => make(i));
  /** Pretends to be the speech-to-text service: the recording's first bytes name the talk to return. */
  const talks = {
    good: words(100),
    // Many fillers, few different words, three long gaps.
    poor: words(100, (i) => (i % 4 === 0 ? 'um' : 'same')),
    short: words(12),
  };
  const hearAs = () => {
    globalThis.fetch = async (url, init) => {
      const kind = (await init.body.get('file').text()).split('|')[0];
      if (kind === 'broken') return new Response('no', { status: 500 });
      let at = 0;
      const list = talks[kind].map((word, i) => { at += kind === 'poor' && i % 30 === 29 ? 2.5 : 0.43; return { word, start: at, end: at + 0.3 }; });
      return new Response(JSON.stringify({ text: talks[kind].join(' '), duration: at, words: list, segments: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
  };
  const record = (kind) => {
    const body = `--x\r\ncontent-disposition: form-data; name="file"; filename="a.webm"\r\ncontent-type: audio/webm\r\n\r\n${kind}|${'0'.repeat(3000)}\r\n--x--\r\n`;
    return [body, { 'content-type': 'multipart/form-data; boundary=x' }];
  };
  const answer = (p, id, kind) => p.call('POST', `/api/duels/${id}/answer`, ...record(kind));

  test('a whole duel: hidden question, hidden marks, one answer each, a winner', async () => {
    hearAs();
    const [a, b, c] = await Promise.all([player('Asha'), player('Rohan'), player('Cat')]);
    assert.equal((await a.call('POST', '/api/duels', { friendId: b.id })).json().code, 'not_friends');
    assert.equal((await a.call('POST', '/api/duels', { friendId: a.id })).statusCode, 403);
    await befriend(a, b);
    const { duel } = (await a.call('POST', '/api/duels', { friendId: b.id })).json();
    assert.equal(duel.question, null);
    // The other person challenging back opens the same duel.
    assert.equal((await b.call('POST', '/api/duels', { friendId: a.id })).json().duel.id, duel.id);

    assert.equal((await answer(a, duel.id, 'good')).json().code, 'not_started');
    assert.ok((await a.call('POST', `/api/duels/${duel.id}/start`)).json().duel.question);
    assert.equal((await b.call('GET', `/api/duels/${duel.id}`)).json().duel.question, null);

    // A failed service or a few words do not use up the turn.
    assert.equal((await answer(a, duel.id, 'broken')).json().code, 'ai_unavailable');
    assert.equal((await answer(a, duel.id, 'short')).json().code, 'too_few_words');

    const twice = await Promise.all([answer(a, duel.id, 'good'), answer(a, duel.id, 'good')]);
    assert.deepEqual(twice.map((r) => r.statusCode).sort(), [200, 409]);
    const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM sessions WHERE "userId" = $1', [a.id]);
    assert.equal(n, 1);

    const seen = (await b.call('GET', `/api/duels/${duel.id}`)).json().duel;
    assert.equal(seen.them.answered, true);
    assert.equal(seen.marks.them, null);
    assert.equal(seen.state, 'your_turn');
    for (const [method, url] of [['GET', ''], ['POST', '/start']]) assert.equal((await c.call(method, `/api/duels/${duel.id}${url}`)).statusCode, 404);
    assert.equal((await answer(c, duel.id, 'good')).statusCode, 404);

    await b.call('POST', `/api/duels/${duel.id}/start`);
    const end = (await answer(b, duel.id, 'poor')).json();
    assert.equal(end.duel.state, 'done');
    assert.ok(end.progress.xpEarned > 0);
    assert.ok(end.duel.points.them > end.duel.points.me);
    const mine = (await a.call('GET', `/api/duels/${duel.id}`)).json().duel;
    assert.deepEqual(mine.points, { me: end.duel.points.them, them: end.duel.points.me });
    // Finished, so a rematch is a new duel.
    assert.notEqual((await a.call('POST', '/api/duels', { friendId: b.id })).json().duel.id, duel.id);
  });

  test('both finishing at the same moment still ends the duel, level when the marks are the same', async () => {
    hearAs();
    const [a, b] = await Promise.all([player(), player()]);
    await befriend(a, b);
    const { duel } = (await a.call('POST', '/api/duels', { friendId: b.id })).json();
    await Promise.all([a, b].map((p) => p.call('POST', `/api/duels/${duel.id}/start`)));
    await Promise.all([answer(a, duel.id, 'good'), answer(b, duel.id, 'good')]);
    const d = (await a.call('GET', `/api/duels/${duel.id}`)).json().duel;
    assert.equal(d.state, 'done');
    assert.deepEqual(d.points, { me: 0, them: 0 });
  });

  test('a duel nobody finished runs out, takes no answers and does not block a new one', async () => {
    hearAs();
    const [a, b] = await Promise.all([player(), player()]);
    await befriend(a, b);
    const { duel } = (await a.call('POST', '/api/duels', { friendId: b.id })).json();
    await a.call('POST', `/api/duels/${duel.id}/start`);
    await db.query('UPDATE duels SET "expiresAt" = now() - interval \'1 minute\' WHERE id = $1', [duel.id]);
    assert.equal((await a.call('GET', `/api/duels/${duel.id}`)).json().duel.state, 'expired');
    assert.equal((await answer(a, duel.id, 'good')).json().code, 'duel_closed');
    assert.equal((await a.call('POST', '/api/duels', { friendId: b.id })).statusCode, 201);
    // Ending the friendship removes the open one.
    await b.call('DELETE', `/api/friends/${a.id}`);
    assert.deepEqual((await a.call('GET', '/api/duels')).json().duels.map((d) => d.state), ['expired']);
  });
});
