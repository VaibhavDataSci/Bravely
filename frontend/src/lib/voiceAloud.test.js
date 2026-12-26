import { afterEach, expect, it, vi } from 'vitest';
import { createVoice } from './voice';

afterEach(() => { vi.unstubAllGlobals(); });

it('plans a line the browser reads aloud, and sets it right at every word', async () => {
  let spoken; let now = 1000;
  vi.stubGlobal('fetch', async () => ({ ok: false }));
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(text) { this.text = text; } });
  vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: () => {}, speak: (u) => { spoken = u; } });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const said = []; const text = 'Why did you choose that, and what happened next?';
  const voice = createVoice({ id: 'nobody', voices: /x/ }, { onSpeech: (...a) => said.push(a), onChange: () => {} });
  const done = voice.say(text);
  await vi.waitFor(() => expect(spoken).toBeTruthy());
  spoken.onstart();
  const [cues, clock, line] = said.at(-1);
  expect(line).toBe(text);
  expect(cues.length).toBeGreaterThan(20);
  now += 400; expect(clock()).toBeCloseTo(0.4);
  // The voice is slower than planned: when it reaches "what", the lips are taken there too.
  now += 3000; spoken.onboundary({ name: 'word', charIndex: text.indexOf('what') });
  const at = clock(); now += 100;
  expect(clock()).toBeCloseTo(at + 0.1);
  expect(at).toBeGreaterThan(0.8); expect(at).toBeLessThan(2.6);
  spoken.onend(); await done;
  expect(said.at(-1)[0]).toBeNull();
});
