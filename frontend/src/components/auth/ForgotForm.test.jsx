import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/api', () => ({ api: vi.fn() }));
import { api } from '@/lib/api';
import ForgotForm from './ForgotForm';

beforeEach(() => { api.mockReset(); });
const send = () => userEvent.click(screen.getByRole('button', { name: 'Send the link' }));

describe('forgot password', () => {
  it('sends a link without saying whether the address has an account', async () => {
    api.mockResolvedValue({ ok: true });
    render(<ForgotForm email="asha@example.com" onBack={() => {}} />);
    await send();
    expect(api).toHaveBeenCalledWith('/api/auth/forgot', { method: 'POST', body: { email: 'asha@example.com' } });
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toHaveFocus();
    expect(screen.getByText(/If asha@example.com has an account/)).toBeInTheDocument();
  });

  it('checks the address first, and shows what the server refuses', async () => {
    api.mockRejectedValue(new Error('We already sent several links.'));
    render(<ForgotForm onBack={() => {}} />);
    await send();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com');
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent('We already sent several links.');
  });
});
