'use client';

import { useEffect } from 'react';
import Lenis from 'lenis';
import {
  LENIS_CONFIG,
  SMOOTH_SCROLL_MEDIA,
  createScrollLock,
  lenisEasing,
  shouldUseNativeScroll,
} from '@/lib/smooth-scroll';

/**
 * Global Lenis smooth scroll — ONE instance for the whole signed-in session.
 *
 * Lifecycle
 *  - Created only while SMOOTH_SCROLL_MEDIA matches (mouse/trackpad + no reduced-motion). The media query is
 *    observed, so plugging in a mouse or toggling "reduce motion" creates/destroys the instance live.
 *  - Lenis' own `autoRaf` is NOT used. A single requestAnimationFrame loop drives `lenis.raf()` and goes to
 *    sleep after IDLE_FRAMES without scrolling; a passive wheel listener wakes it. An idle page therefore
 *    costs zero frames (no permanent rAF loop burning battery).
 *  - destroy() + listener removal on unmount (and on every StrictMode re-mount), so nothing leaks.
 *
 * What it never touches: touch scrolling (syncTouch:false), inputs, modals, drawers, the ticket, and the Kasir
 * page — see NATIVE_SCROLL_SELECTORS in lib/smooth-scroll.ts. Add data-lenis-prevent to any new inner scroller.
 */

const IDLE_FRAMES = 45; // ≈ 0.75 s at 60 fps after the last scroll activity

let instance: Lenis | null = null;

const lock = createScrollLock((locked) => {
  if (!instance) return;
  if (locked) instance.stop();
  else instance.start();
});

/** Jump to the top without animation (used when the page changes, so every page opens at a consistent position). */
export function scrollToTop() {
  if (typeof window === 'undefined') return;
  if (instance) instance.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo(0, 0);
}

/**
 * Freeze page scrolling while an overlay is open. Reference-counted, so stacked overlays are safe.
 * Wheel events over the dimmed backdrop are swallowed instead of scrolling the page underneath;
 * scrollable content *inside* the overlay keeps scrolling natively.
 */
export function useScrollLock(active = true) {
  useEffect(() => {
    if (!active) return undefined;
    return lock.acquire();
  }, [active]);
}

export function SmoothScroll() {
  useEffect(() => {
    const media = window.matchMedia(SMOOTH_SCROLL_MEDIA);
    let lenis: Lenis | null = null;
    let raf = 0;
    let idle = 0;

    const tick = (time: number) => {
      if (!lenis) {
        raf = 0;
        return;
      }
      lenis.raf(time);
      if (lenis.isScrolling) idle = 0;
      raf = ++idle <= IDLE_FRAMES ? requestAnimationFrame(tick) : 0;
    };

    const wake = () => {
      idle = 0;
      if (!raf && lenis) raf = requestAnimationFrame(tick);
    };

    const enable = () => {
      if (lenis) return;
      lenis = new Lenis({ ...LENIS_CONFIG, easing: lenisEasing, prevent: shouldUseNativeScroll });
      instance = lenis;
      if (lock.isLocked()) lenis.stop();
      window.addEventListener('wheel', wake, { passive: true, capture: true });
    };

    const disable = () => {
      if (!lenis) return;
      window.removeEventListener('wheel', wake, true);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      lenis.destroy();
      if (instance === lenis) instance = null;
      lenis = null;
    };

    const sync = () => (media.matches ? enable() : disable());
    sync();
    media.addEventListener('change', sync);

    return () => {
      media.removeEventListener('change', sync);
      disable();
    };
  }, []);

  return null;
}
