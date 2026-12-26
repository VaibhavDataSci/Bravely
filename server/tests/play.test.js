import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.GROQ_API_KEY = 'test-key';

const { POSTGRES_URL } = await import('../src/config/env.js');
const { GROUP_SIZE, weekOf, joinLeague, settleOld, standings, tierOf } = await import('../src/modules/play/league.js');
const { publicName } = await import('../src/modules/play/people.js');
const { award, transaction } = await import('../src/modules/sessions/award.js');

test('a league week starts on Monday in UTC', () => {
  assert.equal(weekOf('2026-12-21T00:00:00Z'), '2026-12-21');
  assert.equal(weekOf('2026-12-27T23:59:59Z'), '2026-12-21');
  assert.equal(weekOf('2026-12-28T00:00:00Z'), '2026-12-28');
  assert.equal(weekOf('2027-01-01T10:00:00Z'), '2026-12-28');
});

test('other people see a first name only', () => {
  assert.equal(publicName('  Asha Rao '), 'Asha');
  assert.equal(publicName('asha@example.com'), 'Player');
  assert.equal(publicName(''), 'Player');
});

describe('leagues', { skip: !POSTGRES_URL && 'POSTGRES_URL not set', concurrency: false }, () => {
  let app;
  let db;
  const made = [];

  // Password hashing is slow and not what these tests are about.
  const player = async (name = 'Player') => {
    const { rows: [u] } = await db.query('INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id', [`play-${randomUUID()}@example.com`, name]);
    made.push(u.id);
    const token = app.jwt.sign({ id: u.id, role: 'user', email: 'x' });
    const call = (method, url, payload, extra = {}) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...extra }, payload });
    return { id: u.id, name, call };
  };
  const give = (id, xp, at = new Date(), source = 'daily') => transaction(db, (c) => award(c, id, xp, source, { now: at }));
  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
    await app.ready();
    db = await import('../src/config/db.js');
  });
  after(async () => {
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
});
