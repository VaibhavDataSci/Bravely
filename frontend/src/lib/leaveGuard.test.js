import { expect, it, vi } from 'vitest';
import { guardClick, guardLeaving, leaveBy } from './leaveGuard';

it('leaves at once when nobody asks, and asks first when a round is on', () => {
  const go = vi.fn(); const ask = vi.fn(); const click = (more) => ({ preventDefault: vi.fn(), ...more });
  leaveBy(go); expect(go).toHaveBeenCalledTimes(1);
  const free = click(); guardClick(free, go); expect(free.preventDefault).not.toHaveBeenCalled();
  const release = guardLeaving(ask);
  leaveBy(go); expect(ask).toHaveBeenCalledWith(go); expect(go).toHaveBeenCalledTimes(1);
  const held = click(); guardClick(held, go); expect(held.preventDefault).toHaveBeenCalled();
  const tab = click({ ctrlKey: true }); guardClick(tab, go); expect(tab.preventDefault).not.toHaveBeenCalled();
  release(); leaveBy(go); expect(go).toHaveBeenCalledTimes(2);
});

it('does nothing for a menu link to the page that is already open', () => {
  const ask = vi.fn(); const e = { preventDefault: vi.fn() };
  const release = guardLeaving(ask);
  guardClick(e, null);
  expect(e.preventDefault).toHaveBeenCalled();
  expect(ask).not.toHaveBeenCalled();
  release();
});
