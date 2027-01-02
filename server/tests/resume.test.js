import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDeflate, deflateRawSync } from 'node:zlib';
import { once } from 'node:events';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';

const { POSTGRES_URL } = await import('../src/config/env.js');
const { findSkills, resumeSummary } = await import('../src/modules/profile/resume.js');

// A small valid PDF written by hand: catalog, pages, one page per entry and a shared font.
// With flate set, each page is already compressed.
function pdf(pages, { flate = false } = {}) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  for (const content of pages) {
    const data = Buffer.from(content, 'latin1');
    objects.push(Buffer.concat([Buffer.from(`<< /Length ${data.length}${flate ? ' /Filter /FlateDecode' : ''} >>\nstream\n`), data, Buffer.from('\nendstream')]));
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length} 0 R >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  const parts = [Buffer.from('%PDF-1.4\n')];
  const offsets = [];
  let length = parts[0].length;
  objects.forEach((body, i) => {
    offsets.push(length);
    const part = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(body), Buffer.from('\nendobj\n')]);
    parts.push(part);
    length += part.length;
  });
  const table = offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`));
  return Buffer.concat(parts);
}
// Compressed a megabyte at a time, so the test never holds the inflated page itself.
async function compressedSpaces(megabytes) {
  const deflate = createDeflate();
  const out = [];
  deflate.on('data', (chunk) => out.push(chunk));
  const chunk = Buffer.alloc(1 << 20, ' ');
  for (let i = 0; i < megabytes; i += 1) if (!deflate.write(chunk)) await once(deflate, 'drain');
  deflate.end();
  await once(deflate, 'end');
  return Buffer.concat(out).toString('latin1');
}

const lines = (...rows) => `BT /F1 12 Tf 72 720 Td ${rows.map((r) => `(${r}) Tj 0 -16 Td`).join(' ')} ET`;

const RESUME = `Meera Q. Iyer
meera.iyer@mail.example.co.in | +91 98765 43210 | (080) 2345-6789
https://github.com/meera-codes linkedin.com/in/meera-i meeraiyer.dev @meera_codes
Summary: Meera is a backend engineer, 2019 - 2023, at Acme.
Skills: Python, C++, C#, R, Go, Node.js, React, PostgreSQL, Docker, Socket.io, Communication
`;

const DOC = 'word/document.xml';
/** A zip with one file in it, as small as the format allows. */
function zip(name, text) {
  const data = deflateRawSync(Buffer.from(text));
  const head = (signature, size, at) => { const b = Buffer.alloc(size); b.writeUInt32LE(signature, 0); b.writeUInt16LE(8, at); b.writeUInt32LE(data.length, at + 10); b.writeUInt32LE(Buffer.byteLength(text), at + 14); b.writeUInt16LE(name.length, at + 18); return b; };
  const file = Buffer.concat([head(0x04034b50, 30, 8), Buffer.from(name), data]);
  const directory = Buffer.concat([head(0x02014b50, 46, 10), Buffer.from(name)]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(file.length, 16);
  return Buffer.concat([file, directory, end]);
}

test('skills are matched as whole names', () => {
  const found = findSkills(RESUME);
  for (const skill of ['python', 'c++', 'c#', 'r', 'golang', 'node.js', 'react', 'postgresql', 'docker', 'communication']) assert.ok(found.includes(skill), skill);
  assert.ok(!found.includes('sql') && !found.includes('java'));
  assert.deepEqual(findSkills('I react quickly and go to market in R&D with John R. Smith. I excel at javascripting.'), []);
  assert.deepEqual(findSkills('JavaScript'), ['javascript']);
});

describe('resume API', { skip: !POSTGRES_URL && 'POSTGRES_URL not set' }, () => {
  let app;
  let db;
  let ip = 0;
  const run = randomUUID();
  const people = {};

  const call = (method, url, who, options = {}) => app.inject({
    method, url,
    remoteAddress: `10.1.0.${(ip += 1) % 250}`,
    ...options,
    // 'anyone' is a new account each time, so its uploads never meet the limit.
    headers: { ...options.headers, ...(who ? { authorization: `Bearer ${who === 'anyone' ? app.jwt.sign({ id: randomUUID() }) : people[who].token}` } : {}) },
  });

  async function upload(who, filename, content, { query = '', ...options } = {}) {
    const form = new FormData();
    for (const name of [].concat(filename)) form.append('file', new Blob([content]), name);
    const request = new Request('http://x', { method: 'POST', body: form });
    return call('POST', `/api/profile/resume${query}`, who, {
      payload: Buffer.from(await request.arrayBuffer()),
      headers: { 'content-type': request.headers.get('content-type') },
      ...options,
    });
  }

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    db = await import('../src/config/db.js');
    app = await buildApp({ logger: false, checkAccounts: false });
    await app.ready();
    for (const who of ['owner', 'other']) {
      const res = await call('POST', '/api/auth/signup', null, { payload: { email: `r-${who}-${run}@example.com`, name: who === 'owner' ? 'Meera Iyer' : 'Other', password: 'password123' } });
      people[who] = res.json();
    }
  });

  after(async () => {
    await db.query('DELETE FROM users WHERE email LIKE $1', [`%${run}@example.com`]);
    await app.close();
    await db.closePool();
  });

  test('every resume route needs a session', async () => {
    for (const method of ['GET', 'POST', 'DELETE']) assert.equal((await call(method, '/api/profile/resume', null)).statusCode, 401);
  });

  test('save=false reads the file and stores nothing', async () => {
    const res = await upload('owner', 'cv.txt', RESUME, { query: '?save=false' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().resume.updatedAt, null);
    assert.ok(res.json().resume.skills.includes('python'));
    assert.deepEqual((await call('GET', '/api/profile/resume', 'owner')).json(), { resume: null });
    assert.equal(await resumeSummary(db, people.owner.user.id), null);
  });

  test('a PDF is parsed and stored, and its text is never sent back', async () => {
    const res = await upload('owner', '../up/cv.pdf', pdf([lines('Skills: Kubernetes, Terraform, AWS', 'Zebracorn project')]));
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual(res.json().resume.skills, ['aws', 'kubernetes', 'terraform']);
    assert.equal(res.json().resume.filename, 'cv.pdf');
    assert.ok(res.json().resume.updatedAt);
    for (const url of ['/api/profile/resume', '/api/auth/me']) {
      const got = await call('GET', url, 'owner');
      assert.ok(!got.body.includes('Zebracorn'), url);
      assert.ok(!('text' in (got.json().resume ?? got.json().user)));
    }
    assert.ok((await resumeSummary(db, people.owner.user.id)).includes('Zebracorn'));
  });

  test('another user sees nothing and cannot delete it', async () => {
    assert.deepEqual((await call('GET', '/api/profile/resume', 'other')).json(), { resume: null });
    assert.deepEqual((await call('DELETE', '/api/profile/resume', 'other')).json(), { ok: true });
    assert.equal(await resumeSummary(db, people.other.user.id), null);
    assert.ok((await call('GET', '/api/profile/resume', 'owner')).json().resume);
  });

  test('the summary is short and has no contact details or name', async () => {
    const res = await upload('owner', 'cv.txt', `${RESUME}\u0000${'Built payment services. '.repeat(2000)}`);
    assert.equal(res.statusCode, 200, res.body);
    const { rows: [row] } = await db.query('SELECT text FROM resumes WHERE "userId" = $1', [people.owner.user.id]);
    assert.ok(row.text.length <= 20000 && !row.text.includes('\u0000'));
    const summary = await resumeSummary(db, people.owner.user.id);
    assert.ok(summary.length <= 900);
    assert.doesNotMatch(summary, /meera|iyer|@|98765|43210|2345|github|linkedin|https|\.dev|\.co\.in/i);
    for (const kept of ['Skills:', 'python', '2019 - 2023', 'Acme', 'Socket.io', 'Node.js']) assert.ok(summary.includes(kept), kept);
  });

  test('bad files are refused with a plain reason', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe]);
    const cases = [
      ['malformed', 'cv.pdf', Buffer.from('%PDF-1.7\nthis is not really a pdf'), 422, 'unreadable_resume'],
      ['scanned', 'scan.pdf', pdf(['0 0 612 792 re f']), 422, 'unreadable_resume'],
      ['empty', 'cv.txt', '   \n', 422, 'unreadable_resume'],
      ['binary as txt', 'cv.txt', png, 415, 'unsupported_file'],
      ['text as pdf', 'cv.pdf', 'plain words', 415, 'unsupported_file'],
      ['wrong type', 'cv.docx', 'plain words', 415, 'unsupported_file'],
      ['another kind of zip', 'cv.docx', zip('xl/workbook.xml', '<w/>'), 415, 'unsupported_file'],
      ['damaged word file', 'cv.docx', zip(DOC, '<w:t>x</w:t>').subarray(0, 60), 422, 'unreadable_resume'],
      ['empty word file', 'cv.docx', zip(DOC, '<w:document><w:p/></w:document>'), 422, 'unreadable_resume'],
      ['word file that unpacks to something huge', 'cv.docx', zip(DOC, ' '.repeat(40 * 1024 * 1024)), 422, 'unreadable_resume'],
      ['oversized', 'cv.txt', 'a'.repeat(5 * 1024 * 1024 + 1), 413, 'file_too_large'],
      ['two files', ['a.txt', 'b.txt'], 'python', 400, 'one_file_only'],
      ['no file', [], '', 400, 'no_file'],
    ];
    for (const [why, name, content, status, code] of cases) {
      const res = await upload('anyone', name, content);
      assert.equal(res.statusCode, status, `${why}: ${res.body}`);
      assert.equal(res.json().code, code, why);
    }
    assert.match((await upload('anyone', 'scan.pdf', pdf(['']))).json().error, /scanned PDF/);
    const notMultipart = await call('POST', '/api/profile/resume', 'other', { payload: { a: 1 } });
    assert.equal(notMultipart.json().code, 'no_file');
    assert.deepEqual((await call('GET', '/api/profile/resume', 'other')).json(), { resume: null });
  });

  test('a Word file is read, with its tables and without text that was deleted', async () => {
    const p = (words) => `<w:p w:rsidR="1"><w:r><w:rPr><w:b/></w:rPr>${words}</w:r></w:p>`;
    const body = p('<w:t>Data analyst &amp; more</w:t>') + `<w:tbl><w:tc>${p('<w:t>Pyt</w:t><w:t xml:space="preserve">hon</w:t>')}</w:tc><w:tc>${p('<w:t>SQL</w:t>')}</w:tc></w:tbl>`
      + p('<w:delText>Kafka</w:delText>') + `<mc:AlternateContent><mc:Choice>${p('<w:t>Power BI</w:t>')}</mc:Choice><mc:Fallback>${p('<w:t>Docker</w:t>')}</mc:Fallback></mc:AlternateContent>`;
    const res = await upload('anyone', 'cv.docx', zip(DOC, `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`), { query: '?save=false' });
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual([...res.json().resume.skills].sort(), ['power bi', 'python', 'sql']);
  });

  test('only the first 30 pages are read', async () => {
    const pages = Array.from({ length: 31 }, (_, i) => lines(i === 30 ? 'Kafka' : 'Python'));
    const res = await upload('anyone', 'long.pdf', pdf(pages), { query: '?save=false' });
    assert.deepEqual(res.json().resume.skills, ['python']);
  });

  test('a PDF that inflates to something huge is stopped', async () => {
    const bomb = pdf([await compressedSpaces(1500)], { flate: true });
    assert.ok(bomb.length < 5 * 1024 * 1024);
    const started = Date.now();
    const res = await upload('anyone', 'bomb.pdf', bomb, { query: '?save=false' });
    assert.equal(res.statusCode, 422, res.body.slice(0, 200));
    assert.ok(Date.now() - started < 15000);
  });

  test('delete removes it', async () => {
    assert.deepEqual((await call('DELETE', '/api/profile/resume', 'owner')).json(), { ok: true });
    assert.deepEqual((await call('GET', '/api/profile/resume', 'owner')).json(), { resume: null });
    assert.equal(await resumeSummary(db, people.owner.user.id), null);
  });

  test('uploads are limited to 5 a minute', async () => {
    let last;
    for (let i = 0; i < 6; i += 1) last = await upload('other', 'cv.txt', 'python', { query: '?save=false' });
    assert.equal(last.statusCode, 429);
  });
});
