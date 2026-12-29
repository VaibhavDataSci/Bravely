// The landing page's walk through the room. Scrolling is measured in screens from the top of the walk.
const WALK = [0.04, 1.05];  // from the door to your chair
const DOWN = [1.95, 2.9];   // from your chair down to the paper
const CUES = [0.7, 0.92, 1.14, 1.36];
/** The words are gone before the camera looks down. */
export const LEAVE = 2;
/** Where the chair is on the way, until the pictures have said so themselves. */
export const SEAT = [0.41, 0.42];

// Softer at both ends, but never so soft that scrolling seems to do nothing.
const part = (s, [from, to]) => Math.max(0, Math.min(1, (s - from) / (to - from)));
const soft = (u) => u * 0.5 + u * u * (3 - 2 * u) * 0.5;

/** Where the camera is: 0 at the door, 1 with the paper filling the picture. Equal steps move the view equally far. */
export function placeAt(screens, [sit, stand] = SEAT) {
  if (screens <= WALK[1]) return sit * soft(part(screens, WALK));
  if (screens <= DOWN[0]) return sit + (stand - sit) * part(screens, [WALK[1], DOWN[0]]);
  return stand + (1 - stand) * soft(part(screens, DOWN));
}

/** How many of the spoken lines have been reached. */
export const stepAt = (screens) => CUES.filter((c) => screens >= c).length;

/** The camera has weight: it follows without overshooting, and takes the same time on a 60 and a 144 Hz screen. */
export function follow(at, speed, goal, seconds, rate = 12) {
  const off = at - goal;
  const push = (speed + rate * off) * seconds;
  const left = Math.exp(-rate * seconds);
  return [goal + (off + push) * left, (speed - rate * push) * left];
}

/** The pictures on either side of a place, among those that are ready, and how far it is from one to the other. */
export function around(places, ready, at) {
  let lo = -1;
  let hi = -1;
  for (const i of ready) {
    if (places[i] <= at && (lo < 0 || i > lo)) lo = i;
    if (places[i] > at && (hi < 0 || i < hi)) hi = i;
  }
  if (lo < 0 && hi < 0) return null;
  if (lo < 0 || hi < 0) return { lo: Math.max(lo, hi), hi: Math.max(lo, hi), part: 0 };
  return { lo, hi, part: (at - places[lo]) / (places[hi] - places[lo]) };
}

/** How everything in the picture moves from one picture to a later one: x and y for each cell of a coarse grid, in pixels. */
export function movement({ moves, scale, cells }, lo, hi) {
  const sum = new Float32Array(cells * 2);
  for (let p = lo; p < hi; p += 1) for (let c = 0; c < sum.length; c += 1) sum[c] += moves[p * sum.length + c] * scale[p];
  return sum;
}

/** Unpacks the pictures as they arrive. The file holds a header and then every picture, coarse steps first. Number -1 is the movement between them. */
export async function readWalk(reader, { onHead, onPicture }) {
  let held = new Uint8Array(0);
  let done = false;
  const take = async (n) => {
    if (held.length < n) {
      const parts = [held];
      let size = held.length;
      while (size < n && !done) {
        const next = await reader.read();
        done = next.done;
        if (next.value) { parts.push(next.value); size += next.value.length; }
      }
      if (size < n) throw new Error('The walk ended early');
      held = new Uint8Array(size);
      let at = 0;
      for (const p of parts) { held.set(p, at); at += p.length; }
    }
    const out = held.slice(0, n);
    held = held.subarray(n);
    return out;
  };
  const size = new DataView((await take(4)).buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(await take(size)));
  onHead(head);
  for (const [i, bytes] of head.order) onPicture(i, await take(bytes));
}
