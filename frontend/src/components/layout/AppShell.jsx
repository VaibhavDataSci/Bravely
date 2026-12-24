"use client";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Flame, LogOut, Mic, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Search, Settings, Sparkles, User, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { activeStreak, levelFromXp, practisedToday } from '@/lib/progress';
import { CommandPalette } from './CommandPalette';
import { PRIMARY_NAV, SECONDARY_NAV, navFor, sectionOf, titleFor } from './navConfig';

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
        style={{ '--item-accent': item.accent }}
        onClick={onNavigate}
      >
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
        <span className="bv-nav-label">{item.label}</span>
      </Link>
    </li>
  );
}

// Today's goal: one practice session keeps the streak. Wording stays calm, never guilt-driven.
function DailyGoal({ user }) {
  const done = practisedToday(user?.streak);
  const streak = activeStreak(user?.streak);
  return (
    <div className="bv-goal">
      <strong>{done ? 'Today’s goal done' : 'Today’s goal'}</strong>
      {done ? `Streak safe at ${streak} ${streak === 1 ? 'day' : 'days'}.` : 'One short session keeps your streak going.'}
      <div className="bv-progress" style={{ marginTop: 10 }} aria-hidden="true"><span style={{ width: done ? '100%' : '0%' }} /></div>
    </div>
  );
}

function Sidebar({ pathname, user }) {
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

  return (
    <nav className="bv-sidebar" aria-label="Primary" data-collapsed={collapsed}>
      <div className="bv-sidebar-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="bv-logo" src="/brand/bravely-mark.png" alt="" />
        <span className="bv-wordmark bv-nav-label">Bravely</span>
      </div>
      <div className="bv-nav-group">Practice</div>
      <ul className="bv-nav-list">
        {PRIMARY_NAV.map((item) => <NavLink key={item.id} item={item} pathname={pathname} />)}
      </ul>
      <div className="bv-nav-group">Progress</div>
      <ul className="bv-nav-list">
        {SECONDARY_NAV.map((item) => <NavLink key={item.id} item={item} pathname={pathname} />)}
      </ul>
      <div className="bv-sidebar-foot">
        <DailyGoal user={user} />
        <button type="button" className="bv-nav-item bv-collapse" onClick={toggle} aria-pressed={collapsed} style={{ border: 0, background: 'none', font: 'inherit', cursor: 'pointer', width: '100%' }}>
          {collapsed ? <PanelLeftOpen size={18} strokeWidth={1.75} aria-hidden="true" /> : <PanelLeftClose size={18} strokeWidth={1.75} aria-hidden="true" />}
          <span className="bv-nav-label">Collapse</span>
          {collapsed && <span className="sr-only">Expand sidebar</span>}
        </button>
      </div>
    </nav>
  );
}

function Toolbar({ pathname, onSearch }) {
  const { user, logout } = useAuth();
  const [menu, setMenu] = useState(null);
  const ref = useRef(null);
  const close = useCallback(() => setMenu(null), []);
  useDismiss(ref, menu !== null, close);

  const nav = navFor(pathname);
  const initial = user?.name ? user.name.charAt(0).toUpperCase() : '?';
  const toggle = (name) => setMenu((current) => (current === name ? null : name));
  const streak = activeStreak(user?.streak);
  const safe = practisedToday(user?.streak);
  const { level, xpIntoLevel, xpForNext } = levelFromXp(user?.xp ?? 0);

  return (
    <header className="bv-toolbar">
      <div className="bv-toolbar-title">
        <h1>{titleFor(pathname)}</h1>
      </div>

      <div className="bv-toolbar-right" ref={ref}>
        <button type="button" className="bv-search" onClick={onSearch} aria-keyshortcuts="Control+K Meta+K">
          <Search size={15} aria-hidden="true" />
          <span className="bv-search-label">Search</span>
          <kbd className="bv-kbd" aria-hidden="true">Ctrl K</kbd>
        </button>

        <Link href="/dashboard" className="bv-chip" data-tone="streak" data-safe={safe} title={safe ? 'Practised today' : 'Practise today to keep your streak'}>
          <Flame size={15} aria-hidden="true" />
          <span aria-hidden="true">{streak}</span>
          <span className="sr-only">{streak}-day streak{safe ? ', practised today' : ''}</span>
        </Link>
        <Link href="/dashboard" className="bv-chip" data-tone="level" title={`${xpIntoLevel} of ${xpForNext} XP to level ${level + 1}`}>
          <Sparkles size={15} aria-hidden="true" />
          <span>Lv {level}</span>
        </Link>

        {nav.action && (
          <Link className="bv-btn bv-btn--primary bv-btn--sm bv-hide-sm" href={nav.action.href}>{nav.action.label}</Link>
        )}

        <div className="bv-popwrap">
          <button
            type="button"
            className="bv-icon-btn"
            aria-label="Notifications"
            aria-haspopup="dialog"
            aria-expanded={menu === 'notifications'}
            onClick={() => toggle('notifications')}
          >
            <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
          {menu === 'notifications' && (
            <div className="bv-pop" role="dialog" aria-label="Notifications">
              <p className="bv-pop-title">Notifications</p>
              <p className="bv-pop-empty">You&apos;re all caught up. Reports and peer requests will show up here.</p>
            </div>
          )}
        </div>

        <div className="bv-popwrap">
          <button
            type="button"
            className="bv-avatar"
            aria-label="Account menu"
            aria-haspopup="menu"
            aria-expanded={menu === 'account'}
            onClick={() => toggle('account')}
          >
            {initial}
          </button>
          {menu === 'account' && (
            <div className="bv-pop" role="menu" aria-label="Account">
              <div className="bv-pop-user">
                <strong>{user?.name}</strong>
                <span>{user?.email}</span>
              </div>
              <Link className="bv-menu-item" role="menuitem" href="/profile" onClick={close}>
                <User size={16} aria-hidden="true" /> Profile
              </Link>
              <Link className="bv-menu-item" role="menuitem" href="/settings" onClick={close}>
                <Settings size={16} aria-hidden="true" /> Settings
              </Link>
              <div className="bv-sep" role="separator" />
              <button type="button" className="bv-menu-item" role="menuitem" onClick={logout}>
                <LogOut size={16} aria-hidden="true" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

const TAB_LABELS = { dashboard: 'Home', interview: 'Interview', daily: 'Daily', peer: 'Peers', coding: 'Code' };
const MOBILE_TABS = ['dashboard', 'interview'];
const MOBILE_TABS_RIGHT = ['daily'];

function BottomNav({ pathname, onMore }) {
  const tab = (id) => {
    const item = PRIMARY_NAV.find((n) => n.id === id);
    const Icon = item.icon;
    const active = isActive(item, pathname);
    return (
      <Link key={id} href={item.href} className="bv-tab" data-active={active} aria-current={active ? 'page' : undefined} style={{ '--item-accent': item.accent }}>
        <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
        <span>{TAB_LABELS[id]}</span>
      </Link>
    );
  };
  return (
    <nav className="bv-bottomnav" aria-label="Primary">
      {MOBILE_TABS.map(tab)}
      <Link href="/solo-select" className="bv-tab-cta" aria-label="Start practising"><Mic size={22} aria-hidden="true" /></Link>
      {MOBILE_TABS_RIGHT.map(tab)}
      <button type="button" className="bv-tab" aria-haspopup="dialog" onClick={onMore}>
        <MoreHorizontal size={20} aria-hidden="true" />
        <span>More</span>
      </button>
    </nav>
  );
}

function MoreSheet({ open, onClose, pathname }) {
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
  const extra = [...PRIMARY_NAV.filter((n) => !MOBILE_TABS.includes(n.id) && !MOBILE_TABS_RIGHT.includes(n.id)), ...SECONDARY_NAV];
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
        <Link className="bv-menu-item" href="/profile" onClick={onClose}><User size={16} aria-hidden="true" /> Profile</Link>
        <Link className="bv-menu-item" href="/settings" onClick={onClose}><Settings size={16} aria-hidden="true" /> Settings</Link>
        <button type="button" className="bv-menu-item" onClick={logout}><LogOut size={16} aria-hidden="true" /> Sign out</button>
      </div>
    </>
  );
}

export function AppShell({ children }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const [more, setMore] = useState(false);
  const [palette, setPalette] = useState(false);
  const closeMore = useCallback(() => setMore(false), []);
  const closePalette = useCallback(() => setPalette(false), []);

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
    <div className="bv-shell" style={{ '--accent': navFor(pathname).accent }}>
      <a className="bv-skip" href="#main">Skip to content</a>
      <Sidebar pathname={pathname} user={user} />
      <div className="bv-main">
        <Toolbar pathname={pathname} onSearch={() => setPalette(true)} />
        <main className="bv-content" id="main">{children}</main>
        <BottomNav pathname={pathname} onMore={() => setMore(true)} />
      </div>
      <MoreSheet open={more} onClose={closeMore} pathname={pathname} />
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
