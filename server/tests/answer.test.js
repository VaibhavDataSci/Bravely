import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.GROQ_API_KEY = 'test-key';

const { POSTGRES_URL } = await import('../src/config/env.js');
const { LINES, SHEETS, goalFor, improvedFrom, measure, metGoal, placeAfter } = await import('../src/modules/play/answer.js');
const { pickInCode, tidy } = await import('../src/ai/bestLine.js');
const { analyzeSpeech } = await import('../src/ai/metrics.js');

const counted = (text) => measure(text, analyzeSpeech(text, { durationSec: 20 }));

test('every sheet has one question and six things to say, and asks for a number and a reason where it counts them', () => {
  for (const { question, asks } of SHEETS) {
    assert.match(question, /[.?]$/);
    assert.equal(asks.length, LINES);
    for (const [i, ask] of asks.entries()) {
      assert.match(ask, /\.$/);
      if (goalFor(i + 1) === 'number') assert.match(ask, /number/);
    }
  }
});

test('lines are filled from the top, then comes the next sheet', () => {
  assert.deepEqual(placeAfter(undefined), { sheet: 0, place: 1 });
  assert.deepEqual(placeAfter({ sheet: 0, place: 3 }), { sheet: 0, place: 4 });
  assert.deepEqual(placeAfter({ sheet: 0, place: LINES + 1 }), { sheet: 1, place: 1 });
});

test('what one try counts', () => {
  const m = counted('Um, we cut it from nine seconds to 2 because, you know, people left. We’re proud. I did one thing.');
  assert.deepEqual([m.fillers, m.number, m.because, m.own], [2, 2, 1, 2]);
  // "One thing" is not a number, and "well" is not "we'll".
  assert.deepEqual([counted('one thing went well').number, counted('one thing went well').own], [0, 0]);
});

test('goals are met on the number alone, and something not measured is never called met', () => {
  assert.equal(metGoal('fillers', 0), true);
  assert.equal(metGoal('fillers', 1), false);
  assert.equal(metGoal('number', 0), false);
  assert.equal(metGoal('number', 3), true);
  assert.deepEqual([100, 110, 140, 170, 180].map((n) => metGoal('pace', n)), [false, true, true, true, false]);
  assert.equal(metGoal('pauses', null), null);
});

test('an earlier number is shown only when this one is better', () => {
  assert.equal(improvedFrom('fillers', 6, 1), 6);
  assert.equal(improvedFrom('fillers', 1, 6), null);
  assert.equal(improvedFrom('fillers', 1, 1), null);
  assert.equal(improvedFrom('pace', 210, 150), 210);
  assert.equal(improvedFrom('pace', 140, 150), null);
  assert.equal(improvedFrom('number', 0, 2), 0);
  assert.equal(improvedFrom('fillers', null, 0), null);
});

test('the best line is something that was said, cleaned of "um" and kept short', () => {
  assert.equal(tidy('um, I cut the, uh, loading time.'), 'I cut the, loading time.');
  assert.equal(tidy('My umbrella and her erm plan'), 'My umbrella and her plan.');
  assert.equal(pickInCode('It was fine. I cut the loading time from 9 seconds to 2. Yes.'), 'I cut the loading time from 9 seconds to 2.');
  const long = pickInCode(Array.from({ length: 60 }, (_, i) => `word${i}`).join(' '));
  assert.equal(long.split(' ').length, 24);
  assert.ok(long.endsWith('…'));
});

test('the line that is kept has what was asked for', () => {
  const text = 'I like this work because people trust the numbers. I also run the whole reporting tool for the sales team here. It saved us 400 hours.';
  assert.match(pickInCode(text, 'because'), /because/);
  assert.match(pickInCode(text, 'number'), /400/);
});

describe('your answer and nudges', { skip: !POSTGRES_URL && 'POSTGRES_URL not set', concurrency: false }, () => {
  let app;
  let db;
  let line;
  const made = [];
  const realFetch = globalThis.fetch;
  const player = async (name = 'Player') => {
    const { rows: [u] } = await db.query('INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id', [`answer-${randomUUID()}@example.com`, name]);
    made.push(u.id);
    const token = app.jwt.sign({ id: u.id, role: 'user', email: 'x' });
    const call = (method, url, payload, extra = {}) => app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...extra }, payload });
    return { id: u.id, call, play: async () => (await call('GET', '/api/play')).json() };
  };
  const TALK = 'I made our weekly report better. It took two days before and now it takes ten minutes because I wrote a small tool.';
  const talks = { good: TALK, ums: `Um, so um I think uh it was um good. ${TALK}`, short: 'I made it better.' };
  const say = (p, place, kind = 'good') => p.call('POST', `/api/play/line?sheet=${place.sheet}&place=${place.place}`,
    `--x\r\ncontent-disposition: form-data; name="file"; filename="a.webm"\r\ncontent-type: audio/webm\r\n\r\n${kind}|${'0'.repeat(3000)}\r\n--x--\r\n`,
    { 'content-type': 'multipart/form-data; boundary=x' });
  const befriend = (a, b) => db.query('INSERT INTO friendships ("userA", "userB", "requestedBy", accepted) VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1, true)', [a.id, b.id]);

  before(async () => {
    const { default: buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
    await app.ready();
    db = await import('../src/config/db.js');
    globalThis.fetch = async (url, init) => {
      if (!String(url).includes('transcriptions')) {
        return line ? Response.json({ choices: [{ message: { content: JSON.stringify({ line }) } }] }) : new Response('no', { status: 500 });
      }
      const kind = (await init.body.get('file').text()).split('|')[0];
      if (kind === 'broken') return new Response('no', { status: 500 });
      const words = talks[kind].split(' ').map((word, i) => ({ word, start: i * 0.43, end: i * 0.43 + 0.3 }));
      return Response.json({ text: talks[kind], duration: words.length * 0.43, words, segments: [] });
    };
  });
  after(async () => {
    globalThis.fetch = realFetch;
    await db.query('DELETE FROM users WHERE id = ANY($1)', [made]);
    await db.query('DELETE FROM leagues WHERE NOT EXISTS (SELECT 1 FROM league_members m WHERE m."leagueId" = leagues.id)');
    await app.close();
    await db.closePool();
  });

  test('a new person has an empty sheet, and speaking writes the first line', async () => {
    const p = await player();
    const { sheet } = await p.play();
    assert.deepEqual([sheet.sheet, sheet.question, sheet.lines, sheet.full, sheet.earlier], [0, SHEETS[0].question, [], false, []]);
    assert.deepEqual(sheet.asks[0], { ask: SHEETS[0].asks[0], goal: 'pauses' });
    const r = (await say(p, { sheet: 0, place: 1 })).json();
    assert.deepEqual([r.goal, r.met, r.value, r.before], ['pauses', true, 0, null]);
    assert.deepEqual([r.progress.xpEarned, r.progress.streakGrew], [15, true]);
    const now = await p.play();
    assert.deepEqual(now.sheet.lines, [r.line]);
    assert.equal(now.streak.today, true);
    assert.deepEqual([now.latest.fillers, now.latest.longPauses, now.latest.newWords], [0, 0, null]);
    assert.ok(now.latest.wpm > 100);
  });

  test('a broken service and a few words change nothing', async () => {
    const p = await player();
    assert.equal((await say(p, { sheet: 0, place: 1 }, 'broken')).json().code, 'ai_unavailable');
    assert.equal((await say(p, { sheet: 0, place: 1 }, 'short')).json().code, 'too_few_words');
    const now = await p.play();
    assert.deepEqual([now.sheet.lines, now.you.xp], [[], 0]);
  });

  test('lines cannot be skipped, written on another sheet, or paid for twice', async () => {
    const p = await player();
    for (const place of [{ sheet: 0, place: 2 }, { sheet: 1, place: 1 }]) assert.equal((await say(p, place)).json().code, 'sheet_moved');
    assert.equal((await say(p, { sheet: 0, place: LINES + 1 })).statusCode, 400);
    const both = await Promise.all([say(p, { sheet: 0, place: 1 }), say(p, { sheet: 0, place: 1 })]);
    assert.deepEqual(both.map((r) => r.json().progress.xpEarned).sort(), [0, 15]);
    assert.equal((await p.play()).sheet.lines.length, 1);
  });

  test('any line on the open sheet can be said again, and is compared with itself', async () => {
    const p = await player();
    for (const place of [1, 2]) await say(p, { sheet: 0, place });
    const first = (await say(p, { sheet: 0, place: 3 }, 'ums')).json();
    assert.deepEqual([first.goal, first.met, first.value, first.before, first.progress.xpEarned], ['fillers', false, 4, null, 10]);
    await say(p, { sheet: 0, place: 4 });
    const again = (await say(p, { sheet: 0, place: 3 })).json();
    assert.deepEqual([again.met, again.value, again.before, again.progress.xpEarned], [true, 0, 4, 0]);
    assert.equal((await p.play()).sheet.lines.length, 4);
  });

  test('the best line may only be words that were said', async () => {
    const p = await player();
    line = 'It took two days before and now it takes ten minutes';
    assert.equal((await say(p, { sheet: 0, place: 1 })).json().line, `${line}.`);
    line = 'I saved the company a million dollars';
    const { line: kept } = (await say(p, { sheet: 0, place: 2 })).json();
    assert.ok(TALK.includes(kept), kept);
    line = null;
    const { line: alone } = (await say(p, { sheet: 0, place: 3 })).json();
    assert.ok(TALK.includes(alone), alone);
  });

  const fill = async (p) => { for (let place = 1; place <= LINES; place += 1) assert.equal((await say(p, { sheet: 0, place })).statusCode, 200); };

  test('a full sheet is finished by an interview that opened with its question', async () => {
    const p = await player();
    await fill(p);
    const interview = (question, mode = 'interview') => db.query(
      `INSERT INTO sessions ("userId", mode, question, transcript, "durationSec", metrics, fluency) VALUES ($1, $2, $3, $4, 60, $5, '{}')`, [p.id, mode, question, TALK, analyzeSpeech(TALK, { durationSec: 60 })]);
    await interview('1. What is REST? 2. Tell me about yourself.');
    await interview('1. Tell me about yourself.', 'daily');
    const full = (await p.play()).sheet;
    assert.deepEqual([full.sheet, full.full, full.lines.length], [0, true, LINES]);
    await interview('1. Tell me about yourself. 2. And then?');
    for (const { sheet } of await Promise.all([p.play(), p.play()])) {
      assert.deepEqual([sheet.sheet, sheet.question, sheet.lines, sheet.full], [1, SHEETS[1].question, [], false]);
      assert.deepEqual(sheet.earlier, [{ sheet: 0, question: SHEETS[0].question, lines: full.lines }]);
    }
    assert.equal((await say(p, { sheet: 0, place: 2 })).json().code, 'sheet_moved');
  });

  test('the interview can be skipped, but only when the sheet is full', async () => {
    const p = await player();
    const next = async () => (await p.call('POST', '/api/play/sheet/next', { sheet: 0 })).json().sheet;
    assert.equal((await next()).sheet, 0);
    await fill(p);
    assert.deepEqual((await Promise.all([next(), next()])).map((s) => s.sheet), [1, 1]);
    assert.equal((await next()).sheet, 1);
  });

  test('a nudge: friends only, once a day, gone once they speak', async () => {
    const [a, b, c] = await Promise.all([player('Dev Rao'), player('Kiran'), player()]);
    await befriend(a, b);
    const nudge = (from, to) => from.call('POST', `/api/friends/${to.id}/nudge`);
    const nudged = async () => (await a.call('GET', '/api/friends')).json().friends[0];
    assert.equal((await nudge(c, b)).json().code, 'not_friends');
    assert.equal((await nudge(a, a)).json().code, 'not_friends');
    assert.deepEqual([(await nudged()).today, (await nudged()).nudged], [false, false]);
    await Promise.all([nudge(a, b), nudge(a, b)]);
    assert.equal((await nudged()).nudged, true);
    assert.deepEqual((await b.play()).nudges, [{ name: 'Dev', today: false }]);
    assert.deepEqual((await a.play()).nudges, []);

    await say(b, { sheet: 0, place: 1 });
    assert.deepEqual((await b.play()).nudges, []);
    assert.equal((await nudged()).today, true);
    assert.equal((await nudge(a, b)).json().code, 'spoke_today');
  });

  test('a nudge disappears with the friendship, and the lines are in the download', async () => {
    const [a, b] = await Promise.all([player(), player()]);
    await befriend(a, b);
    await a.call('POST', `/api/friends/${b.id}/nudge`);
    await b.call('DELETE', `/api/friends/${a.id}`);
    assert.deepEqual((await b.play()).nudges, []);
    await say(b, { sheet: 0, place: 1 });
    const { answerLines } = (await b.call('GET', '/api/settings/export')).json();
    assert.equal(answerLines.length, 1);
    assert.ok(answerLines[0].line);
  });
});
