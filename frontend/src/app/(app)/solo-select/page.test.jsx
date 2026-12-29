import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', preferences: {} } }) }));
vi.mock('@/lib/resume', () => ({ getResume: () => Promise.resolve(null), RESUME_ACCEPT: '', resumeFileError: () => '', uploadResume: vi.fn() }));
vi.mock('@/components/Scene', () => ({ Scene: ({ children }) => <main>{children}</main> }));

import { ROLE_CATEGORIES } from './roleData';
import Page from './page';

it('reads well with no job and with every job', async () => {
  await act(async () => { render(<Page />); });
  const line = () => screen.getByRole('button', { name: /^Role:/ }).closest('div');
  expect(line().textContent).toBe('My job: choose a job');
  expect(screen.getByRole('button', { name: 'Role: not chosen' })).toBeTruthy();
  for (const role of Object.values(ROLE_CATEGORIES).flat()) {
    fireEvent.click(screen.getByRole('button', { name: /^Role:/ }));
    fireEvent.click(screen.getAllByRole('option', { name: role.name })[0]);
    expect(line().textContent).toBe(`My job: ${role.name}`);
    expect(screen.getByRole('button', { name: `Role: ${role.name}` })).toBeTruthy();
  }
});
