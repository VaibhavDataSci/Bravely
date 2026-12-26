import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.GROQ_API_KEY = 'test-key';
process.env.AI_DAILY_LIMIT = '3';

const { POSTGRES_URL } = await import('../src/config/env.js');

describe('account safety', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, () => {
  let app;
  let query;
  let signTake;
  const ids = [];
  const words = Array.from({ length: 60 }, (_, i) => ['project', 'team', 'delivered', 'because', 'planned', 'result'][i % 6]).join(' ');

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    ({ query } = await import('../src/config/db.js'));
    ({ signTake } = await import('../src/ai/takes.js'));
    app = await buildApp({ logger: false });
    await app.ready();
  });
  after(async () => {
    await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [ids]);
    await app.close();
    const { closePool } = await import('../src/config/db.js');
    await closePool();
  });

  const bearer = (token) => ({ authorization: `Bearer ${token}` });
  const person = async (name = 'Asha Rao') => {
    const { user, token } = (await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: `account-${randomUUID()}@example.com`, name, password: 'password123' } })).json();
    ids.push(user.id);
    // A second device that signed in a minute ago.
    const older = app.jwt.sign({ id: user.id, role: 'user', email: user.email, iat: Math.floor(Date.now() / 1000) - 60 });
    return { id: user.id, headers: bearer(token), older: bearer(older) };
  };
  const me = async (headers) => (await app.inject({ url: '/api/auth/me', headers })).statusCode;

  test('a new password signs every other device out, and this one stays in', async () => {
    const p = await person();
    assert.equal(await me(p.older), 200);
    const res = await app.inject({ method: 'POST', url: '/api/settings/password', headers: p.headers, payload: { currentPassword: 'password123', newPassword: 'password456' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.passwordHash, undefined);
    assert.equal(await me(p.older), 401);
    assert.equal(await me(bearer(res.json().token)), 200);
  });

  test('other devices can be signed out without a new password', async () => {
    const p = await person();
    const res = await app.inject({ method: 'POST', url: '/api/settings/sign-out-others', headers: p.headers });
    assert.equal(await me(bearer(res.json().token)), 200);
    const refused = await app.inject({ url: '/api/dashboard/summary', headers: p.older });
    assert.equal(refused.statusCode, 401);
    assert.equal(refused.json().code, 'token_expired');
  });

  test('a deleted account cannot use its old token anywhere', async () => {
    const p = await person();
    await app.inject({ method: 'DELETE', url: '/api/settings/account', headers: p.headers, payload: { password: 'password123' } });
    for (const url of ['/api/auth/me', '/api/dashboard/summary', '/api/ai/status', '/api/peers/online']) {
      assert.equal((await app.inject({ url, headers: p.headers })).statusCode, 401, url);
    }
  });

  test('the AI allowance runs out for one person only, and comes back the next day', async () => {
    const [a, b] = [await person(), await person()];
    // Too short to reach the AI, so nothing leaves the test.
    const ask = (who) => app.inject({ method: 'POST', url: '/api/ai/evaluate', headers: who.headers, payload: { transcript: 'Too short.' } });
    for (let i = 0; i < 3; i += 1) assert.equal((await ask(a)).statusCode, 200);
    const spent = await ask(a);
    assert.equal(spent.statusCode, 429);
    assert.equal(spent.json().code, 'ai_daily_limit');
    assert.equal((await ask(b)).statusCode, 200);
    await query('UPDATE ai_use SET day = day - 1 WHERE "userId" = $1', [a.id]);
    assert.equal((await ask(a)).statusCode, 200);
  });

  test('one session can be deleted by its owner, keeps its XP and cannot be earned twice', async () => {
    const [a, b] = [await person(), await person()];
    const take = signTake(a.id, { text: words, spokenSec: 60, longPauses: 0 });
    const save = () => app.inject({ method: 'POST', url: '/api/sessions', headers: a.headers, payload: { takes: [take] } });
    const { session, progress } = (await save()).json();
    const remove = (who) => app.inject({ method: 'DELETE', url: `/api/sessions/${session.id}`, headers: who.headers });
    assert.equal((await remove(b)).statusCode, 404);
    assert.equal((await remove(a)).statusCode, 200);
    assert.equal((await remove(a)).statusCode, 404);
    const dash = (await app.inject({ url: '/api/dashboard/summary', headers: a.headers })).json();
    assert.deepEqual([dash.totals.sessions, dash.progress.xp, dash.progress.streak], [0, progress.xp, 1]);
    assert.equal((await save()).statusCode, 409);
  });

  test('the download holds everything about the person and nothing secret', async () => {
    const [a, b] = [await person('Only Me'), await person('Someone Else')];
    await app.inject({ method: 'POST', url: '/api/sessions', headers: a.headers, payload: { takes: [signTake(a.id, { text: words, spokenSec: 60, longPauses: 0 })] } });
    const res = await app.inject({ url: '/api/settings/export', headers: a.headers });
    assert.equal(res.headers['cache-control'], 'no-store');
    const data = res.json();
    assert.deepEqual([data.account.name, data.sessions[0].transcript, data.xp.length, data.resume], ['Only Me', words, 1, null]);
    for (const secret of ['passwordHash', '$2b$', 'googleId', b.id, 'Someone Else']) assert.ok(!res.body.includes(secret), secret);
  });

  test('a block can be seen and lifted by the person who made it, without showing a user id', async () => {
    const [a, b] = [await person(), await person('Ravi Kumar')];
    await query('INSERT INTO blocks (blocker, blocked) VALUES ($1, $2)', [a.id, b.id]);
    const list = await app.inject({ url: '/api/peers/blocks', headers: a.headers });
    const [block] = list.json().blocks;
    assert.equal(block.name, 'Ravi');
    assert.ok(!list.body.includes(b.id));
    assert.deepEqual((await app.inject({ url: '/api/peers/blocks', headers: b.headers })).json().blocks, []);
    const lift = (who) => app.inject({ method: 'DELETE', url: `/api/peers/blocks/${block.key}`, headers: who.headers });
    assert.equal((await lift(b)).statusCode, 404);
    assert.equal((await lift(a)).statusCode, 200);
    assert.equal((await lift(a)).statusCode, 404);
  });
});
