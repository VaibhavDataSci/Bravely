"use client";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Search, Settings, User, X } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { useAuth } from '@/contexts/AuthContext';
import { guardClick, leaveBy } from '@/lib/leaveGuard';
import { sendPrefs } from '@/lib/prefs';
import { activeStreak, levelFromXp } from '@/lib/progress';
import { useArrivals } from '@/components/motion/useArrivals';
import { CommandPalette } from './CommandPalette';
import { PRIMARY_NAV, SECONDARY_NAV, navFor, sectionOf } from './navConfig';

const SIDEBAR_KEY = 'bv-sidebar-collapsed';
const isActive = (item, pathname) => item.match.includes(sectionOf(pathname));

function useDismiss(ref, open, close) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, ref, close]);
}

function NavLink({ item, pathname, onNavigate }) {
  const Icon = item.icon;
  const active = isActive(item, pathname);
  return (
    <li>
      <Link
        href={item.href}
        className="bv-nav-item"
        data-active={active}
        aria-current={active ? 'page' : undefined}
        title={item.label}
        onClick={onNavigate}
      >
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
        <span className="bv-nav-label">{item.label}</span>
      </Link>
    </li>
  );
}

/** Moves the marker behind the current item. It appears in place the first time and slides after that. */
function useGlide(pathname) {
  const nav = useRef(null);
  const glide = useRef(null);
  const place = useCallback(() => {
    const item = nav.current?.querySelector('[data-active="true"]');
    const mark = glide.current;
    if (!mark) return;
    mark.dataset.on = String(Boolean(item));
    if (item) mark.style.transform = `translateY(${item.offsetTop}px)`;
  }, []);
  useLayoutEffect(place, [place, pathname]);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;
    const t = setTimeout(() => { if (glide.current) glide.current.dataset.ready = 'true'; }, 60);
    const watch = new ResizeObserver(place);
    watch.observe(nav.current);
    return () => { clearTimeout(t); watch.disconnect(); };
  }, [place]);
  return { nav, glide };
}

function Sidebar({ pathname, onSearch }) {
  const { nav, glide } = useGlide(pathname);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      try { setCollapsed(localStorage.getItem(SIDEBAR_KEY) === '1'); } catch { /* storage unavailable */ }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const toggle = () => setCollapsed((c) => {
    try { localStorage.setItem(SIDEBAR_KEY, c ? '0' : '1'); } catch { /* storage unavailable */ }
    return !c;
  });
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <nav ref={nav} className="bv-sidebar" aria-label="Primary" data-collapsed={collapsed}>
      <span ref={glide} className="bv-glide" aria-hidden="true" />
      <div className="bv-sidebar-head">
        <Link href="/dashboard" className="bv-brand" aria-label="Bravely dashboard">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="bv-logo" src="/brand/bravely-mark.png" alt="" />
          <span className="bv-wordmark bv-nav-label">Bravely</span>
        </Link>
        <button type="button" className="bv-icon-btn bv-collapse" onClick={toggle} aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}>
          <ToggleIcon size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <button type="button" className="bv-search" onClick={onSearch} aria-keyshortcuts="Control+K Meta+K" title="Search">
        <Search size={16} aria-hidden="true" />
        <span className="bv-search-label">Search</span>
        <kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      <ul className="bv-nav-list">
        {PRIMARY_NAV.map((item) => <NavLink key={item.id} item={item} pathname={pathname} />)}
      </ul>
      <ul className="bv-nav-list bv-nav-list--second">
        {SECONDARY_NAV.map((item) => <NavLink key={item.id} item={item} pathname={pathname} />)}
      </ul>
      <AccountMenu />
    </nav>
  );
}

function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const triggerRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  // Escape hands focus back to the button that opened the menu.
  const dismiss = useCallback(() => {
    if (ref.current?.contains(document.activeElement)) triggerRef.current?.focus();
    setOpen(false);
  }, []);
  useDismiss(ref, open, dismiss);

  const { level } = levelFromXp(user?.xp ?? 0);
  const streak = activeStreak(user?.streak);

  return (
    <div className="bv-account" ref={ref}>
      <button ref={triggerRef} type="button" className="bv-account-btn" aria-expanded={open} aria-controls="bv-account-menu" title="Account" onClick={() => setOpen((o) => !o)}>
        <Avatar name={user?.name} size={36} />
        <span className="bv-account-text">
          <strong>{user?.name}</strong>
          <small>Level {level}{streak > 1 ? `, ${streak}-day streak` : ''}</small>
        </span>
      </button>
      {open && (
        <div className="bv-pop" id="bv-account-menu">
          <p className="bv-pop-user"><span>{user?.email}</span></p>
          <Link className="bv-menu-item" href="/profile" onClick={close}><User size={16} aria-hidden="true" /> Profile</Link>
          <Link className="bv-menu-item" href="/settings" onClick={close}><Settings size={16} aria-hidden="true" /> Settings</Link>
          <div className="bv-sep" role="separator" />
          <button type="button" className="bv-menu-item" onClick={() => leaveBy(logout)}><LogOut size={16} aria-hidden="true" /> Sign out</button>
        </div>
      )}
    </div>
  );
}

const TAB_LABELS = { dashboard: 'Home', interview: 'Interview', daily: 'Daily', play: 'Play', coding: 'Coding' };
const MOBILE_TABS = ['dashboard', 'interview', 'daily', 'play'];
// On the coding pages Coding takes the place of Play, which moves to More, so the page you are on is always marked.
const tabsFor = (pathname) => (sectionOf(pathname) === 'coding' ? ['dashboard', 'interview', 'daily', 'coding'] : MOBILE_TABS);
const ALL_NAV = [...PRIMARY_NAV, ...SECONDARY_NAV];

function BottomNav({ pathname, onMore, moreOpen }) {
  const tabs = tabsFor(pathname);
  const at = tabs.findIndex((id) => isActive(ALL_NAV.find((n) => n.id === id), pathname));
  const inTabs = at >= 0;
  // First-time setup belongs to no tab, so nothing is marked.
  const inSetup = sectionOf(pathname) === 'onboarding';
  return (
    <nav className="bv-bottomnav" aria-label="Primary">
      {!inSetup && <span className="bv-tab-glide" style={{ '--at': at < 0 ? tabs.length : at }} aria-hidden="true" />}
      {tabs.map((id) => {
        const item = ALL_NAV.find((n) => n.id === id);
        const Icon = item.icon;
        const active = isActive(item, pathname);
        return (
          <Link key={id} href={item.href} className="bv-tab" data-active={active} aria-current={active ? 'page' : undefined}>
            <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
            <span>{TAB_LABELS[id]}</span>
          </Link>
        );
      })}
      <button type="button" className="bv-tab" data-active={!inTabs && !inSetup} aria-haspopup="dialog" aria-expanded={moreOpen} onClick={onMore}>
        <MoreHorizontal size={22} strokeWidth={1.75} aria-hidden="true" />
        <span>More</span>
      </button>
    </nav>
  );
}

function MoreSheet({ open, onClose, onSearch, pathname }) {
  const { user, logout } = useAuth();
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const extra = ALL_NAV.filter((n) => !tabsFor(pathname).includes(n.id));
  return (
    <>
      <div className="bv-sheet-overlay" onClick={onClose} aria-hidden="true" />
      <div className="bv-sheet" role="dialog" aria-modal="true" aria-label="More">
        <div className="bv-sheet-head">
          <div className="bv-pop-user">
            <strong>{user?.name}</strong>
            <span>{user?.email}</span>
          </div>
          <button ref={closeRef} type="button" className="bv-icon-btn" aria-label="Close menu" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <ul className="bv-nav-list">
          {extra.map((item) => <NavLink key={item.id} item={item} pathname={pathname} onNavigate={onClose} />)}
        </ul>
        <div className="bv-sep" role="separator" />
        <button type="button" className="bv-menu-item" onClick={() => { onClose(); onSearch(); }}><Search size={16} aria-hidden="true" /> Search</button>
        <Link className="bv-menu-item" href="/profile" onClick={onClose}><User size={16} aria-hidden="true" /> Profile</Link>
        <Link className="bv-menu-item" href="/settings" onClick={onClose}><Settings size={16} aria-hidden="true" /> Settings</Link>
        <button type="button" className="bv-menu-item" onClick={() => leaveBy(logout)}><LogOut size={16} aria-hidden="true" /> Sign out</button>
      </div>
    </>
  );
}

export function AppShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, savePreferences } = useAuth();
  const [more, setMore] = useState(false);
  const [palette, setPalette] = useState(false);
  const main = useRef(null);
  useArrivals(main);
  const closeMore = useCallback(() => setMore(false), []);
  const closePalette = useCallback(() => setPalette(false), []);
  const openPalette = useCallback(() => setPalette(true), []);

  // Setup answers this browser could not send last time.
  const sent = useRef(false);
  useEffect(() => { if (user && !sent.current) { sent.current = true; sendPrefs(user, savePreferences); } }, [user, savePreferences]);

  // Every link in the menus, whichever menu it is in.
  const onMenuClick = (e) => {
    const link = e.target.closest?.('a[href]');
    if (link && !e.target.closest('#main')) guardClick(e, link.getAttribute('href') === pathname ? null : () => router.push(link.getAttribute('href')));
  };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="bv-shell" onClickCapture={onMenuClick} style={{ '--accent': navFor(pathname).accent }}>
      <a className="bv-skip" href="#main">Skip to content</a>
      <Sidebar pathname={pathname} onSearch={openPalette} />
      <div className="bv-main">
        <main ref={main} className="bv-content" id="main">{children}</main>
        <BottomNav pathname={pathname} moreOpen={more} onMore={() => setMore(true)} />
      </div>
      <MoreSheet open={more} onClose={closeMore} onSearch={openPalette} pathname={pathname} />
      <CommandPalette open={palette} onClose={closePalette} />
    </div>
  );
}

export function FullScreenMessage({ title, body, busy = false, action }) {
  return (
    <div className="bv-fullscreen" role={busy ? 'status' : 'alert'}>
      {busy && <div className="bv-skeleton" aria-hidden="true" />}
      <h1>{title}</h1>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}
