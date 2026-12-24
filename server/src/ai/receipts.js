// Signed notes from this server to itself, carried by the browser. A saved session needs what was measured
// from the audio (pauses, speaking time) and what the model judged, and neither can be worked out again from
// the text. The signature means the browser can pass them on but cannot change them or invent them.
import { createHmac, hkdfSync, timingSafeEqual, createHash } from 'node:crypto';
import { JWT_SECRET } from '../config/env.js';

// A separate key, so a receipt can never be used as a sign-in token or the other way round.
const KEY = Buffer.from(hkdfSync('sha256', JWT_SECRET, '', 'bravely-receipts-v1', 32));
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const mac = (body) => createHmac('sha256', KEY).update(body).digest('base64url');

/** Short fingerprint of a text, so a receipt only fits the words it was made for. */
export const textHash = (text) => createHash('sha256').update(String(text)).digest('base64url').slice(0, 22);

export function signReceipt(kind, userId, data) {
  const body = Buffer.from(JSON.stringify({ kind, userId, at: Date.now(), data })).toString('base64url');
  return `${body}.${mac(body)}`;
}

/** @returns the signed data, or null when it was changed, has expired, or belongs to someone or something else. */
export function readReceipt(kind, userId, token, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const receipt = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (receipt.kind !== kind || receipt.userId !== userId || now - receipt.at > MAX_AGE_MS) return null;
  return receipt.data;
}
