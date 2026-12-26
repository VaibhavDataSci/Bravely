import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'test-secret-test-secret-test-secret-1234';
const { signReceipt, readReceipt } = await import('../src/ai/receipts.js');
const { signTake, readTakes } = await import('../src/ai/takes.js');

const DAY = 24 * 60 * 60 * 1000;

test('a receipt is only good for its owner, its kind and one day', () => {
  const token = signReceipt('take', 'u1', { text: 'hello' });
  assert.deepEqual(readReceipt('take', 'u1', token), { text: 'hello' });
  assert.equal(readReceipt('take', 'u2', token), null);
  assert.equal(readReceipt('judgement', 'u1', token), null);
  assert.equal(readReceipt('take', 'u1', token, Date.now() + DAY + 1000), null);
});

test('a receipt that was changed or invented is refused', () => {
  const [body, sig] = signReceipt('take', 'u1', { text: 'hello' }).split('.');
  const forged = Buffer.from(JSON.stringify({ kind: 'take', userId: 'u1', at: Date.now(), data: { text: 'better' } })).toString('base64url');
  for (const bad of [`${forged}.${sig}`, body, `${body}.`, `${body}.${sig}.x`, `${body}.${sig.slice(1)}`, '', null, 7]) {
    assert.equal(readReceipt('take', 'u1', bad), null, String(bad).slice(0, 20));
  }
});

test('takes are joined in order, and the same one cannot count twice', () => {
  const one = signTake('u1', { text: 'First part.', spokenSec: 10, longPauses: 1 });
  const two = signTake('u1', { text: 'Second part.', spokenSec: 5, longPauses: 2 });
  const { transcript, spokenSec, longPauses } = readTakes('u1', [one, two]);
  assert.deepEqual([transcript, spokenSec, longPauses], ['First part.\nSecond part.', 15, 3]);
  assert.equal(readTakes('u1', [one, one]), null);
  assert.equal(readTakes('u1', [one, 'nope']), null);
  // One recording without measured pauses means the total is unknown, not zero.
  assert.equal(readTakes('u1', [one, signTake('u1', { text: 'x', spokenSec: 1, longPauses: null })]).longPauses, null);
});
