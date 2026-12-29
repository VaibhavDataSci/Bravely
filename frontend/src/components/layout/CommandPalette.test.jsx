import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/play' }));

import { guardLeaving } from '@/lib/leaveGuard';
import { CommandPalette } from './CommandPalette';

it('asks before leaving a round, but not for the page that is already open', () => {
  const ask = vi.fn(); const onClose = vi.fn();
  const release = guardLeaving(ask);
  render(<CommandPalette open onClose={onClose} />);
  fireEvent.click(screen.getByRole('option', { name: 'Play' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(ask).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('option', { name: 'Settings' }));
  expect(ask).toHaveBeenCalledTimes(1);
  expect(push).not.toHaveBeenCalled();
  ask.mock.calls[0][0]();
  expect(push).toHaveBeenCalledWith('/settings');
  release();
});
