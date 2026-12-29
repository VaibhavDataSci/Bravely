import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/api', () => ({ api: vi.fn(() => Promise.resolve({ server: [] })) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, refreshUser: () => {} }) }));
vi.mock('@/lib/useInterviewerVoice', () => ({ useInterviewerVoice: () => ({ say: () => {}, stop: () => {}, speaking: false, face: null }) }));
vi.mock('@/lib/runCode', () => ({ canRun: () => true, createRunner: () => ({ warm: () => Promise.resolve(), run: () => Promise.resolve({ tests: [{ pass: true }], logs: [] }), dispose: () => {} }) }));
vi.mock('@/components/practice/InterviewerStage', () => ({ InterviewerStage: () => null }));

import { leaveBy } from '@/lib/leaveGuard';
import CodingSession from './CodingSession';

const config = { role: 'Coding round', retry: { problemId: 'two-sum', lang: 'python', code: 'first' } };
const press = (name) => fireEvent.click(screen.getByRole('button', { name, hidden: true }));
const show = async () => { let made; await act(async () => { made = render(<CodingSession config={config} />); }); return made; };
const closeDialog = () => fireEvent(document.querySelector('dialog'), new Event('close'));

beforeAll(() => {
  Element.prototype.scrollTo ??= () => {};
  HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; closeDialog(); };
});
beforeEach(() => { push.mockReset(); sessionStorage.clear(); });

it('forgets where the person was going when they keep going', async () => {
  const signOut = vi.fn();
  await show();
  act(() => leaveBy(signOut));
  expect(screen.getByText('Leave the coding round?')).toBeTruthy();
  press('Keep going');
  expect(signOut).not.toHaveBeenCalled();
  // The Leave button of the round itself goes to the dashboard, not to where the menu was going before.
  press(/^Leave/);
  fireEvent.click(screen.getAllByRole('button', { name: 'Leave', hidden: true }).at(-1));
  expect(signOut).not.toHaveBeenCalled();
  expect(push).toHaveBeenCalledWith('/dashboard');
});

it('goes where the menu was going after Leave, and goes to the dashboard when the round is over', async () => {
  const signOut = vi.fn();
  const { unmount } = await show();
  act(() => leaveBy(signOut));
  fireEvent.click(screen.getAllByRole('button', { name: 'Leave', hidden: true }).at(-1));
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(push).not.toHaveBeenCalled();
  unmount();

  await show();
  act(() => leaveBy(signOut));
  press('Keep going');
  await act(async () => press(/Submit/));
  await act(async () => press(/See results/));
  press('Back to dashboard');
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(push).toHaveBeenCalledWith('/dashboard');
});

it('puts the code back after the browser went back, and throws it away after Leave', async () => {
  const first = await show();
  const editor = () => screen.getByRole('textbox', { name: /answer$/ });
  fireEvent.change(editor(), { target: { value: 'second' } });
  first.unmount();
  const again = await show();
  expect(editor().value).toBe('second');
  press(/^Leave/);
  fireEvent.click(screen.getAllByRole('button', { name: 'Leave', hidden: true }).at(-1));
  again.unmount();
  await show();
  expect(editor().value).toBe('first');
});
