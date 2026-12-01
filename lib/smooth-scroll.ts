/**
 * Pure configuration + logic for the Lenis smooth-scroll layer (components/motion/smooth-scroll.tsx).
 * Kept free of React / Lenis imports so it is unit-testable in Node (tests/motion.test.mjs).
 *
 * Design decisions
 *  - Lenis only runs on devices with a real pointer that can hover (mouse / trackpad) and only when the
 *    person has not asked for reduced motion. Phones and tablets keep 100 % native touch scrolling.
 *  - Lenis smooths the *page* scroll only. Anything that scrolls on its own (modals, drawers, the
 *    notification list, the ticket, text fields …) is listed in NATIVE_SCROLL_SELECTORS and is left alone.
 *  - Kasir (data-scroll="native") is intentionally excluded: it is the performance-critical screen and
 *    its menu grid + ticket already scroll natively and instantly.
 */

/** Lenis options (excluding easing/prevent, which carry functions and are attached by the component). */
export const LENIS_CONFIG = {
  duration: 0.9,
  smoothWheel: true,
  wheelMultiplier: 1,
  touchMultiplier: 1,
  syncTouch: false,
  orientation: 'vertical',
  gestureOrientation: 'vertical',
} as const;

/** Expo-out: fast start, long soft landing. Same curve family as Lenis' default, kept explicit so it is reviewable. */
export function lenisEasing(t: number): number {
  return Math.min(1, 1.001 - Math.pow(2, -10 * t));
}

/** Smooth scrolling is enabled only while this media query matches. */
export const SMOOTH_SCROLL_MEDIA = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

/** Elements (and everything inside them) that must keep native scrolling. */
export const NATIVE_SCROLL_SELECTORS = [
  // explicit opt-out hooks
  '[data-lenis-prevent]',
  '[data-scroll="native"]',
  // text entry
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  // overlays & panels with their own scroll
  '.modal',
  '.delete-dialog',
  '.order-detail-modal',
  '.orders-period-sheet',
  '.orders-sort-sheet',
  '.notification-panel',
  '.notification-detail-modal',
  '.cx-pick-menu',
  // kasir surfaces and the sidebar (scrolls itself on short screens)
  '.ks-ticket',
  '.ks-sheet',
  '.sidebar',
] as const;

const NATIVE_SCROLL_QUERY = NATIVE_SCROLL_SELECTORS.join(',');

type MatchableNode = { matches?: (selector: string) => boolean } | null | undefined;

/**
 * Lenis `prevent` callback: return true to let the browser scroll natively for this node.
 * Lenis calls it for every node on the wheel event's path, so it must stay cheap — a single `matches`.
 * Non-element nodes on the path (document, window) have no `matches` and are ignored.
 */
export function shouldUseNativeScroll(node: MatchableNode): boolean {
  if (!node || typeof node.matches !== 'function') return false;
  return node.matches(NATIVE_SCROLL_QUERY);
}

/**
 * Reference-counted scroll lock. Overlays acquire it while open; the first acquire locks, the last
 * release unlocks. `acquire()` returns an idempotent release function (safe with React StrictMode).
 */
export function createScrollLock(onChange: (locked: boolean) => void) {
  let count = 0;
  return {
    acquire(): () => void {
      let released = false;
      count += 1;
      if (count === 1) onChange(true);
      return () => {
        if (released) return;
        released = true;
        count -= 1;
        if (count === 0) onChange(false);
      };
    },
    isLocked(): boolean {
      return count > 0;
    },
  };
}
