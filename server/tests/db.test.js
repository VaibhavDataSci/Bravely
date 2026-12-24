import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret-1234';
const { POSTGRES_URL } = await import('../src/config/env.js');
const db = await import('../src/config/db.js');
after(() => db.closePool());

test('the server survives a lost database connection and reconnects', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, async (t) => {
  const lost = t.mock.method(console, 'error', () => {});
  const { rows: [{ pid }] } = await db.query('SELECT pg_backend_pid() AS pid');
  const other = new pg.Client(POSTGRES_URL);
  await other.connect();
  await other.query('SELECT pg_terminate_backend($1)', [pid]);
  await other.end();
  for (let i = 0; i < 100 && !lost.mock.callCount(); i += 1) await new Promise((done) => setTimeout(done, 20));
  assert.match(lost.mock.calls[0].arguments[0], /database connection was lost/);
  assert.notEqual((await db.query('SELECT pg_backend_pid() AS pid')).rows[0].pid, pid);
});
