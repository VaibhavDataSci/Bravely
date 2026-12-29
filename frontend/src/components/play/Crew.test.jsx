import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { Character } from './Crew';

const setup = ({ reduce = false, missing = false } = {}) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduce, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('IntersectionObserver', class { constructor(cb) { this.cb = cb; } observe() { this.cb([{ isIntersecting: true }]); } disconnect() {} });
  vi.stubGlobal('Image', class { decode() { return missing ? Promise.reject(new Error('gone')) : Promise.resolve(); } });
};
const src = (c) => c.querySelector('img').getAttribute('src');
const settle = () => new Promise((r) => { setTimeout(r, 20); });

describe('Character', () => {
  beforeEach(() => setup());
  afterEach(() => vi.unstubAllGlobals());

  it('shows the still picture first, then moves', async () => {
    const { container } = render(<Character who="rex" />);
    expect(src(container)).toBe('/play/rex.webp');
    await waitFor(() => expect(src(container)).toBe('/play/moving/rex.avif'));
  });

  it('stays still when the person asked for less motion', async () => {
    setup({ reduce: true });
    const { container } = render(<Character who="rex" />);
    await settle();
    expect(src(container)).toBe('/play/rex.webp');
  });

  it('keeps the still picture when the moving one cannot load', async () => {
    setup({ missing: true });
    const { container } = render(<Character who="vira" />);
    await settle();
    expect(src(container)).toBe('/play/vira.webp');
  });

  it('uses the picture for the mood', async () => {
    const { container, rerender } = render(<Character who="rex" mood="win" />);
    expect(src(container)).toBe('/play/rex-win.webp');
    await waitFor(() => expect(src(container)).toBe('/play/moving/rex-win.avif'));
    rerender(<Character who="rex" mood="lose" />);
    expect(src(container)).toBe('/play/rex-lose.webp');
  });

  it('never shows the last character while a new one loads', async () => {
    const { container, rerender } = render(<Character who="leo" />);
    await waitFor(() => expect(src(container)).toBe('/play/moving/leo.avif'));
    rerender(<Character who="neel" />);
    expect(src(container)).toBe('/play/neel.webp');
    await waitFor(() => expect(src(container)).toBe('/play/moving/neel.avif'));
  });
});
