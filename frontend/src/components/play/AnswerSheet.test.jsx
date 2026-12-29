import { act, fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '@/lib/api';
import { AnswerSheet } from './AnswerSheet';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/api', async (real) => ({ ...(await real()), api: vi.fn() }));
let limit;
const mic = { status: 'idle', error: null, seconds: 6, level: 0.4, start: vi.fn(async () => true), stop: vi.fn(async () => ({ blob: new Blob(['x']) })) };
vi.mock('@/lib/useRecorder', () => ({ audioForm: (b) => b, useRecorder: ({ onAutoStop }) => { limit = onAutoStop; return mic; } }));

const SIX = ['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.'];
const sheetWith = (lines) => ({ sheet: 0, question: 'Tell me about yourself.', seconds: 20, asks: SIX.map((_, i) => ({ ask: `Ask ${i + 1}`, goal: 'number' })), lines, full: lines.length === 6, earlier: [] });
const reload = vi.fn(); const onSpoke = vi.fn();
function Page({ lines, nudges = [] }) {
  const [sheet, setSheet] = useState(sheetWith(lines));
  return <AnswerSheet sheet={sheet} nudges={nudges} onSheet={setSheet} reload={reload} onSpoke={onSpoke} />;
}
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const reply = (line, more) => ({ line, goal: 'number', met: true, value: 1, before: null, progress: { streakGrew: false }, ...more });
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
beforeEach(() => { vi.clearAllMocks(); mic.start.mockResolvedValue(true); vi.stubGlobal('localStorage', store()); vi.stubGlobal('sessionStorage', store()); });
afterEach(() => vi.unstubAllGlobals());

describe('the answer sheet', () => {
  it('writes the next line, then asks for the one after it', async () => {
    api.mockResolvedValue(reply('Two hundred people use it.', { progress: { streakGrew: true, streak: 3 } }));
    render(<Page lines={['One.']} />);
    expect(screen.getByText('Ask 2')).toBeTruthy();
    await press(/Speak/);
    expect(screen.getByRole('timer').textContent).toBe('14');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Done' }));
    await press('Done');
    expect(api).toHaveBeenCalledWith('/api/play/line?sheet=0&place=2', expect.objectContaining({ method: 'POST' }));
    expect(screen.getByText('Two hundred people use it.')).toBeTruthy();
    expect(screen.getByText('A real number. People remember those.')).toBeTruthy();
    expect(screen.queryByText('Ask 3')).toBeNull();
    // The streak waits until the line has been read.
    expect(onSpoke).not.toHaveBeenCalled();
    await press('Next line');
    expect(onSpoke).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Ask 3')).toBeTruthy();
  });

  it('sends by itself when the time is up', async () => {
    api.mockResolvedValue(reply('One.'));
    render(<Page lines={[]} />);
    await press(/Speak/);
    await act(async () => limit({ blob: new Blob(['x']) }));
    expect(api.mock.calls[0][0]).toBe('/api/play/line?sheet=0&place=1');
    expect(screen.getByRole('button', { name: 'Next line' })).toBeTruthy();
  });

  it('replaces a line said again, and leaves the others alone', async () => {
    api.mockResolvedValue(reply('Better.'));
    render(<Page lines={['One.', 'Two.', 'Three.']} />);
    await press('Say line 2 again');
    expect(screen.getByText('Ask 2')).toBeTruthy();
    expect(screen.queryByText('Ask 4')).toBeNull();
    await press(/Speak/); await press('Done');
    expect(api.mock.calls[0][0]).toBe('/api/play/line?sheet=0&place=2');
    expect(screen.queryByText('Two.')).toBeNull();
    ['One.', 'Better.', 'Three.'].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
    await press('Next line');
    expect(screen.getByText('Ask 4')).toBeTruthy();
  });

  it('keeps the place and says why when a try fails', async () => {
    api.mockRejectedValue(new ApiError('Say a little more.', { code: 'too_few_words' }));
    render(<Page lines={['One.']} />);
    await press(/Speak/); await press('Done');
    expect(screen.getByRole('alert').textContent).toBe('Say a little more.');
    expect(screen.getByText('Ask 2')).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
  });

  it('fetches the sheet again when it has moved on elsewhere', async () => {
    api.mockRejectedValue(new ApiError('This sheet has moved on.', { code: 'sheet_moved' }));
    render(<Page lines={['One.']} />);
    await press(/Speak/); await press('Done');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('takes a full sheet to the interviewer picked last time, with its question', async () => {
    localStorage.setItem('bv-interviewer', 'arjun');
    render(<Page lines={SIX} />);
    expect(screen.queryByRole('button', { name: /Speak/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'or Meera' })).toBeTruthy();
    await press('Say it to Arjun');
    expect(push).toHaveBeenCalledWith('/solo-session');
    expect(JSON.parse(sessionStorage.getItem('aia_session_config')).opening).toBe('Tell me about yourself.');
  });

  it('can leave a full sheet for the next question', async () => {
    api.mockResolvedValue({ sheet: { ...sheetWith([]), sheet: 1, question: 'Why do you want this job?' } });
    render(<Page lines={SIX} />);
    await press(/Next question/);
    expect(api).toHaveBeenCalledWith('/api/play/sheet/next', { method: 'POST', body: { sheet: 0 } });
    expect(screen.getByRole('heading', { name: 'Why do you want this job?' })).toBeTruthy();
  });

  it('shows who is waiting', () => {
    render(<Page lines={[]} nudges={[{ name: 'Dev', today: true }]} />);
    expect(screen.getByText('Dev spoke today.')).toBeTruthy();
  });
});
