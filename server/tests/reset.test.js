import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.APP_URL = 'https://bravely.example/';
process.env.SMTP_URL = '';

const { POSTGRES_URL } = await import('../src/config/env.js');

describe('password reset', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, () => {
  let app; let query; let setTransport;
  const ids = [];
  let inbox = [];

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    ({ query } = await import('../src/config/db.js'));
    ({ setTransport } = await import('../src/config/mail.js'));
    app = await buildApp({ logger: false });
    await app.ready();
  });
  beforeEach(() => {
    inbox = [];
    setTransport({ sendMail: async (mail) => { inbox.push(mail); } });
  });
  after(async () => {
    await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [ids]);
    await app.close();
    const { closePool } = await import('../src/config/db.js');
    await closePool();
  });

  const post = (url, payload, headers) => app.inject({ method: 'POST', url: `/api${url}`, payload, headers });
  const bearer = (token) => ({ authorization: `Bearer ${token}` });
  const person = async () => {
    const email = `Reset-${randomUUID()}@Example.com`;
    const { user, token } = (await post('/auth/signup', { email, name: 'Asha Rao', password: 'password123' })).json();
    ids.push(user.id);
    return { id: user.id, email: user.email, headers: bearer(token), old: bearer(app.jwt.sign({ id: user.id, role: 'user', email, iat: Math.floor(Date.now() / 1000) - 60 })) };
  };
  const mail = async (n = 1) => {
    for (let i = 0; i < 100 && inbox.length < n; i += 1) await new Promise((r) => setTimeout(r, 20));
    assert.equal(inbox.length, n);
    return inbox[n - 1];
  };
  const ask = async (email) => {
    const before = inbox.length;
    assert.equal((await post('/auth/forgot', { email })).statusCode, 200);
    return (await mail(before + 1)).text.match(/https:\/\/bravely\.example\/auth\/reset#([\w-]{43})/)[1];
  };

  test('is off until a mail service is set', async () => {
    setTransport(undefined);
    assert.equal((await app.inject({ url: '/api/auth/config' })).json().passwordReset, false);
    assert.equal((await post('/auth/forgot', { email: 'a@example.com' })).json().code, 'mail_off');
  });

  test('a link sets a new password once, signs in, and signs every older device out', async () => {
    const p = await person();
    const token = await ask(p.email.toUpperCase());
    assert.equal(inbox[0].to.address, p.email);
    assert.equal((await query('SELECT 1 FROM password_resets WHERE "tokenHash" = $1', [token])).rowCount, 0, 'only a hash is kept');

    const short = await post('/auth/reset', { token, password: 'short' });
    assert.ok(short.json().fields.password);

    const done = await post('/auth/reset', { token, password: 'password456' });
    assert.equal(done.statusCode, 200);
    assert.equal(done.json().user.passwordHash, undefined);
    assert.equal(done.json().user.unlinked, undefined);
    assert.equal((await app.inject({ url: '/api/auth/me', headers: bearer(done.json().token) })).statusCode, 200);
    assert.equal((await app.inject({ url: '/api/auth/me', headers: p.old })).statusCode, 401);
    assert.match((await mail(2)).subject, /was changed/);

    assert.equal((await post('/auth/reset', { token, password: 'password789' })).json().code, 'reset_expired');
    assert.equal((await post('/auth/login', { email: p.email, password: 'password123' })).statusCode, 401);
    assert.equal((await post('/auth/login', { email: p.email, password: 'password456' })).statusCode, 200);
  });

  test('two uses of one link at the same moment set one password', async () => {
    const token = await ask((await person()).email);
    const codes = (await Promise.all(['password-a', 'password-b'].map((password) => post('/auth/reset', { token, password })))).map((r) => r.statusCode);
    assert.deepEqual(codes.sort(), [200, 400]);
  });

  test('an unknown address gets the same answer and no email', async () => {
    const p = await person();
    const known = await post('/auth/forgot', { email: p.email });
    const unknown = await post('/auth/forgot', { email: `nobody-${randomUUID()}@example.com` });
    assert.deepEqual([unknown.statusCode, unknown.json()], [known.statusCode, known.json()]);
    await mail(1);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(inbox.length, 1);
  });

  test('a link dies with time, a new password, a new address, or a newer reset', async () => {
    const p = await person();
    const dead = async (token) => assert.equal((await post('/auth/reset', { token, password: 'password456' })).json().code, 'reset_expired');

    const late = await ask(p.email);
    await query(`UPDATE password_resets SET "expiresAt" = now() - interval '1 second' WHERE "userId" = $1`, [p.id]);
    await dead(late);

    const moved = await ask(p.email);
    assert.equal((await post('/settings/email', { email: `new-${randomUUID()}@example.com`, currentPassword: 'password123' }, p.headers)).statusCode, 200);
    await dead(moved);

    const { rows: [{ email }] } = await query('SELECT email FROM users WHERE id = $1', [p.id]);
    const [first, second] = [await ask(email), await ask(email)];
    assert.equal((await post('/auth/reset', { token: second, password: 'password456' })).statusCode, 200);
    await dead(first);

    const { token } = (await post('/auth/login', { email, password: 'password456' })).json();
    const sent = inbox.length;
    const link = await ask(email);
    assert.equal((await post('/settings/password', { currentPassword: 'password456', newPassword: 'password789' }, bearer(token))).statusCode, 200);
    await mail(sent + 2);
    await dead(link);
  });

  test('a Google link made on a password account goes, a Google-only account keeps its own', async () => {
    const linked = await person();
    const only = await person();
    await query('UPDATE users SET "googleId" = $2 WHERE id = $1', [linked.id, `g-${randomUUID()}`]);
    await query('UPDATE users SET "googleId" = $2, "passwordHash" = NULL WHERE id = $1', [only.id, `g-${randomUUID()}`]);
    const reset = async (p) => (await post('/auth/reset', { token: await ask(p.email), password: 'password456' })).json().user;
    assert.equal((await reset(linked)).hasGoogle, false);
    assert.match((await mail(2)).text, /Google sign-in was unlinked/);
    assert.equal((await reset(only)).hasGoogle, true);
  });

  test('one address gets five links an hour', async () => {
    const email = `many-${randomUUID()}@example.com`;
    const codes = [];
    for (let i = 0; i < 6; i += 1) codes.push((await post('/auth/forgot', { email })).statusCode);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
  });

  test('a failing mail service never breaks the answer', async () => {
    const p = await person();
    setTransport({ sendMail: async () => { throw new Error('down'); } });
    assert.equal((await post('/auth/forgot', { email: p.email })).statusCode, 200);
  });
});
