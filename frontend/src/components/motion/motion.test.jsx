import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CountUp } from './CountUp';
import { Words } from './Words';

const motion = (reduce) => vi.stubGlobal('matchMedia', () => ({ matches: reduce }));

it('shows the real number at once when motion is reduced', () => {
  motion(true);
  render(<p>{<CountUp value={72} />}</p>);
  expect(screen.getByText('72')).toBeInTheDocument();
});

it('counts to the exact number, also after it changes', async () => {
  motion(false);
  const { rerender, container } = render(<CountUp value={89} ms={40} />);
  await vi.waitFor(() => expect(container.textContent).toBe('89'));
  rerender(<CountUp value={91} ms={40} />);
  await vi.waitFor(() => expect(container.textContent).toBe('91'));
});

it('keeps the sentence readable as one sentence', () => {
  const { container } = render(<h1><Words text="Tell me about a mistake" /></h1>);
  expect(container.textContent).toBe('Tell me about a mistake');
});
