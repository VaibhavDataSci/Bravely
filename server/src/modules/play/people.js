// What other people may see: a first name, a buddy and game numbers. Never an email, a surname or what was said.
export const BUDDIES = ['rex', 'vira', 'leo', 'neel'];

export function publicName(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0];
  return !first || first.includes('@') ? 'Player' : first.slice(0, 20);
}

export const person = (u) => ({ name: publicName(u.name), buddy: u.buddy });

// No look-alike characters (0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_RE = new RegExp(`^[${ALPHABET}]{8}$`);
export function newFriendCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}
