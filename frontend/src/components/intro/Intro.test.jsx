import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Intro } from './Intro';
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

it('opens on what Bravely is and can be skipped at once', async () => {
  motion(false);
  const onClose = vi.fn();
  render(<Intro onClose={onClose} />);
  expect(await screen.findByText(/get better at speaking/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('lets people who turn motion off step through the same story', async () => {
  motion(true);
  const { container } = render(<Intro onClose={() => {}} />);
  const next = await screen.findByRole('button', { name: 'Next' });
  expect(container.querySelector('video')).toBeNull();
  fireEvent.click(next);
  expect(screen.getByText('Choose your interview.')).toBeInTheDocument();
  // The same four lines as the setup page.
  expect(screen.getByText('Data Analyst').closest('p').textContent).toBe('My job: Data AnalystMy level: juniorMy round: HRMy focus: teamwork');
  fireEvent.click(next);
  expect(screen.getByText('An AI interviewer asks you.')).toBeInTheDocument();
  for (let i = 0; i < 8; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByRole('link', { name: /Answer a question/ })).toHaveFocus();
});

it('tells the story in order and calls the report an example', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  motion(false);
  render(<Intro onClose={() => {}} />);
  const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await wait(10);
  // The missing film costs two seconds of waiting before the words go on.
  await wait(8000);
  expect(screen.getByText('Choose your interview.')).toBeInTheDocument();
  await wait(18000);
  expect(screen.getByText('An example report')).toBeInTheDocument();
  await wait(16500);
  expect(screen.getByText('Your turn.')).toBeInTheDocument();
}, 20000);

it('sends a visitor without an account to sign up', async () => {
  motion(true);
  auth.user = null;
  render(<Intro onClose={() => {}} />);
  for (let i = 0; i < 10; i += 1) fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
  expect(screen.getByRole('link', { name: /Answer a question/ })).toHaveAttribute('href', '/auth?mode=signup');
});

it('shows the film while it keeps up and drops it when it stalls', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  motion(false);
  const { container } = render(<Intro onClose={() => {}} />);
  const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await wait(10);
  const video = container.querySelector('video');
  Object.defineProperty(video, 'readyState', { value: 4 });
  await wait(500);
  video.currentTime = 0.5;
  await wait(100);
  expect(video.dataset.moving).toBe('true');
  await wait(3000);
  expect(video.dataset.moving).toBe('false');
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

it('switches to the other video once when the first one breaks', async () => {
  motion(false);
  const { container } = render(<Intro onClose={() => {}} />);
  await waitFor(() => expect(container.querySelector('video')).not.toBeNull());
  const v = container.querySelector('video');
  fireEvent.error(v);
  expect(v).not.toHaveAttribute('src');
  Object.defineProperty(v, 'error', { value: { code: 3 }, configurable: true });
  fireEvent.error(v);
  expect(v.getAttribute('src')).toMatch(/\.mp4$/);
  v.setAttribute('src', '/kept.mp4');
  fireEvent.error(v);
  expect(v).toHaveAttribute('src', '/kept.mp4');
});
