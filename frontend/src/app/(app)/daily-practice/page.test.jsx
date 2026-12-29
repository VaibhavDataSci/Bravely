import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import DailyPracticeHub from './page';
import { api } from '@/lib/api';

vi.mock('@/lib/api', () => ({ api: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', preferences: { dailyMinutes: 5 } } }) }));
vi.mock('@/lib/prefs', async (real) => ({ ...(await real()), dailyGoal: () => 5, getPrefs: () => ({}) }));
vi.mock('@/components/Scene', () => ({ Scene: ({ children }) => <div>{children}</div> }));
vi.mock('@/components/Doors', () => ({ Doors: () => null }));
afterEach(() => vi.clearAllMocks());

it.each([
  [0, '0 of 5 minutes today'],
  [58, 'Under a minute today, your goal is 5'],
  [60, '1 of 5 minutes today'],
  [299, '4 of 5 minutes today'],
  [300, '5 minutes today, goal reached'],
])('after %i seconds it says "%s"', async (seconds, words) => {
  api.mockResolvedValue({ seconds });
  render(<DailyPracticeHub />);
  expect(await screen.findByText(words)).toBeInTheDocument();
});
