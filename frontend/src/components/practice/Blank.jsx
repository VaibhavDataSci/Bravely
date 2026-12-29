"use client";
import React, { useEffect, useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import styles from './Blank.module.css';

/**
 * One gap in the sentence. It opens a list under itself, with a search box when the list is long.
 * groups: [[heading or null, [{ id, name, desc }]]]. The open state lives with the page, so the next gap can open by itself.
 */
export function Blank({ label, empty, value, groups, search = false, open, onOpen, onPick, disabled = false }) {
  const uid = useId();
  const box = useRef(null);
  const button = useRef(null);
  const list = useRef(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [shift, setShift] = useState(0);

  const q = query.trim().toLowerCase();
  const all = groups.flatMap(([, items]) => items);
  const shown = q ? [[null, all.filter((o, i) => (o.name.toLowerCase().includes(q) || String(o.id).toLowerCase() === q) && all.findIndex((x) => x.id === o.id) === i)]] : groups;
  const flat = shown.flatMap(([, items]) => items);

  // Each opening starts with a clean search, on the chosen option.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setQuery(''); setActive(Math.max(0, all.findIndex((o) => o.id === value?.id))); setShift(0); }
  }

  useEffect(() => {
    if (!open) return undefined;
    // The list stays inside the window, however far right the gap is.
    const panel = box.current.querySelector('[data-panel]');
    const over = panel.getBoundingClientRect().right - (box.current.closest('main') || document.body).getBoundingClientRect().right + 20;
    const t = setTimeout(() => { if (over > 0) setShift(-over); }, 0);
    (box.current.querySelector('input') || list.current).focus({ preventScroll: true });
    panel.scrollIntoView?.({ block: 'nearest' });
    const outside = (e) => { if (!box.current?.contains(e.target)) onOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', outside); };
  }, [open, onOpen]);

  useEffect(() => { if (open) document.getElementById(`${uid}-${active}`)?.scrollIntoView?.({ block: 'nearest' }); }, [open, active, uid]);

  const close = () => { onOpen(false); button.current?.focus(); };
  const pick = (o) => { button.current?.focus(); onPick(o); };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Home' && !search) { e.preventDefault(); setActive(0); }
    else if (e.key === 'End' && !search) { e.preventDefault(); setActive(flat.length - 1); }
    else if (e.key === 'Enter' || (e.key === ' ' && !search)) { e.preventDefault(); if (flat[active]) pick(flat[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') onOpen(false);
  };

  const options = (
    <div ref={list} id={`${uid}-list`} role="listbox" aria-label={label} tabIndex={search ? undefined : -1} className={styles.list} aria-activedescendant={search ? undefined : `${uid}-${active}`} onKeyDown={search ? undefined : onKeyDown}>
      {flat.length === 0 && <p className={styles.none}>Nothing matches “{query}”</p>}
      {shown.map(([heading, items]) => (
        <div key={heading || 'all'} role="group" aria-label={heading || label}>
          {heading && <p className={styles.group} aria-hidden="true">{heading}</p>}
          {items.map((o) => {
            const i = flat.indexOf(o);
            return (
              <div key={o.id} id={`${uid}-${i}`} role="option" aria-selected={value?.id === o.id} data-active={i === active} className={styles.option} onPointerMove={() => setActive(i)} onClick={() => pick(o)}>
                <span>{o.name}{o.desc && <small>{o.desc}</small>}</span>
                {value?.id === o.id && <Check size={18} aria-hidden="true" />}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <span ref={box} className={styles.blank}>
      <button ref={button} type="button" className={styles.gap} data-empty={!value} data-open={open} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${value ? value.name : 'not chosen'}`} disabled={disabled} onClick={() => onOpen(!open)}>
        {value ? value.short || value.name : empty}
      </button>
      {open && (
        <span data-panel className={styles.panel} style={{ translate: `${shift}px 0` }}>
          {search && (
            <input
              role="combobox" aria-expanded="true" aria-controls={`${uid}-list`} aria-autocomplete="list" aria-activedescendant={flat[active] ? `${uid}-${active}` : undefined}
              aria-label={label} autoComplete="off" placeholder="Type to search" value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKeyDown}
            />
          )}
          {options}
        </span>
      )}
    </span>
  );
}
