// Theme preference: 'system' (follow the OS), 'dark' or 'light'. Stored per device.
// globals.css reads <html data-theme>; 'system' defers to prefers-color-scheme.
export const THEME_KEY = 'bv-theme';
export const THEMES = ['system', 'dark', 'light'];

export function getThemePref() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return THEMES.includes(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

export function setThemePref(value) {
  const pref = THEMES.includes(value) ? value : 'system';
  document.documentElement.dataset.theme = pref;
  try { localStorage.setItem(THEME_KEY, pref); } catch { /* private mode: applies for this visit only */ }
  return pref;
}

// Runs in <head> before first paint so a light-theme user never sees a dark flash.
export const THEME_BOOT_SCRIPT = `(function(){try{var v=localStorage.getItem('${THEME_KEY}');document.documentElement.dataset.theme=(v==='dark'||v==='light')?v:'system';}catch(e){document.documentElement.dataset.theme='system';}})();`;
