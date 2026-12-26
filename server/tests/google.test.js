import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SignJWT, UnsecuredJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.SMTP_URL = '';
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';

const { POSTGRES_URL } = await import('../src/config/env.js');
const { setGoogleKeys } = await import('../src/modules/auth/google.js');

const real = await generateKeyPair('RS256');
const forger = await generateKeyPair('RS256');
setGoogleKeys(createLocalJWKSet({ keys: [{ ...await exportJWK(real.publicKey), kid: 'k1', alg: 'RS256' }] }));

const run = randomUUID();
const address = (tag) => `g-${tag}-${run}@example.com`;
const now = () => Math.floor(Date.now() / 1000);

function google(sub, email, { claims = {}, iat = now(), exp = iat + 3600, aud = process.env.GOOGLE_CLIENT_ID, iss = 'https://accounts.google.com', key = real.privateKey, alg = 'RS256' } = {}) {
  return new SignJWT({ email, email_verified: true, name: 'Gita Rao', ...claims })
    .setProtectedHeader({ alg, kid: 'k1' })
    .setSubject(`${sub}-${run}`).setAudience(aud).setIssuer(iss).setIssuedAt(iat).setExpirationTime(exp)
    .sign(key);
}

describe('Google sign-in and account changes', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, () => {
  let app;
  let db;
  let ip = 0;

  // Each call comes from its own address so the rate limits do not interfere.
  const call = (method, url, payload, token) => app.inject({
    method, url, payload,
    remoteAddress: `10.0.${(ip += 1) >> 8}.${ip & 255}`,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  const signIn = async (credential) => call('POST', '/api/auth/google', { credential });
  const signUp = async (email, password = 'password123') =>
    (await call('POST', '/api/auth/signup', { email, name: 'Pass Person', password })).json();

  const assertPublic = (user) => {
    for (const key of ['passwordHash', 'googleId', 'text']) assert.ok(!(key in user), `${key} leaked`);
    for (const key of ['hasPassword', 'hasGoogle', 'buddy']) assert.ok(key in user, `${key} missing`);
  };

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    db = await import('../src/config/db.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  after(async () => {
    await db.query('DELETE FROM users WHERE email LIKE $1', [`%${run}@example.com`]);
    await app.close();
    await db.closePool();
  });

  test('config publishes the client id without a session', async () => {
    const res = await call('GET', '/api/auth/config');
    assert.deepEqual(res.json(), { googleClientId: process.env.GOOGLE_CLIENT_ID, passwordReset: false });
  });

  test('a new verified address creates a passwordless account, and signing in again finds it', async () => {
    const first = await signIn(await google('new', address('NEW')));
    assert.equal(first.statusCode, 201);
    const { user, token } = first.json();
    assertPublic(user);
    assert.equal(user.email, address('new').toLowerCase());
    assert.equal(user.hasPassword, false);
    assert.equal(user.hasGoogle, true);
    assert.equal(app.jwt.verify(token).id, user.id);

    // Matching is on the Google id, so a changed address or the other issuer spelling still finds it.
    const again = await signIn(await google('new', address('changed'), { iss: 'accounts.google.com' }));
    assert.equal(again.statusCode, 200);
    assert.equal(again.json().user.id, user.id);

    const me = await call('GET', '/api/auth/me', undefined, token);
    assertPublic(me.json().user);
    const login = await call('POST', '/api/auth/login', { email: user.email, password: 'password123' });
    assert.equal(login.statusCode, 401);
  });

  test('two first sign-ins at once make one account', async () => {
    const credential = await google('race', address('race'));
    const both = await Promise.all([signIn(credential), signIn(credential)]);
    assert.ok(both.every((r) => r.statusCode === 200 || r.statusCode === 201), both.map((r) => r.body).join());
    assert.equal(both[0].json().user.id, both[1].json().user.id);
  });

  test('forged, expired and misdirected tokens are refused, never with 401', async () => {
    const email = address('hostile');
    const hs = await new SignJWT({ email, email_verified: true })
      .setProtectedHeader({ alg: 'HS256', kid: 'k1' }).setSubject('x').setAudience(process.env.GOOGLE_CLIENT_ID)
      .setIssuer('accounts.google.com').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode('k'.repeat(40)));
    const none = new UnsecuredJWT({ email, email_verified: true }).setSubject('x').setAudience(process.env.GOOGLE_CLIENT_ID)
      .setIssuer('accounts.google.com').setIssuedAt().setExpirationTime('1h').encode();
    const noExpiry = await new SignJWT({ email, email_verified: true }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setSubject('x').setAudience(process.env.GOOGLE_CLIENT_ID).setIssuer('accounts.google.com').setIssuedAt().sign(real.privateKey);
    const bad = {
      audience: await google('h', email, { aud: 'someone-else' }),
      issuer: await google('h', email, { iss: 'https://evil.example' }),
      expired: await google('h', email, { iat: now() - 7200 }),
      signature: await google('h', email, { key: forger.privateKey }),
      hs256: hs,
      none,
      noExpiry,
      garbage: 'not.a.token',
    };
    for (const [why, credential] of Object.entries(bad)) {
      const res = await signIn(credential);
      assert.equal(res.statusCode, 400, why);
      assert.equal(res.json().code, 'invalid_google_token', why);
    }
    const unverified = await signIn(await google('h', email, { claims: { email_verified: false } }));
    assert.equal(unverified.statusCode, 400);
    assert.equal(unverified.json().code, 'email_unverified');
    const { rows } = await db.query('SELECT 1 FROM users WHERE email = $1', [email]);
    assert.equal(rows.length, 0);
  });

  test('a pre-registered address is never linked automatically', async () => {
    const email = address('victim');
    await signUp(email.toUpperCase());
    const res = await signIn(await google('victim', email));
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().code, 'link_required');
    assert.ok(!('token' in res.json()));
    const { rows: [row] } = await db.query('SELECT "googleId" FROM users WHERE email = $1', [email]);
    assert.equal(row.googleId, null);
  });

  test('linking needs the password, and a Google account links to one user only', async () => {
    const email = address('link');
    const { token } = await signUp(email);
    const credential = await google('link', address('link-google'));

    const wrong = await call('POST', '/api/settings/google', { credential, password: 'wrong-password' }, token);
    assert.equal(wrong.statusCode, 400);
    assert.equal(wrong.json().code, 'wrong_password');
    const forged = await call('POST', '/api/settings/google', { credential: 'a.b.c', password: 'password123' }, token);
    assert.equal(forged.statusCode, 400);

    const ok = await call('POST', '/api/settings/google', { credential, password: 'password123' }, token);
    assert.equal(ok.statusCode, 200);
    assertPublic(ok.json().user);
    assert.equal(ok.json().user.hasGoogle, true);
    assert.equal((await signIn(credential)).json().user.id, ok.json().user.id);

    const other = await signUp(address('other'));
    const taken = await call('POST', '/api/settings/google', { credential, password: 'password123' }, other.token);
    assert.equal(taken.statusCode, 409);
    assert.equal(taken.json().code, 'google_in_use');
  });

  test('email change needs proof, follows the signup rules and returns a new token', async () => {
    const taken = address('taken');
    await signUp(taken);
    const { token } = await signUp(address('mover'));
    const change = (payload) => call('POST', '/api/settings/email', payload, token);

    assert.equal((await change({ email: address('moved') })).statusCode, 400);
    const wrong = await change({ email: address('moved'), currentPassword: 'nope-nope' });
    assert.equal(wrong.statusCode, 400);
    assert.equal(wrong.json().code, 'wrong_password');
    assert.ok((await change({ email: 'nope', currentPassword: 'password123' })).json().fields.email);
    const dup = await change({ email: taken.toUpperCase(), currentPassword: 'password123' });
    assert.equal(dup.statusCode, 409);
    assert.ok(dup.json().fields.email);
    // Not linked, so a genuine Google credential proves nothing about this account.
    const stranger = await change({ email: address('moved'), credential: await google('stranger', address('s')) });
    assert.equal(stranger.json().code, 'wrong_google_account');

    const ok = await change({ email: `  ${address('MOVED')} `, currentPassword: 'password123' });
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.json().user.email, address('moved').toLowerCase());
    assert.equal(app.jwt.verify(ok.json().token).email, address('moved').toLowerCase());
    assertPublic(ok.json().user);
  });

  test('a Google-only account can set a first password, change email and be deleted, with fresh proof', async () => {
    const email = address('only');
    const { token } = (await signIn(await google('only', email))).json();
    const fresh = await google('only', email);
    const stale = await google('only', email, { iat: now() - 600 });
    const someoneElse = await google('else', address('else'));

    for (const [credential, code] of [[stale, 'stale_google_token'], [someoneElse, 'wrong_google_account'], ['a.b.c', 'invalid_google_token']]) {
      for (const res of [
        await call('POST', '/api/settings/password', { credential, newPassword: 'newpassword1' }, token),
        await call('POST', '/api/settings/email', { credential, email: address('only2') }, token),
        await call('DELETE', '/api/settings/account', { credential }, token),
      ]) {
        assert.equal(res.statusCode, 400);
        assert.equal(res.json().code, code);
      }
    }
    const noPassword = await call('DELETE', '/api/settings/account', { password: 'anything-at-all' }, token);
    assert.equal(noPassword.statusCode, 400);

    const moved = await call('POST', '/api/settings/email', { credential: fresh, email: address('only2') }, token);
    assert.equal(moved.statusCode, 200);
    const set = await call('POST', '/api/settings/password', { credential: fresh, newPassword: 'newpassword1' }, token);
    assert.equal(set.statusCode, 200);
    const login = await call('POST', '/api/auth/login', { email: address('only2'), password: 'newpassword1' });
    assert.equal(login.json().user.hasPassword, true);

    const gone = await call('DELETE', '/api/settings/account', { credential: fresh }, login.json().token);
    assert.equal(gone.statusCode, 200);
    assert.equal((await call('GET', '/api/auth/me', undefined, login.json().token)).statusCode, 401);
  });
});
