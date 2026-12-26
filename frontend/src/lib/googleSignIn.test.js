import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';

vi.mock('@/lib/api', () => ({ api: vi.fn() }));

let api;
let lib;
const scripts = () => document.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]');

beforeEach(async () => {
  vi.resetModules();
  ({ api } = await import('@/lib/api'));
  api.mockReset();
  lib = await import('./googleSignIn');
  document.head.innerHTML = '';
});

describe('google sign-in', () => {
  it('is off without a client id and asks the server once', async () => {
    api.mockResolvedValue({ googleClientId: null });
    const off = { googleClientId: null, passwordReset: false };
    expect(await lib.getAuthConfig()).toEqual(off);
    expect(await lib.getAuthConfig()).toEqual(off);
    expect(api).toHaveBeenCalledTimes(1);
    expect(scripts()).toHaveLength(0);
  });

  it('shows a quiet note when the script cannot load', async () => {
    render(createElement(lib.GoogleButton, { clientId: 'id', onCredential: () => {} }));
    await waitFor(() => expect(scripts()).toHaveLength(1));
    scripts()[0].onerror();
    expect(await screen.findByRole('status')).toHaveTextContent('Google could not load');
    expect(scripts()).toHaveLength(0);
  });

  it('reads the address from a credential for prefilling', () => {
    const payload = btoa(JSON.stringify({ email: 'a@example.com' }));
    expect(lib.emailFromCredential(`x.${payload}.y`)).toBe('a@example.com');
    expect(lib.emailFromCredential('junk')).toBe('');
  });
});
