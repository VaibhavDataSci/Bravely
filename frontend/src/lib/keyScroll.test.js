import { afterEach, describe, expect, it } from 'vitest';
import { keyScroll } from './keyScroll';

const press = (key, more = {}) => keyScroll({ key, ...more });
afterEach(() => { document.body.innerHTML = ''; });

describe('scroll keys on a fresh page', () => {
  it('go to the box that scrolls', () => {
    document.body.innerHTML = '<div data-scroller id="box"></div>';
    press('End');
    expect(document.activeElement.id).toBe('box');
  });
  it('leave the focus alone when somebody is typing, or when the key is for the browser', () => {
    document.body.innerHTML = '<div data-scroller><input id="name"></div>';
    press(' ', { ctrlKey: true });
    press('a');
    expect(document.activeElement).toBe(document.body);
    document.getElementById('name').focus();
    press(' ');
    expect(document.activeElement.id).toBe('name');
  });
  it('stay out of the way of an open dialog', () => {
    document.body.innerHTML = '<div data-scroller></div><dialog open></dialog>';
    press('End');
    expect(document.activeElement).toBe(document.body);
  });
});
