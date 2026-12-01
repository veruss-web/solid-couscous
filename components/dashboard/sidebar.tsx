'use client';

/** Sidebar of the dashboard. Memoized: it only re-renders when the page, the drawer state or the e-mail change,
 *  not on every cart tap or keystroke in the search box (all callbacks passed in must be stable).
 *
 *  Active indicator: a single `.nav-pill` element is moved onto the active button. Its position is written as CSS variables
 *  straight onto the <aside> (no React state, no re-render) and animated by a compositor-only transform in globals.css, so it
 *  slides between items — including down to "Pengaturan" — and stays correct while the page is scrolled (a fixed sidebar is the
 *  one place where framer-motion's shared-layout animation is unreliable). */
import { memo, useLayoutEffect, useRef } from 'react';
import { LogOut, Settings, X } from 'lucide-react';
import { nav } from '@/lib/navigation';
import type { Page } from '@/lib/types';

type SidebarProps = {
  page: Page;
  open: boolean;
  email: string;
  onGo: (page: Page) => void;
  onClose: () => void;
  onSignOut: () => void;
};

function SidebarView({ page, open, email, onGo, onClose, onSignOut }: SidebarProps) {
  const asideRef = useRef<HTMLElement>(null);

  // Place the pill on the active button: after every page change, and whenever the sidebar is resized
  // (breakpoint change, window height — the Settings button sits at the bottom edge).
  useLayoutEffect(() => {
    const aside = asideRef.current;
    if (!aside) return undefined;

    const place = () => {
      const active = aside.querySelector<HTMLElement>('[data-nav-active="true"]');
      if (!active) {
        aside.style.setProperty('--pill-o', '0');
        return;
      }
      const box = aside.getBoundingClientRect();
      const rect = active.getBoundingClientRect();
      // Offsets are relative to the aside's padding box and include its own scroll, so the pill scrolls with the content.
      aside.style.setProperty('--pill-x', `${rect.left - box.left - aside.clientLeft + aside.scrollLeft}px`);
      aside.style.setProperty('--pill-y', `${rect.top - box.top - aside.clientTop + aside.scrollTop}px`);
      aside.style.setProperty('--pill-w', `${rect.width}px`);
      aside.style.setProperty('--pill-h', `${rect.height}px`);
      aside.style.setProperty('--pill-o', '1');
    };

    place();
    // Transitions are enabled one frame after the first placement so the pill never "flies in" on load.
    const frame = requestAnimationFrame(() => {
      aside.dataset.pill = 'ready';
    });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(aside);

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [page]);

  return <aside ref={asideRef} className={open ? 'sidebar open' : 'sidebar'}>
    <span className="nav-pill" aria-hidden="true"/>
    <div className="brand">
      <div className="brand-logo">M</div>
      <div><b>MIEFLOW</b><small>BUSINESS POS</small></div>
      <button className="mobile-close" onClick={onClose} aria-label="Tutup menu"><X/></button>
    </div>
    <nav>{nav.map(([label, key, Icon]) => {
      const active = page === key;
      return <button key={key} className={active ? 'active' : ''} data-nav-active={active ? 'true' : undefined} aria-current={active ? 'page' : undefined} onClick={() => onGo(key)}><Icon size={18}/><span>{label}</span></button>;
    })}</nav>
    <div className="side-bottom">
      <button className={page === 'Settings' ? 'active' : ''} data-nav-active={page === 'Settings' ? 'true' : undefined} aria-current={page === 'Settings' ? 'page' : undefined} onClick={() => onGo('Settings')}><Settings size={18}/>Pengaturan</button>
      <button className="logout" onClick={onSignOut}><LogOut size={18}/>Keluar</button>
      <div className="user"><div>{(email || 'A')[0].toUpperCase()}</div><span><b>{email}</b><small>Authenticated</small></span></div>
    </div>
  </aside>;
}

export const Sidebar = memo(SidebarView);
