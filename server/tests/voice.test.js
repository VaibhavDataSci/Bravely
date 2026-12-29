import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
let answer = { status: 200, body: { mp3: 'AAAA', cues: [9, 0, 12] } };
const asked = [];
const fake = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => { asked.push([req.url, JSON.parse(body)]); res.writeHead(answer.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(answer.body)); });
});
await new Promise((r) => { fake.listen(0, '127.0.0.1', r); });
process.env.VOICE_URL = `http://127.0.0.1:${fake.address().port}/`;

let app; let headers;
before(async () => {
  const { default: buildApp } = await import('../src/app.js');
  app = await buildApp({ logger: false, checkAccounts: false });
  await app.ready();
  headers = { authorization: `Bearer ${app.jwt.sign({ id: 'u1', role: 'user', email: 'a@b.co' })}` };
});
after(async () => { await app.close(); fake.close(); await (await import('../src/config/db.js')).closePool(); });
const say = (payload, h = headers) => app.inject({ method: 'POST', url: '/api/voice', headers: h, payload });

test('a line comes back as sound with the mouth shapes', async () => {
  const res = await say({ person: 'meera', text: 'Tell me more.' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { mp3: 'AAAA', cues: [9, 0, 12] });
  assert.deepEqual(asked.at(-1), ['/say', { person: 'meera', text: 'Tell me more.' }]);
});
test('only signed-in people, known voices and short lines', async () => {
  const before = asked.length;
  assert.equal((await say({ person: 'meera', text: 'Hi.' }, {})).statusCode, 401);
  for (const bad of [{ person: 'someone', text: 'Hi.' }, { person: 'meera', text: '   ' }, { person: 'meera', text: 'a'.repeat(601) }, { person: 'meera' }]) assert.equal((await say(bad)).statusCode, 400);
  assert.equal(asked.length, before);
});
test('a broken voice service is a clean error, so the browser can take over', async () => {
  answer = { status: 500, body: { error: 'x' } };
  assert.equal((await say({ person: 'arjun', text: 'Hi.' })).statusCode, 502);
  answer = { status: 200, body: { hello: 1 } };
  assert.equal((await say({ person: 'arjun', text: 'Hi.' })).statusCode, 502);
});
test('without VOICE_URL it says so', () => {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
    const { default: buildApp } = await import('./src/app.js'); const app = await buildApp({ logger: false, checkAccounts: false }); await app.ready();
    const res = await app.inject({ method: 'POST', url: '/api/voice', headers: { authorization: 'Bearer ' + app.jwt.sign({ id: 'u1', role: 'user', email: 'a@b.co' }) }, payload: { person: 'meera', text: 'Hi.' } });
    console.log(res.statusCode, res.json().code); process.exit(0);`], { cwd: new URL('..', import.meta.url), env: { ...process.env, VOICE_URL: '' } });
  assert.equal(out.toString().trim(), '503 no_voice');
});
