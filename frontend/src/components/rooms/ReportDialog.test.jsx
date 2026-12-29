import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/api', () => ({ api: vi.fn() }));
import { api } from '@/lib/api';
import { useReport } from './ReportDialog';

function Page({ people }) {
  const report = useReport({ roomId: 'g-1', people, onBack: () => {}, backText: 'Back' });
  if (report.ended) return report.ended;
  return <><p>In the call</p>{report.button}{report.dialog}</>;
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; };
});
beforeEach(() => { api.mockReset(); });
const press = (name) => userEvent.click(screen.getByRole('button', { name }));

describe('report or block', () => {
  it('is not offered where nobody can be reported', () => {
    render(<Page people={[]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks who and why, then leaves the call and sends the report', async () => {
    api.mockResolvedValue({ ok: true });
    render(<Page people={[{ id: 'a', label: 'Participant 1' }, { id: 'b', label: 'Participant 2 (left)' }]} />);
    await press('Report or block');
    await press('Report and block');
    expect(api).not.toHaveBeenCalled();
    expect(screen.getByText('Pick a person')).toBeInTheDocument();
    expect(screen.getByText('Pick what happened')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Participant 2 (left)'));
    await userEvent.click(screen.getByLabelText('Abuse or threats'));
    await userEvent.type(screen.getByLabelText(/Anything else/), 'Shouted ');
    await press('Report and block');
    expect(api).toHaveBeenCalledWith('/api/peers/report', { method: 'POST', body: { roomId: 'g-1', who: 'b', reason: 'abuse', note: 'Shouted' } });
    expect(await screen.findByText(/Reported and blocked/)).toBeInTheDocument();
    expect(screen.queryByText('In the call')).toBeNull();
  });

  it('blocks without a reason, and a lost connection can be tried again', async () => {
    api.mockRejectedValueOnce(Object.assign(new Error('No connection'), { status: 0 })).mockResolvedValueOnce({ ok: true });
    render(<Page people={[{ label: 'Asha' }]} />);
    await press('Report or block');
    await press('Just block');
    expect(await screen.findByText('No connection')).toBeInTheDocument();
    await press('Try again');
    expect(await screen.findByText('Blocked.')).toBeInTheDocument();
    expect(api).toHaveBeenLastCalledWith('/api/peers/block', { method: 'POST', body: { roomId: 'g-1', who: undefined } });
  });
});
