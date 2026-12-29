"use client";
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { FileText, Mic, MoonStar, Play, Search, Settings, User } from 'lucide-react';
import { PRIMARY_NAV, SECONDARY_NAV } from './navConfig';
import { leaveBy } from '@/lib/leaveGuard';
import { getThemePref, setThemePref } from '@/lib/theme';

const NEXT_THEME = { system: 'dark', dark: 'light', light: 'system' };

/** Cmd/Ctrl+K palette: jump anywhere or run a common action from the keyboard. */
export function CommandPalette({ open, onClose }) {
  const router = useRouter();
  const pathname = usePathname();
  const uid = useId();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const commands = useMemo(() => {
    // The page that is already open has nowhere to go, so it does not ask about leaving either.
    const go = (href) => { if (href !== pathname) leaveBy(() => router.push(href)); };
    return [
    { group: 'Actions', label: 'Start an interview', hint: 'Pick role and round', icon: Play, run: () => go('/solo-select') },
    { group: 'Actions', label: 'Daily speaking practice', icon: Mic, run: () => go('/daily-practice') },
    { group: 'Actions', label: 'Open latest report', icon: FileText, run: () => go('/report') },
    { group: 'Actions', label: 'Switch theme', hint: 'System, dark, light', icon: MoonStar, run: () => setThemePref(NEXT_THEME[getThemePref()]) },
    ...[...PRIMARY_NAV, ...SECONDARY_NAV].map((n) => ({ group: 'Go to', label: n.label, icon: n.icon, run: () => go(n.href) })),
    { group: 'Go to', label: 'Profile', icon: User, run: () => go('/profile') },
    { group: 'Go to', label: 'Settings', icon: Settings, run: () => go('/settings') },
  ]; }, [router, pathname]);

  const q = query.trim().toLowerCase();
  const results = q ? commands.filter((c) => c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)) : commands;

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => { setQuery(''); setActive(0); inputRef.current?.focus(); }, 0);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${uid}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, uid]);

  if (!open) return null;

  const run = (cmd) => { onClose(); cmd.run(); };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (results.length ? (i + 1) % results.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0)); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); run(results[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  let lastGroup = null;
  return (
    <>
      <div className="bv-cmd-overlay" onClick={onClose} aria-hidden="true" />
      <div className="bv-cmd" role="dialog" aria-modal="true" aria-label="Command menu">
        <div className="bv-cmd-input">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${uid}-list`}
            aria-activedescendant={results[active] ? `${uid}-${active}` : undefined}
            aria-label="Search commands and pages"
            placeholder="Search or jump to…"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
          />
          <kbd className="bv-kbd">Esc</kbd>
        </div>
        <div className="bv-cmd-list" id={`${uid}-list`} role="listbox" aria-label="Results">
          {results.length === 0 && <p className="bv-cmd-empty">No matches for &ldquo;{query}&rdquo;</p>}
          {results.map((cmd, i) => {
            const Icon = cmd.icon;
            const header = cmd.group !== lastGroup ? cmd.group : null;
            lastGroup = cmd.group;
            return (
              <React.Fragment key={`${cmd.group}-${cmd.label}`}>
                {header && <div className="bv-cmd-group" role="presentation">{header}</div>}
                <div
                  id={`${uid}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className="bv-cmd-item"
                  onMouseMove={() => setActive(i)}
                  onClick={() => run(cmd)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{cmd.label}</span>
                  {cmd.hint && <span className="bv-cmd-hint">{cmd.hint}</span>}
                </div>
              </React.Fragment>
            );
          })}
        </div>
        <div className="bv-cmd-foot" aria-hidden="true">
          <span><kbd className="bv-kbd">↑</kbd> <kbd className="bv-kbd">↓</kbd> to move</span>
          <span><kbd className="bv-kbd">Enter</kbd> to open</span>
        </div>
      </div>
    </>
  );
}
