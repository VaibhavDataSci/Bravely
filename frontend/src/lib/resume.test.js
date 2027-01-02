import { describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { MAX_RESUME_BYTES, resumeFileError, skillLabel, uploadResume } from './resume';

vi.mock('@/lib/api', () => ({ api: vi.fn() }));

const file = (name, size = 10) => ({ name, size });

describe('resume', () => {
  it('accepts only PDF and TXT up to 5 MB', () => {
    expect(resumeFileError(file('cv.pdf'))).toBe('');
    expect(resumeFileError(file('CV.TXT', MAX_RESUME_BYTES))).toBe('');
    expect(resumeFileError(file('cv.docx'))).toBe('');
    expect(resumeFileError(file('cv.doc'))).toMatch(/old Word file/);
    expect(resumeFileError(file('cv.png'))).toMatch(/PDF, Word or TXT/);
    expect(resumeFileError(file('cv.pdf', MAX_RESUME_BYTES + 1))).toMatch(/5 MB/);
    expect(resumeFileError(file('cv.txt', 0))).toMatch(/empty/);
  });

  it('says whether the server should keep the file', async () => {
    api.mockResolvedValue({ resume: { filename: 'cv.txt', skills: [] } });
    await uploadResume(new File(['x'], 'cv.txt'), { save: false });
    expect(api).toHaveBeenCalledWith('/api/profile/resume?save=false', expect.objectContaining({ method: 'POST', body: expect.any(FormData) }));
  });

  it('writes skill names the way people do', () => {
    expect(['aws', 'node.js', 'python'].map(skillLabel)).toEqual(['AWS', 'Node.js', 'Python']);
  });
});
