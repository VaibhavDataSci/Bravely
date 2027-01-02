// A take is one recorded answer as this server heard it: its words and what was measured in the audio.
import { randomUUID } from 'node:crypto';
import { signReceipt, readReceipt } from './receipts.js';

export const TAKES_SCHEMA = { type: 'array', minItems: 1, maxItems: 150, items: { type: 'string', maxLength: 60000 } };
/** All questions of a session as one numbered text. A 90 minute interview has many. */
export const MAX_QUESTION = 24000;
export const BAD_TAKE = { error: 'That recording has expired. Please record your answer again.', code: 'bad_take' };

export const signTake = (userId, { text, spokenSec, longPauses }) =>
  signReceipt('take', userId, { id: randomUUID(), text, spokenSec, longPauses });

/** Joins one or more takes in the order given. Returns null if any is not genuine or appears twice. */
export function readTakes(userId, tokens) {
  const takes = tokens.map((t) => readReceipt('take', userId, t));
  if (takes.some((t) => !t)) return null;
  const ids = takes.map((t) => t.id);
  if (new Set(ids).size !== ids.length) return null;
  return {
    ids,
    // One line for each recording, so the report can show every answer under its question.
    transcript: takes.map((t) => t.text.replace(/\s+/g, ' ').trim()).join('\n'),
    spokenSec: takes.reduce((s, t) => s + t.spokenSec, 0),
    longPauses: takes.some((t) => t.longPauses == null) ? null : takes.reduce((s, t) => s + t.longPauses, 0),
  };
}
