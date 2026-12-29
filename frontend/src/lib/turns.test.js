import { describe, expect, it, vi } from 'vitest';
import { createTurn, hearOut, PATIENCE } from './turns';

/** Plays a list of [milliseconds, loudness] into a turn, one level every 60 ms, with the small ups and downs of real sound. */
function play(turn, parts) {
  const events = [];
  let now = 0;
  for (const [ms, level] of parts) {
    for (let t = 0; t < ms; t += 60) {
      now += 60;
      const e = turn.hear(level * (1 + 0.25 * Math.sin(now / 37)), now);
      if (e) events.push([e, now]);
    }
  }
  return events;
}
// Words with the short gaps between them, as people speak.
const talk = (ms, level = 0.08, room = 0.003) => Array.from({ length: Math.round(ms / 480) }, () => [[360, level], [120, room]]).flat();
const names = (events) => events.map(([e]) => e);

describe('createTurn', () => {
  it('ends an answer after a natural pause', () => {
    const events = play(createTurn(), [[1500, 0.003], ...talk(9600), [5000, 0.003]]);
    expect(names(events)).toEqual(['start', 'pause']);
    const quietFrom = 1500 + 9600;
    expect(events[1][1] - quietFrom).toBeGreaterThan(PATIENCE - 300);
    expect(events[1][1] - quietFrom).toBeLessThan(PATIENCE + 400);
  });
  it('does not end at a two and a half second pause for thought', () => {
    expect(names(play(createTurn(), [...talk(6000), [2500, 0.003], ...talk(3000)]))).toEqual(['start']);
  });
  it('waits longer after only a few words', () => {
    const [, pause] = play(createTurn(), [...talk(1440), [7000, 0.003]]);
    expect(pause[1] - 1440).toBeGreaterThan(PATIENCE + 1000);
  });
  it('goes on when the voice comes back, and is more patient from then on', () => {
    const turn = createTurn();
    expect(names(play(turn, [...talk(6000), [3800, 0.003], ...talk(3000), [4000, 0.003], [1200, 0.003]]))).toEqual(['start', 'pause', 'back', 'pause']);
    expect(turn.patience).toBeGreaterThan(PATIENCE);
  });
  it('hears a quiet voice, and a voice beside a fan', () => {
    expect(names(play(createTurn(), [[1000, 0.002], ...talk(6000, 0.018, 0.002), [5000, 0.002]]))).toEqual(['start', 'pause']);
    expect(names(play(createTurn(), [[1500, 0.02], ...talk(6000, 0.12, 0.02), [5000, 0.02]]))).toEqual(['start', 'pause']);
  });
  it('is not started by a fan, a click or a knock', () => {
    expect(names(play(createTurn(), [[5000, 0.02], [60, 0.4], [3000, 0.02], [120, 0.3], [4000, 0.02]]))).toEqual([]);
  });
  it('is not kept open by typing after the answer', () => {
    const typing = Array.from({ length: 12 }, () => [[60, 0.09], [300, 0.003]]).flat();
    expect(names(play(createTurn(), [...talk(6000), ...typing, [600, 0.003]]))).toEqual(['start', 'pause']);
  });
  it('says so when nobody speaks', () => expect(names(play(createTurn({ silentAfter: 5000 }), [[5200, 0.003]]))).toEqual(['silent']));
});

describe('hearOut', () => {
  const ear = (pauses, back = () => new Promise(() => {})) => ({ begin: vi.fn(() => true), end: vi.fn(), pause: vi.fn(() => Promise.resolve(pauses.shift())), back: vi.fn(back), soFar: vi.fn(async () => ({ blob: 'b' })) });
  it('gives what send made of the answer', async () => {
    const e = ear(['pause']);
    expect(await hearOut({ ear: e, send: async () => 'text', onState: () => {} })).toEqual({ value: 'text' });
    expect(e.end).toHaveBeenCalledOnce();
  });
  it('sends the longer answer when the person goes on', async () => {
    const backs = [Promise.resolve('back'), new Promise(() => {})];
    const e = ear(['pause', 'pause'], () => backs.shift());
    const signals = [];
    const send = vi.fn((r, signal) => { signals.push(signal); return signals.length === 1 ? new Promise(() => {}) : Promise.resolve('all of it'); });
    expect(await hearOut({ ear: e, send, onState: () => {} })).toEqual({ value: 'all of it' });
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
    expect(e.begin).toHaveBeenCalledOnce();
  });
  it('keeps the recording when sending fails', async () => {
    const error = new Error('offline');
    expect(await hearOut({ ear: ear(['pause']), send: () => Promise.reject(error), onState: () => {} })).toEqual({ error, recording: { blob: 'b' } });
  });
  it('reports silence, a repeat and a closed microphone', async () => {
    const send = vi.fn();
    expect(await hearOut({ ear: ear(['silent']), send, onState: () => {} })).toEqual({ silent: true });
    expect(await hearOut({ ear: ear(['repeat']), send, onState: () => {} })).toEqual({ repeat: true });
    expect(await hearOut({ ear: ear(['gone']), send, onState: () => {} })).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});
