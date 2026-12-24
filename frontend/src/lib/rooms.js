// Private room codes: 3 groups of 4 from an alphabet without look-alike characters (no 0/O, 1/I/L).
// The server accepts any /^[\w-]{1,64}$/ id, so codes need no registration step.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_RE = /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;

export function newRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return [0, 4, 8].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

/** Formats typed input as XXXX-XXXX-XXXX while the user types. */
export const normaliseRoomCode = (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-').slice(0, 14);
