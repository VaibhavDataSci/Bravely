import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InterviewerChoice } from './InterviewerChoice';

const person = (id, name) => ({ id, name, photo: `/${id}.webp`, voices: /x/ });
const two = [person('meera', 'Meera'), person('second', 'Second')];

describe('InterviewerChoice', () => {
  beforeEach(() => {
    const saved = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) });
  });

  it('names a single interviewer and offers no choice', async () => {
    const onStart = vi.fn();
    render(<InterviewerChoice interviewers={two.slice(0, 1)} questionCount={3} onStart={onStart} />);
    expect(screen.getByRole('heading', { name: 'Meera will interview you' })).toBeInTheDocument();
    expect(screen.getByText('AI, 3D character')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Start interview' }));
    expect(onStart).toHaveBeenCalledWith(two[0]);
  });

  it('lets the user pick, and remembers the pick', async () => {
    const onStart = vi.fn();
    const { unmount } = render(<InterviewerChoice interviewers={two} questionCount={3} onStart={onStart} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Second, AI' }));
    await userEvent.click(screen.getByRole('button', { name: 'Start interview' }));
    expect(onStart).toHaveBeenCalledWith(two[1]);
    unmount();
    render(<InterviewerChoice interviewers={two} questionCount={3} onStart={onStart} />);
    expect(screen.getByRole('radio', { name: 'Second, AI' })).toBeChecked();
  });
});

it('says that a person made from a portrait is not real', () => {
  render(<InterviewerChoice interviewers={[{ ...person('meera', 'Meera'), face: '/face/' }]} questionCount={3} onStart={() => {}} />);
  expect(screen.getByText('AI, not a real person')).toBeInTheDocument();
});
