import { beforeEach, expect, it } from 'vitest';
import { forgetDraft, keepDraft, takeDraft } from './codingDraft';

beforeEach(() => sessionStorage.clear());

it('puts the code back for the same round only, and forgets it when asked', () => {
  expect(takeDraft('u1:two-sum')).toBeNull();
  keepDraft('u1:two-sum', 'python', { 'two-sum:python': 'x = 1' });
  expect(takeDraft('u1:two-sum')).toEqual({ lang: 'python', drafts: { 'two-sum:python': 'x = 1' } });
  expect(takeDraft('u2:two-sum')).toBeNull();
  expect(takeDraft('u1:other')).toBeNull();
  forgetDraft();
  expect(takeDraft('u1:two-sum')).toBeNull();
});

it('ignores what it cannot read', () => {
  sessionStorage.setItem('bv-coding-draft', '{broken');
  expect(takeDraft('u1:two-sum')).toBeNull();
});
