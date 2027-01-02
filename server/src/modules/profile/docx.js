// The words of a Word file. A .docx is a zip whose text is in word/document.xml, so Node's own zlib is enough.
import { inflateRawSync } from 'node:zlib';

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_ENTRY = 0x04034b50;
// A small zip can unpack to gigabytes. A resume's text never comes near this.
const MAX_XML_BYTES = 8 * 1024 * 1024;
const BODY = 'word/document.xml';

export const isZip = (buffer) => buffer.length > 22 && buffer.readUInt32LE(0) === LOCAL_ENTRY;

/** One file from the zip as text, or null when it is not there. Throws when the zip is damaged or unpacks too large. */
function unzipOne(buffer, name) {
  let end = buffer.length - 22;
  const last = Math.max(0, end - 0xffff);
  while (end >= last && buffer.readUInt32LE(end) !== END_OF_DIRECTORY) end -= 1;
  if (end < last) throw new Error('No zip directory');
  let at = buffer.readUInt32LE(end + 16);
  for (let left = buffer.readUInt16LE(end + 10); left > 0; left -= 1) {
    if (buffer.readUInt32LE(at) !== DIRECTORY_ENTRY) throw new Error('Damaged zip directory');
    const [nameLength, extraLength, commentLength] = [28, 30, 32].map((o) => buffer.readUInt16LE(at + o));
    if (buffer.toString('utf8', at + 46, at + 46 + nameLength) === name) {
      const method = buffer.readUInt16LE(at + 10);
      const size = buffer.readUInt32LE(at + 20);
      const local = buffer.readUInt32LE(at + 42);
      if (buffer.readUInt32LE(local) !== LOCAL_ENTRY) throw new Error('Damaged zip entry');
      const from = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(from, from + size);
      if (method === 0) return data.subarray(0, MAX_XML_BYTES).toString('utf8');
      if (method !== 8) throw new Error('Unknown compression');
      return inflateRawSync(data, { maxOutputLength: MAX_XML_BYTES }).toString('utf8');
    }
    at += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) => text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, named) => {
  const code = hex ? parseInt(hex, 16) : Number(dec);
  if (named) return NAMED[named] ?? all;
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

/** Every paragraph and table cell on its own line. Null when this zip is not a Word file. */
export function docxText(buffer) {
  const xml = unzipOne(buffer, BODY);
  if (xml === null) return null;
  const out = [];
  // Word writes text boxes twice, once for old versions. Deleted words are in w:delText, which is not read.
  let skip = 0;
  for (const [, tag, text] of xml.matchAll(/<(\/?[\w:]+)(?:\s[^<>]*)?\/?>([^<]*)/g)) {
    if (tag === 'mc:Fallback') skip += 1;
    else if (tag === '/mc:Fallback') skip -= 1;
    else if (skip > 0) continue;
    else if (tag === 'w:t') out.push(decode(text));
    else if (tag === 'w:tab') out.push('\t');
    else if (tag === '/w:p' || tag === 'w:br') out.push('\n');
  }
  return out.join('').replace(/\n{3,}/g, '\n\n');
}
