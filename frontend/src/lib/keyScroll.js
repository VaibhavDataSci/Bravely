const KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']);

/**
 * Pages scroll inside their own box, not in the window, so the scroll keys do nothing until that box has the focus.
 * This gives it the focus on the first such key, and the browser then scrolls as usual.
 */
export function keyScroll(e) {
  if (!KEYS.has(e.key) || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (document.activeElement && document.activeElement !== document.body) return;
  if (document.querySelector('dialog[open], [aria-modal="true"]')) return;
  const box = document.querySelector('[data-scroller], .bv-content');
  if (!box) return;
  if (!box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1');
  box.focus({ preventScroll: true });
}
