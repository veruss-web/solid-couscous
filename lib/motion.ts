/**
 * MIEFLOW motion system — one source of truth for every animation in the app.
 *
 * Rules this file enforces:
 *  - Only compositor-friendly properties are animated (opacity, transform: x / y / scale).
 *    Never width / height / top / left / box-shadow / filter.
 *  - Every duration sits inside the band of its category (see DURATION / EXIT_DURATION and
 *    tests/motion.test.mjs, which fails the build if a value drifts out of its band).
 *  - Exits are never slower than entrances, so closing something never makes the cashier wait.
 *  - One easing family: a soft ease-out for entrances, a gentle ease-in for exits.
 *  - prefers-reduced-motion is handled once, globally, by <MotionRoot> (framer `reducedMotion="user"`)
 *    and by app/fast.css for CSS animations — nothing here needs to branch on it.
 *
 * This module is pure data (no React, no framer runtime import) so it can be unit tested in Node.
 */
import type { Transition, Variants } from 'framer-motion';

type Bezier = [number, number, number, number];

/** Easing curves. `success` has a single, gentle overshoot (no repeated bounce). */
export const EASE = {
  out: [0.22, 1, 0.36, 1] as Bezier,
  in: [0.4, 0, 1, 1] as Bezier,
  inOut: [0.65, 0, 0.35, 1] as Bezier,
  success: [0.34, 1.32, 0.64, 1] as Bezier,
};

/** Entrance durations in seconds. Bands (ms): press 100–150, micro 100–180, dropdown 160–220,
 *  modal 200–280, drawer 250–320, page 180–240, card 200–350. */
export const DURATION = {
  press: 0.12,
  micro: 0.16,
  dropdown: 0.2,
  modal: 0.24,
  drawer: 0.28,
  page: 0.2,
  card: 0.28,
  toast: 0.22,
  success: 0.3,
} as const;

/** Exit durations in seconds — same bands, always <= the matching entrance. */
export const EXIT_DURATION = {
  dropdown: 0.16,
  modal: 0.2,
  drawer: 0.25,
  page: 0.18,
  toast: 0.18,
} as const;

/** Acceptable band per category, in milliseconds. Used by the tests as the contract. */
export const DURATION_BANDS_MS = {
  press: [100, 150],
  micro: [100, 180],
  dropdown: [160, 220],
  modal: [200, 280],
  drawer: [250, 320],
  page: [180, 240],
  card: [200, 350],
} as const;

/** Near-critically-damped spring (damping ratio ≈ 0.88 → <1% overshoot) for shared-layout indicators. */
export const SPRING_INDICATOR: Transition = { type: 'spring', stiffness: 520, damping: 38, mass: 0.9 };

/** Delay for the n-th item of a list. Capped so a long list never makes the user wait. */
export function stagger(index: number, step = 0.035, cap = 0.28): number {
  const i = Number.isFinite(index) ? Math.max(0, index) : 0;
  return Math.min(i * step, cap);
}

const enter = (duration: number): Transition => ({ duration, ease: EASE.out });
const leave = (duration: number): Transition => ({ duration, ease: EASE.in });

/* ───────────────────────── Page ─────────────────────────
 * Entrance is a short fade + 8px rise. Exit is opacity-only and non-interactive.
 * `pageFlatVariants` has no transform at all: Kasir contains position:fixed layers
 * (dock, ticket drawer, receipt) and a transformed ancestor would re-anchor them mid-animation. */
export const pageVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: enter(DURATION.page) },
  exit: { opacity: 0, pointerEvents: 'none', transition: leave(EXIT_DURATION.page) },
};

export const pageFlatVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: enter(DURATION.page) },
  exit: { opacity: 0, pointerEvents: 'none', transition: leave(EXIT_DURATION.page) },
};

/* ───────────────────── Cards & lists ───────────────────── */
export const cardVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: (index: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { ...enter(DURATION.card), delay: stagger(index) },
  }),
};

/** Denser rows (orders, inventory, customers): smaller travel, quicker stagger. */
export const listItemVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: (index: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { ...enter(DURATION.card - 0.03), delay: stagger(index, 0.03, 0.24) },
  }),
};

/** Opacity-only rows, for elements whose CSS owns `transform` (e.g. a `:hover { transform }` lift): framer leaves an inline
 *  `transform: none` behind after a y-animation, which would silently disable that hover. */
export const listFadeVariants: Variants = {
  hidden: { opacity: 0 },
  visible: (index: number = 0) => ({
    opacity: 1,
    transition: { ...enter(DURATION.card - 0.06), delay: stagger(index, 0.025, 0.2) },
  }),
};

/* ───────────────────── Overlays ───────────────────── */
export const backdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: enter(DURATION.modal) },
  exit: { opacity: 0, transition: leave(EXIT_DURATION.modal) },
};

/** Centered dialog: fade + 14px rise + 2% scale. */
export const modalVariants: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  visible: { opacity: 1, y: 0, scale: 1, transition: enter(DURATION.modal) },
  exit: { opacity: 0, y: 8, scale: 0.985, transition: leave(EXIT_DURATION.modal) },
};

/** Bottom sheet / form sheet: travels further so it reads as "coming from the edge". */
export const sheetVariants: Variants = {
  hidden: { opacity: 0, y: 28 },
  visible: { opacity: 1, y: 0, transition: enter(DURATION.drawer) },
  exit: { opacity: 0, y: 20, transition: leave(EXIT_DURATION.drawer) },
};

export const drawerRightVariants: Variants = {
  hidden: { x: '100%' },
  visible: { x: 0, transition: enter(DURATION.drawer) },
  exit: { x: '100%', transition: leave(EXIT_DURATION.drawer) },
};

export const drawerLeftVariants: Variants = {
  hidden: { x: '-100%' },
  visible: { x: 0, transition: enter(DURATION.drawer) },
  exit: { x: '-100%', transition: leave(EXIT_DURATION.drawer) },
};

/** Anchored dropdown (notifications, pickers). Set `transform-origin` in CSS to the anchor corner. */
export const dropdownVariants: Variants = {
  hidden: { opacity: 0, y: -6, scale: 0.98 },
  visible: { opacity: 1, y: 0, scale: 1, transition: enter(DURATION.dropdown) },
  exit: { opacity: 0, y: -4, scale: 0.99, transition: leave(EXIT_DURATION.dropdown) },
};

/** Floating status messages (toast, "new notification" flash). */
export const toastVariants: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.98 },
  visible: { opacity: 1, y: 0, scale: 1, transition: enter(DURATION.toast) },
  exit: { opacity: 0, y: 10, scale: 0.99, transition: leave(EXIT_DURATION.toast) },
};

/** Banners that drop in from the top edge (new-notification flash). */
export const bannerVariants: Variants = {
  hidden: { opacity: 0, y: -18, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: enter(DURATION.toast) },
  exit: { opacity: 0, y: -12, scale: 0.98, transition: leave(EXIT_DURATION.toast) },
};

/* ───────────────────── Content & feedback ───────────────────── */
export const tabContentVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: enter(DURATION.micro + 0.02) },
  exit: { opacity: 0, transition: leave(DURATION.micro) },
};

export const loadingVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: enter(DURATION.page) },
  exit: { opacity: 0, transition: leave(EXIT_DURATION.page) },
};

/** Success tick: pops in once, slightly after its container, with one gentle overshoot. */
export const successVariants: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  visible: { opacity: 1, scale: 1, transition: { duration: DURATION.success, ease: EASE.success, delay: 0.08 } },
};

/** Spread onto a framer `motion.button` for press feedback. Plain <button>s already get
 *  the same feel from the `:active` rule in app/fast.css — do not use both on one element. */
export const pressable = {
  whileTap: { scale: 0.97 },
  transition: { duration: DURATION.press, ease: EASE.out },
};
