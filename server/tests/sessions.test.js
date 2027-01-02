import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';

const { signTake, readTakes } = await import('../src/ai/takes.js');
const { signReceipt, textHash } = await import('../src/ai/receipts.js');
const { xpForSession, levelFromXp, nextStreak, activeStreak, practisedToday } = await import('../src/modules/sessions/progress.js');
const { validZone } = await import('../src/modules/sessions/days.js');

describe('progress rules', () => {
  test('xp rewards score and effort, and still pays a little for unscored sessions', () => {
    assert.ok(xpForSession({ score: 80, durationSec: 120 }) > xpForSession({ score: 40, durationSec: 120 }));
    assert.ok(xpForSession({ score: 60, durationSec: 300 }) > xpForSession({ score: 60, durationSec: 15 }));
    const unscored = xpForSession({ score: null, durationSec: 10 });
    assert.ok(unscored > 0 && unscored < 12);
  });

  test('level comes from total xp', () => {
    assert.deepEqual(levelFromXp(0), { level: 1, xpIntoLevel: 0, xpForNext: 200 });
    assert.equal(levelFromXp(450).level, 3);
  });

  test('streak starts, holds on the same day, extends next day, resets after a gap', () => {
    const d = (s) => new Date(`${s}T12:00:00Z`);
    const first = nextStreak(undefined, d('2026-03-01'));
    assert.equal(first.current, 1);
    assert.equal(nextStreak(first, d('2026-03-01')).current, 1);
    const second = nextStreak(first, d('2026-03-02'));
    assert.equal(second.current, 2);
    const reset = nextStreak(second, d('2026-03-05'));
    assert.equal(reset.current, 1);
    assert.equal(reset.best, 2);
  });

  test('days follow the person\'s own clock, so early mornings in India each count', () => {
    const mornings = ['2026-12-21T06:30+05:30', '2026-12-22T05:00+05:30', '2026-12-23T06:30+05:30'].map((t) => new Date(t));
    const days = (zone) => mornings.reduce((s, now) => nextStreak(s, now, zone), undefined);
    assert.deepEqual(days('Asia/Calcutta'), { current: 3, best: 3, lastDay: '2026-12-23', zone: 'Asia/Calcutta' });
    assert.equal(days('UTC').current, 1);
    // Just before and just after midnight are two days, and two answers after midnight are one.
    const late = nextStreak(undefined, new Date('2026-12-21T23:55+05:30'), 'Asia/Kolkata');
    const after = nextStreak(late, new Date('2026-12-22T00:05+05:30'), 'Asia/Kolkata');
    assert.equal(after.current, 2);
    assert.equal(nextStreak(after, new Date('2026-12-22T23:00+05:30'), 'Asia/Kolkata').current, 2);
    // Practised, then shown the same evening and the next, without a zone being sent.
    assert.equal(activeStreak(after, new Date('2026-12-23T23:00+05:30')), 2);
    assert.equal(activeStreak(after, new Date('2026-12-24T00:30+05:30')), 0);
  });

  test('flying does not break a streak or add a free day', () => {
    // Monday night in Los Angeles, then a long flight: the next chance is Wednesday in Tokyo.
    const home = { current: 9, best: 9, lastDay: '2026-12-21', zone: 'America/Los_Angeles' };
    assert.equal(nextStreak(home, new Date('2026-12-23T08:00+09:00'), 'Asia/Tokyo').current, 10);
    assert.equal(nextStreak(home, new Date('2026-12-25T08:00+09:00'), 'Asia/Tokyo').current, 1);
    // West, into a day already practised: nothing changes and the later day is kept.
    const tokyo = { current: 4, best: 4, lastDay: '2026-12-23', zone: 'Asia/Tokyo' };
    const west = nextStreak(tokyo, new Date('2026-12-22T20:00-08:00'), 'America/Los_Angeles');
    assert.deepEqual([west.current, west.lastDay], [4, '2026-12-23']);
    assert.equal(practisedToday(tokyo, new Date('2026-12-22T20:00-08:00'), 'America/Los_Angeles'), true);
  });

  test('only real time zones are believed', () => {
    for (const bad of [undefined, '', 'Mars/Base', "UTC'; DROP TABLE users", 'x'.repeat(200), ['UTC']]) assert.equal(validZone(bad), null);
    assert.ok(validZone('Asia/Calcutta') && validZone('Asia/Kolkata') && validZone('UTC'));
  });

  test('a streak that lapsed is shown as 0', () => {
    const streak = { current: 4, best: 4, lastDay: '2026-03-01' };
    assert.equal(activeStreak(streak, new Date('2026-03-02T09:00:00Z')), 4);
    assert.equal(activeStreak(streak, new Date('2026-03-04T09:00:00Z')), 0);
  });
});

// Real database path. Skipped when no database is configured.
const { POSTGRES_URL, CORS_ORIGINS } = await import('../src/config/env.js');
describe('sessions API', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, () => {
  let app;
  let auth;
  let userId;
  const take = (over = {}, who = userId) => signTake(who, { text: transcript, spokenSec: 90, longPauses: 0, ...over });
  const save = (payload, headers = auth) => app.inject({ method: 'POST', url: '/api/sessions', headers, payload });
  const email = `sessions-${randomUUID()}@example.com`;
  const transcript = Array.from({ length: 60 }, (_, i) => ['project', 'team', 'delivered', 'because', 'planned', 'result'][i % 6]).join(' ');

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
    await app.ready();
    const res = await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email, name: 'Test', password: 'password123' } });
    assert.equal(res.statusCode, 201);
    auth = { authorization: `Bearer ${res.json().token}` };
    userId = res.json().user.id;
  });

  after(async () => {
    const db = await import('../src/config/db.js');
    await db.query('DELETE FROM users WHERE lower(email) = lower($1)', [email]);
    await app.close();
    await db.closePool();
  });

  test('a new user has an empty dashboard and no report', async () => {
    const dash = (await app.inject({ method: 'GET', url: '/api/dashboard/summary', headers: auth })).json();
    assert.equal(dash.totals.sessions, 0);
    assert.equal(dash.totals.averageScore, null);
    assert.deepEqual(dash.recent, []);
    assert.equal(dash.progress.streak, 0);
    const report = (await app.inject({ method: 'GET', url: '/api/reports/latest', headers: auth })).json();
    assert.equal(report.report, null);
  });

  test('saving a session scores it server-side, awards xp and starts a streak', async () => {
    const res = await save({ takes: [take()], mode: 'interview', question: 'Tell me about a project' });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.session.fluency.score > 0 && body.session.fluency.score <= 100);
    assert.ok(body.progress.xpEarned > 0);
    assert.equal(body.progress.streak, 1);
    assert.equal(body.session.degraded, true);
  });

  test('dashboard, list and report now reflect the saved session', async () => {
    const dash = (await app.inject({ method: 'GET', url: '/api/dashboard/summary', headers: auth })).json();
    assert.equal(dash.totals.sessions, 1);
    assert.ok(dash.progress.xp > 0);
    assert.equal(dash.recent.length, 1);

    const list = (await app.inject({ method: 'GET', url: '/api/sessions?limit=1', headers: auth })).json();
    assert.equal(list.items.length, 1);
    assert.equal(list.nextCursor, null);

    const report = (await app.inject({ method: 'GET', url: '/api/reports/latest', headers: auth })).json();
    assert.equal(report.report.id, list.items[0].id);
  });

  test('the dashboard puts each session on the person\'s own day', async () => {
    const mail = `zone-${email}`;
    const made = (await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: mail, name: 'Early', password: 'password123' } })).json();
    const headers = { authorization: `Bearer ${made.token}` };
    const db = await import('../src/config/db.js');
    // 05:00 and 21:00 yesterday in India. In London those are two different days.
    const yesterday = new Date(Date.now() + 5.5 * 3600e3 - 24 * 3600e3).toISOString().slice(0, 10);
    for (const [time, score, range] of [['05:00', 60, [50, 70]], ['21:00', 71, null]]) {
      await db.query('INSERT INTO sessions ("userId", mode, transcript, "durationSec", metrics, fluency, score, "createdAt") VALUES ($1, \'daily\', \'x\', 60, \'{}\', $2, $3, $4)',
        [made.user.id, range ? { range } : {}, score, `${yesterday}T${time}:00+05:30`]);
    }
    const days = async (zone) => (await app.inject({ url: '/api/dashboard/summary', headers: { ...headers, ...(zone && { 'x-time-zone': zone }) } })).json();
    const india = await days('Asia/Calcutta');
    assert.deepEqual(india.activity, [{ day: yesterday, sessions: 2 }]);
    assert.deepEqual(india.trend, [{ day: yesterday, score: 66, sessions: 2, low: 50, high: 70 }]);
    assert.equal((await days('Europe/London')).activity.length, 2);
    assert.equal((await days('Not/AZone')).activity.length, 2);

    const saved = await save({ takes: [take({}, made.user.id)] }, { ...headers, 'x-time-zone': 'Pacific/Kiritimati' });
    assert.equal(saved.statusCode, 201);
    const { rows: [{ streak }] } = await db.query('SELECT streak FROM users WHERE id = $1', [made.user.id]);
    assert.deepEqual(streak, { current: 1, best: 1, lastDay: new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10), zone: 'Pacific/Kiritimati' });
    // The browser asks first whether it may send the time zone.
    const ask = await app.inject({ method: 'OPTIONS', url: '/api/dashboard/summary', headers: { origin: CORS_ORIGINS[0], 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization,x-time-zone' } });
    assert.match(ask.headers['access-control-allow-headers'], /x-time-zone/);
    await db.query('DELETE FROM users WHERE id = $1', [made.user.id]);
  });

  test('sessions are private to their owner', async () => {
    const other = await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: `o-${email}`, name: 'Other', password: 'password123' } });
    const otherAuth = { authorization: `Bearer ${other.json().token}` };
    const list = (await app.inject({ method: 'GET', url: '/api/sessions', headers: auth })).json();
    const res = await app.inject({ method: 'GET', url: `/api/sessions/${list.items[0].id}`, headers: otherAuth });
    assert.equal(res.statusCode, 404);
    const db = await import('../src/config/db.js');
    await db.query('DELETE FROM users WHERE lower(email) = lower($1)', [`o-${email}`]);
  });

  test('long pauses measured in the audio survive saving, and steadiness is reported beside the score', async () => {
    const calm = (await save({ takes: [take()] })).json().session;
    const halting = (await save({ takes: [take({ longPauses: 2 }), take({ longPauses: 1 })] })).json().session;
    assert.equal(calm.metrics.longPauses, 0);
    assert.equal(halting.metrics.longPauses, 3);
    assert.ok(halting.fluency.parts.pauses < calm.fluency.parts.pauses);
    assert.ok(halting.fluency.steadiness < calm.fluency.steadiness);
    assert.equal('steadiness' in halting.fluency.parts, false);
  });

  test('the same recording is saved once, even when Save is pressed twice at the same moment', async () => {
    const before = (await app.inject({ url: '/api/auth/me', headers: auth })).json().user.xp;
    const takes = [take()];
    const both = await Promise.all([save({ takes }), save({ takes })]);
    assert.deepEqual(both.map((r) => r.statusCode).sort(), [201, 409]);
    const [won, lost] = both.sort((a, b) => a.statusCode - b.statusCode).map((r) => r.json());
    assert.equal(lost.sessionId, won.session.id);
    const after = (await app.inject({ url: '/api/auth/me', headers: auth })).json().user.xp;
    assert.equal(after - before, won.progress.xpEarned);
  });

  test('made-up, edited, repeated or borrowed recordings are refused', async () => {
    const good = take();
    const [body, sig] = good.split('.');
    const edited = Buffer.from(Buffer.from(body, 'base64url').toString().replace('"longPauses":0', '"longPauses":9')).toString('base64url');
    for (const takes of [['nonsense'], [`${edited}.${sig}`], [good, good], [take({}, randomUUID())], [signReceipt('judgement', userId, { id: 'x', text: transcript })]]) {
      assert.equal((await save({ takes })).json().code, 'bad_take');
    }
    assert.equal((await save({ transcript, feedback: { structure: 100 } })).statusCode, 400);
  });

  test('an interview with a set length is scored part by part, only from what this server signed', async () => {
    const said = (words) => take({ text: words });
    const work = said(`${transcript} And that was my project.`), sql = said(`${transcript} And that was the query.`), ask = said('How big is the team?');
    const text = (t) => readTakes(userId, [t]).transcript;
    const judge = (t, question, over) => signReceipt('judgement', userId, { text: textHash(text(t)), question, feedback: { structure: 80, relevance: 90, evidenceVerified: true, improvement: 'Name the tool.', strengths: ['Real detail'], notes: [], star: { situation: true, task: false, action: true, result: false }, tone: 'warm', ...over } });
    const parts = [
      { id: 'resume', label: 'Your resume', takes: 1, question: '1. A?', judgement: judge(work, '1. A?') },
      { id: 'focus', label: 'SQL', takes: 1, question: '1. B?', judgement: judge(sql, '1. B?', { structure: 20, relevance: 30, improvement: 'Practise joins.' }) },
      { id: 'yours', label: 'Your questions', takes: 1 },
    ];
    const body = { takes: [work, sql, ask], mode: 'interview', question: '1. A? 2. B? 3. C?', minutes: 60 };
    assert.equal((await save({ ...body, parts: parts.slice(1) })).json().code, 'bad_parts');
    const { id } = (await save({ ...body, parts })).json().session;
    const { session } = (await app.inject({ method: 'GET', url: `/api/sessions/${id}`, headers: auth })).json();
    assert.equal(session.minutes, 60);
    assert.deepEqual(session.sections.map((x) => [x.id, x.answers]), [['resume', 1], ['focus', 1], ['yours', 1]]);
    assert.ok(session.sections[0].score > session.sections[1].score);
    assert.equal(session.sections[2].score, null);
    // The advice for next time comes from the weakest part.
    assert.equal(session.feedback.improvement, 'Practise joins.');
    assert.ok(session.feedback.structure > 20 && session.feedback.structure < 80);

    // A judgement of other words gives that part no score, and without any the report says it was not checked.
    const again = [said(`${transcript} One more.`), said(`${transcript} Two more.`)];
    const forged = (await save({ takes: again, mode: 'interview', question: 'Q', parts: [{ ...parts[0], takes: 1 }, { ...parts[1], takes: 1 }] })).json().session;
    assert.equal(forged.feedback, null);
    for (const done of [id, forged.id]) await app.inject({ method: 'DELETE', url: `/api/sessions/${done}`, headers: auth });
  });

  test('what the camera saw is kept with the report, and never changes the score', async () => {
    const look = { runs: [[8.5, 1], [2, 0], [1.5, 2]], left: 0, right: 4.2, smiles: 1 };
    const plain = (await save({ takes: [take()] })).json().session;
    const { id, score } = (await save({ takes: [take(), take({ text: 'And one more thing I did there.' })], camera: [look, null] })).json().session;
    const alone = (await save({ takes: [take()], camera: [{ ...look, runs: [[9, 0]], smiles: 0 }] })).json().session;
    assert.equal(alone.score, plain.score);
    assert.ok(score);
    const read = async (one) => (await app.inject({ url: `/api/sessions/${one}`, headers: auth })).json().session;
    assert.deepEqual((await read(id)).camera, [look, null]);
    assert.equal((await read(plain.id)).camera, null);
    const own = (await app.inject({ url: '/api/settings/export', headers: auth })).json();
    assert.ok(JSON.stringify(own).includes('"smiles":1'), 'the download has it too');
    assert.equal((await save({ takes: [take()], camera: [null, null] })).json().code, 'bad_camera');
    // Nothing else is kept, so a guess about feelings could not slip in.
    const extra = (await save({ takes: [take()], camera: [{ ...look, mood: 'nervous' }] })).json().session;
    assert.deepEqual((await read(extra.id)).camera, [look]);
    for (const bad of [{ ...look, runs: [[1, 7]] }, { ...look, runs: [[1, 1, 1]] }, { ...look, smiles: -1 }, { ...look, runs: Array(61).fill([1, 1]) }]) {
      assert.equal((await save({ takes: [take()], camera: [bad] })).statusCode, 400);
    }
    for (const done of [id, plain.id, alone.id, extra.id]) await app.inject({ method: 'DELETE', url: `/api/sessions/${done}`, headers: auth });
  });

  test('a judgement counts only for the words and question it was made for', async () => {
    const feedback = { structure: 95, relevance: 95, evidenceVerified: true, tone: 'warm' };
    const judge = (over) => signReceipt('judgement', userId, { feedback, text: textHash(transcript), question: 'Q?', ...over });
    const kept = (await save({ takes: [take()], question: 'Q?', judgement: judge() })).json().session;
    assert.equal(kept.degraded, false);
    assert.equal(kept.fluency.parts.structure, 95);
    for (const judgement of [judge({ text: textHash('other words') }), judge({ question: 'Another?' }), 'junk']) {
      const s2 = (await save({ takes: [take()], question: 'Q?', judgement })).json().session;
      assert.equal(s2.degraded, true);
      assert.equal(s2.feedback, null);
    }
  });

  test('requires auth and a recording', async () => {
    assert.equal((await app.inject({ method: 'GET', url: '/api/sessions' })).statusCode, 401);
    const bad = await app.inject({ method: 'POST', url: '/api/sessions', headers: auth, payload: {} });
    assert.equal(bad.statusCode, 400);
  });
});
