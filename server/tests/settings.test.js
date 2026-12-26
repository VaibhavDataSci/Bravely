import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';

const { POSTGRES_URL } = await import('../src/config/env.js');

describe('settings API', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, () => {
  let app;
  let auth;
  const email = `settings-${randomUUID()}@example.com`;

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
    await app.ready();
    const res = await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email, name: 'Old Name', password: 'password123' } });
    auth = { authorization: `Bearer ${res.json().token}` };
  });

  after(async () => {
    const db = await import('../src/config/db.js');
    await db.query('DELETE FROM users WHERE lower(email) = lower($1)', [email]);
    await app.close();
    await db.closePool();
  });

  test('preferences keep earlier answers and refuse unknown ones', async () => {
    const send = (payload) => app.inject({ method: 'PATCH', url: '/api/settings/preferences', headers: auth, payload });
    assert.equal((await send({ goal: 'interviews', dailyMinutes: 15 })).statusCode, 200);
    const seen = await send({ introSeen: true });
    const { goal, dailyMinutes, introSeen } = seen.json().user.preferences;
    assert.deepEqual([goal, dailyMinutes, introSeen], ['interviews', 15, true]);
    assert.equal(seen.json().user.passwordHash, undefined);
    const me = (await app.inject({ url: '/api/auth/me', headers: auth })).json();
    assert.equal(me.user.preferences.introSeen, true);
    for (const bad of [{}, { goal: 'fame' }, { dailyMinutes: 7 }, { introSeen: 'maybe' }]) assert.equal((await send(bad)).statusCode, 400);
    assert.equal((await app.inject({ method: 'PATCH', url: '/api/settings/preferences', payload: { introSeen: true } })).statusCode, 401);
  });

  test('updates the display name and rejects a blank one', async () => {
    const ok = await app.inject({ method: 'PATCH', url: '/api/settings/profile', headers: auth, payload: { name: '  New Name  ' } });
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.json().user.name, 'New Name');
    const blank = await app.inject({ method: 'PATCH', url: '/api/settings/profile', headers: auth, payload: { name: '   ' } });
    assert.equal(blank.statusCode, 400);
  });

  test('changing the password needs the current one, then the new one works for login', async () => {
    const wrong = await app.inject({ method: 'POST', url: '/api/settings/password', headers: auth, payload: { currentPassword: 'nope-nope', newPassword: 'newpassword1' } });
    assert.equal(wrong.statusCode, 400);
    assert.equal(wrong.json().code, 'wrong_password');

    const short = await app.inject({ method: 'POST', url: '/api/settings/password', headers: auth, payload: { currentPassword: 'password123', newPassword: 'short' } });
    assert.equal(short.statusCode, 400);

    const ok = await app.inject({ method: 'POST', url: '/api/settings/password', headers: auth, payload: { currentPassword: 'password123', newPassword: 'newpassword1' } });
    assert.equal(ok.statusCode, 200);
    // The old sign-in stops working once the second it was made in has passed. This device carries on with the new one.
    await new Promise((done) => setTimeout(done, 1100));
    const later = await app.inject({ method: 'POST', url: '/api/settings/sign-out-others', headers: { authorization: `Bearer ${ok.json().token}` } });
    assert.equal(later.statusCode, 200);
    assert.equal((await app.inject({ url: '/api/auth/me', headers: auth })).statusCode, 401);
    auth = { authorization: `Bearer ${later.json().token}` };
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: 'newpassword1' } });
    assert.equal(login.statusCode, 200);
  });

  test('deleting the account needs the password and removes the user', async () => {
    const wrong = await app.inject({ method: 'DELETE', url: '/api/settings/account', headers: auth, payload: { password: 'password123' } });
    assert.equal(wrong.statusCode, 400);
    const ok = await app.inject({ method: 'DELETE', url: '/api/settings/account', headers: auth, payload: { password: 'newpassword1' } });
    assert.equal(ok.statusCode, 200);
    // The token is still signed, but the account is gone, so the session is no longer valid.
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: auth });
    assert.equal(me.statusCode, 401);
  });

  test('all settings routes require authentication', async () => {
    const res = await app.inject({ method: 'PATCH', url: '/api/settings/profile', payload: { name: 'x' } });
    assert.equal(res.statusCode, 401);
  });
});
