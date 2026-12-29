import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { INTERVIEWERS } from '@/lib/interviewers';
import { InterviewerStage } from './InterviewerStage';

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@/lib/personReal', () => ({ createRealPerson: create }));

beforeEach(() => {
  create.mockReset();
  create.mockResolvedValue({ set() {}, speak() {}, dispose() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

it.each(INTERVIEWERS.map((p) => [p.name, p]))('gives %s their own way of moving', async (name, person) => {
  render(<InterviewerStage person={person} face={{ current: { model: null, speech: null } }} />);
  await waitFor(() => expect(create).toHaveBeenCalled());
  expect(Object.keys(person.manner).length).toBeGreaterThan(1);
  expect(create.mock.calls[0][1]).toMatchObject(person.manner);
});
