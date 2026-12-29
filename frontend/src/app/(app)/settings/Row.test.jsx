import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Row } from './Row';

const form = (close) => <input aria-label="New name" autoFocus onBlur={() => {}} onKeyDown={() => close('Saved')} />;

it('opens its form in place, then closes, says so and gives the focus back', () => {
  render(<ul><Row label="Name" value="Ira" action="Change" actionLabel="Change your name">{form}</Row></ul>);
  const button = screen.getByRole('button', { name: 'Change your name' });
  expect(screen.queryByLabelText('New name')).toBeNull();
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(screen.getByLabelText('New name'));
  expect(screen.queryByLabelText('New name')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('Saved');
  expect(document.activeElement).toBe(button);
});

it('does one-step things at once', () => {
  const onAction = vi.fn();
  render(<ul><Row label="Other devices" value="Open?" action="Sign them out" onAction={onAction} error="Could not reach the server" /></ul>);
  fireEvent.click(screen.getByRole('button', { name: 'Sign them out' }));
  expect(onAction).toHaveBeenCalledOnce();
  expect(screen.getByRole('alert').textContent).toBe('Could not reach the server');
});
