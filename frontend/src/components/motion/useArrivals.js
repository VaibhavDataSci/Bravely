import { useEffect } from 'react';

const PARTS = '.bv-page > *, .bv-page section, .bv-doors > li';

/**
 * Parts of a page below the fold rise the first time they are scrolled to. Nothing is ever hidden while it waits,
 * so a page that loads, prints or is read without scripts is complete.
 */
export function useArrivals(ref) {
  useEffect(() => {
    const root = ref.current;
    if (!root?.animate || typeof IntersectionObserver === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return undefined;
    const met = new WeakSet();
    const watch = new IntersectionObserver((entries) => {
      let i = 0;
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        watch.unobserve(target);
        target.animate([{ opacity: 0, transform: 'translateY(32px)' }, {}], { duration: 620, delay: 70 * i++, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' });
      }
    }, { root });
    let frame;
    const look = () => {
      const floor = root.getBoundingClientRect().bottom;
      for (const el of root.querySelectorAll(PARTS)) {
        if (met.has(el) || el.querySelector(PARTS)) continue;
        met.add(el);
        if (el.getBoundingClientRect().top >= floor) watch.observe(el);
      }
    };
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(look); };
    later();
    const changes = new MutationObserver(later);
    changes.observe(root, { childList: true, subtree: true });
    return () => { cancelAnimationFrame(frame); changes.disconnect(); watch.disconnect(); };
  }, [ref]);
}
