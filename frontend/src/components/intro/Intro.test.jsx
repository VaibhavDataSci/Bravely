import { existsSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Intro, STEPS } from './Intro';
import { IntroOnce } from './IntroOnce';

const api = vi.hoisted(() => vi.fn(async () => ({})));
const auth = vi.hoisted(() => ({ user: null, savePreferences: vi.fn(async () => {}) }));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));

const motion = (reduce) => vi.stubGlobal('matchMedia', (q) => ({ matches: q.includes('reduced-motion') ? reduce : false }));

let kept;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) });
  api.mockClear();
  auth.user = { id: 'u1', preferences: {} };
  HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event('close')); };
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  HTMLMediaElement.prototype.pause = () => {};
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const shaped = (w, h) => { vi.stubGlobal('innerWidth', w); vi.stubGlobal('innerHeight', h); };
const film = async (container) => { await waitFor(() => expect(container.querySelector('video')).not.toBeNull()); return container.querySelector('video'); };

it('starts silent, turns the sound on when asked, and can be skipped at once', async () => {
  motion(false);
  const onClose = vi.fn();
  const { container } = render(<Intro onClose={onClose} />);
  const v = await film(container);
  expect(v.muted).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Turn sound on' }));
  expect(v.muted).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('gives phones the upright film', async () => {
  motion(false);
  shaped(390, 800);
  const phone = render(<Intro onClose={() => {}} />);
  expect((await film(phone.container)).querySelector('source')).toHaveAttribute('src', '/intro/tall.webm');
  phone.unmount();
  shaped(1440, 810);
  const desk = render(<Intro onClose={() => {}} />);
  expect((await film(desk.container)).querySelector('source')).toHaveAttribute('src', '/intro/wide.webm');
});

it('has every picture and film it asks for', () => {
  const files = ['wide', 'tall'].flatMap((s) => [`${s}.webm`, `${s}.mp4`, `${s}-end.webp`, ...STEPS.map(([n]) => `${s}-${n}.webp`)]);
  expect(files.filter((f) => !existsSync(`public/intro/${f}`))).toEqual([]);
});

it('lets people who turn motion off step through the same story', async () => {
  motion(true);
  const { container } = render(<Intro onClose={() => {}} />);
  await screen.findByRole('button', { name: 'Next' });
  expect(container.querySelector('video')).toBeNull();
  for (const [, says] of STEPS) {
    expect(screen.getByRole('img')).toHaveAccessibleName(says);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  }
  expect(screen.getByRole('link', { name: /Answer a question/ })).toHaveFocus();
});

it('ends on the next step and says that the film was an example', async () => {
  motion(false);
  const { container } = render(<Intro onClose={() => {}} />);
  fireEvent.ended(await film(container));
  expect(screen.getByText('Your turn.')).toBeInTheDocument();
  expect(screen.getByText(/are an example/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Answer a question/ })).toHaveAttribute('href', '/daily-practice/topic-practice');
});

it('sends a visitor without an account to sign up', async () => {
  motion(false);
  auth.user = null;
  const { container } = render(<Intro onClose={() => {}} />);
  fireEvent.ended(await film(container));
  expect(screen.getByRole('link', { name: /Answer a question/ })).toHaveAttribute('href', '/auth?mode=signup');
});

it('drops a film that stands still, but not one that is paused', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  motion(false);
  const { container } = render(<Intro onClose={() => {}} />);
  const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await wait(10);
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  await wait(30000);
  expect(container.querySelector('video')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await wait(13000);
  expect(container.querySelector('video')).toBeNull();
  expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument();
});

it('shows a play button when the phone does not start films by itself', async () => {
  motion(false);
  HTMLMediaElement.prototype.play = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
  render(<Intro onClose={() => {}} />);
  expect(await screen.findByRole('button', { name: 'Play' })).toBeInTheDocument();
});

it('plays once for an account and remembers it on the server', async () => {
  motion(true);
  const first = render(<IntroOnce />);
  fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
  expect(auth.savePreferences).toHaveBeenCalledWith({ introSeen: true });
  // A new account goes on to setup.
  expect(push).toHaveBeenCalledWith('/onboarding');
  expect(screen.queryByText('Your turn.')).toBeNull();
  first.unmount();
  render(<IntroOnce />);
  expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();

  kept.clear();
  auth.user = { id: 'u1', preferences: { introSeen: true } };
  render(<IntroOnce />);
  expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
});

it('tries the other kind of video, then the first again, then shows the pictures', async () => {
  motion(false);
  const { container } = render(<Intro onClose={() => {}} />);
  const v = await film(container);
  fireEvent.error(v);
  expect(v).not.toHaveAttribute('src');
  Object.defineProperty(v, 'error', { value: { code: 3 }, configurable: true });
  fireEvent.error(v);
  expect(v.getAttribute('src')).toMatch(/\.mp4$/);
  fireEvent.error(v);
  expect(v.getAttribute('src')).toMatch(/\.webm$/);
  fireEvent.error(v);
  expect(container.querySelector('video')).toBeNull();
  expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument();
});
