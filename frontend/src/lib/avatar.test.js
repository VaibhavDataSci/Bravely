import { expect, it } from 'vitest';
import { avatarFor, SHAPES } from './avatar';

it('gives one name one picture, however it is typed', () => {
  expect(avatarFor(' Asha Rao ')).toEqual(avatarFor('asha rao'));
});

it('gives different people different pictures', () => {
  const all = Array.from({ length: 200 }, (_, i) => JSON.stringify(avatarFor(`person ${i}`)));
  expect(new Set(all).size).toBe(200);
  expect(new Set(all.map((x) => JSON.parse(x).shape)).size).toBe(SHAPES.length);
});

it('has a picture for someone without a name', () => {
  expect(avatarFor(undefined)).toEqual(avatarFor(''));
});
