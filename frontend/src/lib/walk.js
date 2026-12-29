// The landing page's walk through the room. Scrolling is measured in screens from the top of the walk.
const PATH = [[0.08, 0], [1.6, 0.575], [2.9, 0.61], [4.1, 1]];
const CUES = [1.45, 1.8, 2.15, 2.5];
/** The words are gone before the camera looks down. */
export const LEAVE = 2.95;

/** Where the camera is, from 0 at the door to 1 with the paper filling the picture. */
export function frameAt(screens) {
  if (screens <= PATH[0][0]) return 0;
  for (let i = 1; i < PATH.length; i += 1) {
    const [a, from] = PATH[i - 1];
    const [b, to] = PATH[i];
    if (screens <= b) return from + ((to - from) * (screens - a)) / (b - a);
  }
  return 1;
}

/** How many of the spoken lines have been reached. */
export const stepAt = (screens) => CUES.filter((c) => screens >= c).length;

/** The picture closest to the wanted one among those that are there. */
export function nearest(pictures, want) {
  let best = null;
  for (const i of pictures.keys()) if (best === null || Math.abs(i - want) < Math.abs(best - want)) best = i;
  return best;
}

/** Unpacks the pictures as they arrive. The file holds a header and then every picture, coarse steps first. */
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
