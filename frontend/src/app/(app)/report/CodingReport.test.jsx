import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { RETRY_KEY } from '@/lib/codingReport';
import { PROBLEMS } from '../solo-session/codingProblems';
import { CodingReport } from './CodingReport';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const round = (problems) => ({ id: 'r1', problems, solved: problems.filter((p) => p.passed === p.total).length, total: problems.length, durationSec: 90, xp: 0, createdAt: '2026-12-25T10:00:00Z' });

it('shows the code, the failed test and opens that answer again', () => {
  const open = { problemId: 'two-sum', lang: 'python', passed: 2, total: 3, hints: 0, code: 'def two_sum(nums, target):\n    return [0, 1]', misses: [{ i: 1, got: '[0, 1]' }] };
  render(<CodingReport round={round([open])} />);
  expect(screen.getByText('Fix Two Sum. 1 test still fails.')).toBeTruthy();
  expect(screen.getByRole('group', { name: 'Your answer to Two Sum' }).textContent).toContain('return [0, 1]');
  expect(screen.getByText('You returned').parentElement.textContent).toContain('[0, 1]');
  fireEvent.click(screen.getByRole('button', { name: /Open my code/ }));
  expect(JSON.parse(sessionStorage.getItem(RETRY_KEY)).code).toBe(open.code);
  expect(push).toHaveBeenCalledWith('/coding?again=1');
});

it('says one crash once, and does not show untouched starter code as an answer', () => {
  const crash = { problemId: 'two-sum', lang: 'python', passed: 0, total: 3, hints: 0, code: 'def two_sum(a, b):\n    return x', misses: [0, 1, 2].map((i) => ({ i, error: 'Line 2: NameError: x' })) };
  const start = PROBLEMS.find((p) => p.id === 'max-subarray').starterCode.python;
  render(<CodingReport round={round([crash, { problemId: 'max-subarray', lang: 'python', passed: 0, total: 3, hints: 0, code: start, misses: [{ i: 0, got: 'None' }] }])} />);
  expect(screen.getAllByText('Line 2: NameError: x')).toHaveLength(1);
  expect(screen.getByText('Left blank')).toBeTruthy();
  expect(screen.queryByRole('group', { name: 'Your answer to Maximum Subarray' })).toBeNull();
});

it('still opens rounds saved before code was kept', () => {
  render(<CodingReport round={round([{ problemId: 'two-sum', lang: 'python', passed: 3, total: 3, hints: 0 }])} />);
  expect(screen.getByText('The code from this round was not kept.')).toBeTruthy();
});
