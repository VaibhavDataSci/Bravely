import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const auth = vi.hoisted(() => ({ user: null, savePreferences: null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/useRecorder', () => ({ useRecorder: () => ({ status: 'idle', level: 0, error: null, start: vi.fn(), stop: vi.fn() }) }));

import OnboardingPage from './page';
import { getPrefs, sendPrefs, setupLeftAt, setupSteps } from '@/lib/prefs';

const store = new Map();
let online = true;
beforeEach(() => { store.clear(); push.mockClear(); online = true; auth.user = { id: 'u1', name: 'Asha Rao' };
  auth.savePreferences = vi.fn(async (body) => { if (!online) throw new Error('offline'); auth.user = { ...auth.user, preferences: { ...auth.user.preferences, ...body } }; });
  vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }); render(<OnboardingPage />); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));
const choose = (name) => fireEvent.click(screen.getByRole('radio', { name }));
const saved = async () => { await sendPrefs(auth.user, auth.savePreferences); return auth.user.preferences; };

it('asks for a career level only when the goal has one', () => {
  expect(setupSteps(null)).toHaveLength(4);
  expect(['interviews', 'presenting'].map((g) => setupSteps(g).includes('level'))).toEqual([true, true]);
  expect(['confidence', 'english'].map((g) => setupSteps(g).includes('level'))).toEqual([false, false]);
});

it('counts the steps of the chosen goal and lists every answer at the end', async () => {
  press('Get started'); expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  choose(/Job interviews/); expect(screen.getByText('Step 1 of 4')).toBeInTheDocument();
  choose(/Everyday confidence/); expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
  press('Continue'); choose(/15 min/); press('Continue'); press('Finish setup');
  expect(screen.getAllByRole('button', { name: /^Change/ })).toHaveLength(2);
  expect(screen.queryByText('Career')).toBeNull();
  expect(await saved()).toMatchObject({ goal: 'confidence', level: null, dailyMinutes: 15, setupStep: null, onboarded: true });
  press('Go to dashboard'); expect(push).toHaveBeenCalledWith('/dashboard');
});

it('changes one answer and comes back, and asks for the level a new goal needs', async () => {
  press('Get started'); choose(/Everyday confidence/); press('Continue'); press('Continue'); press('Finish setup');
  press('Change daily goal'); choose(/20 min/); press('Cancel'); expect(screen.getByText('10 minutes a day')).toBeInTheDocument();
  press('Change goal'); choose(/Job interviews/); press('Save'); choose(/Manager/); press('Save');
  expect(screen.getByText('Manager or team lead')).toBeInTheDocument();
  press('Start a practice interview'); expect(push).toHaveBeenCalledWith('/solo-select'); expect(await saved()).toMatchObject({ goal: 'interviews', level: 'lead' });
});

it('keeps the answers of someone who leaves in the middle, and comes back to the same step', () => {
  expect(setupLeftAt(auth.user)).toBeNull();
  press('Get started'); choose(/Job interviews/); press('Continue'); choose(/Student/);
  press('Skip for now'); expect(push).toHaveBeenCalledWith('/dashboard'); expect(setupLeftAt(auth.user)).toBe('level');
  cleanup(); render(<OnboardingPage />);
  expect(screen.getByRole('radio', { name: /Student/ })).toBeChecked(); expect(screen.getByText('Step 2 of 4')).toBeInTheDocument();
  press('Back'); expect(screen.getByRole('radio', { name: /Job interviews/ })).toBeChecked();
  press('Continue'); press('Continue'); press('Continue'); press('Finish setup'); expect(setupLeftAt(auth.user)).toBeNull();
});

it('keeps answers here while the server is away, and sends them once it is back', async () => {
  online = false;
  press('Get started'); choose(/Speaking English/); press('Continue');
  await sendPrefs(auth.user, auth.savePreferences);
  expect(auth.user.preferences).toBeUndefined(); expect(getPrefs(auth.user)).toMatchObject({ goal: 'english', step: 'daily' });
  online = true;
  await sendPrefs(auth.user, auth.savePreferences);
  expect(auth.user.preferences).toMatchObject({ goal: 'english', setupStep: 'daily', onboarded: false });
  // The account is the only copy now, so another device shows the same.
  expect(store.has('bv-prefs:u1')).toBe(false); expect(getPrefs(auth.user)).toMatchObject({ goal: 'english', step: 'daily' });
});

it('opens on the answers for someone who has finished', () => {
  cleanup(); auth.user = { id: 'u1', name: 'Asha Rao', preferences: { goal: 'interviews', level: 'early', dailyMinutes: 5, onboarded: true } };
  render(<OnboardingPage />);
  expect(screen.getByRole('heading', { name: 'Your practice' })).toBeInTheDocument(); expect(screen.getByText('5 minutes a day')).toBeInTheDocument();
});
