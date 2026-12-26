import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';

let app;
before(async () => {
  const { default: buildApp } = await import('../src/app.js');
  app = await buildApp({ logger: false, checkAccounts: false });
  await app.ready();
});
after(async () => { await app.close(); });

const as = (id) => ({ authorization: `Bearer ${app.jwt.sign({ id, role: 'user', email: `${id}@example.com` })}` });

test('people on one network each get their own allowance', async () => {
  const ask = (headers) => app.inject({ url: '/api/ai/status', headers });
  const busy = as('busy');
  for (let i = 0; i < 100; i += 1) assert.equal((await ask(busy)).statusCode, 200);
  assert.equal((await ask(busy)).statusCode, 429);
  assert.equal((await ask(as('classmate'))).statusCode, 200);
});

test('a made-up token does not buy a new allowance', async () => {
  const ask = (i) => app.inject({ url: '/health', headers: { authorization: `Bearer made.up.${i}` }, remoteAddress: '10.9.9.9' });
  for (let i = 0; i < 100; i += 1) assert.equal((await ask(i)).statusCode, 200);
  assert.equal((await ask(100)).statusCode, 429);
});

test('guessing one password is stopped while others on the network can still sign in', async () => {
  // A password over 72 bytes is refused before the database is asked, which keeps this test free of one.
  const login = (email) => app.inject({ method: 'POST', url: '/api/auth/login', remoteAddress: '10.9.9.8', payload: { email, password: 'x'.repeat(80) } });
  for (let i = 0; i < 10; i += 1) assert.notEqual((await login('target@example.com')).statusCode, 429);
  const stopped = await login(' Target@Example.com ');
  assert.equal(stopped.statusCode, 429);
  assert.ok(Number(stopped.headers['retry-after']) > 0);
  assert.notEqual((await login('classmate@example.com')).statusCode, 429);
});
