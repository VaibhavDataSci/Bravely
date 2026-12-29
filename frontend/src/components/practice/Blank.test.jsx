import React, { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Blank } from './Blank';

const GROUPS = [['Software', [{ id: 'swe', name: 'Software Engineer' }, { id: 'be', name: 'Backend Engineer' }]], ['Data', [{ id: 'da', name: 'Data Analyst' }]]];
function Gap({ onPick, ...rest }) {
  const [open, setOpen] = useState(false);
  return <Blank label="Role" empty="which job?" value={null} groups={GROUPS} open={open} onOpen={setOpen} onPick={(o) => { setOpen(false); onPick(o); }} {...rest} />;
}

it('filters as you type and chooses with the keyboard', async () => {
  const onPick = vi.fn();
  render(<Gap search onPick={onPick} />);
  await userEvent.click(screen.getByRole('button', { name: 'Role: not chosen' }));
  await userEvent.keyboard('back');
  expect(screen.getAllByRole('option')).toHaveLength(1);
  await userEvent.keyboard('{Enter}');
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'be' }));
  expect(screen.queryByRole('listbox')).toBeNull();
});

it('finds a role by its short code', async () => {
  render(<Gap search onPick={() => {}} />);
  await userEvent.click(screen.getByRole('button'));
  await userEvent.keyboard('swe');
  expect(screen.getByRole('option')).toHaveTextContent('Software Engineer');
});

it('says so when nothing matches, and Escape gives focus back', async () => {
  render(<Gap search onPick={() => {}} />);
  const gap = screen.getByRole('button');
  await userEvent.click(gap);
  await userEvent.keyboard('zzz');
  expect(screen.getByText(/Nothing matches/)).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  expect(gap).toHaveFocus();
  expect(gap).toHaveAttribute('aria-expanded', 'false');
});

it('moves with the arrows in a short list', async () => {
  const onPick = vi.fn();
  render(<Gap onPick={onPick} />);
  await userEvent.click(screen.getByRole('button'));
  await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'da' }));
});
