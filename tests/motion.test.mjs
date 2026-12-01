import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { load } from './helpers.mjs';

const motion = load('lib/motion');
const scroll = load('lib/smooth-scroll');
const root = process.cwd();
const read = (p) => readFileSync(join(root, p), 'utf8');
const ms = (s) => Math.round(s * 1000);

/* ───────── durations ───────── */

test('every entrance duration sits inside its category band from the motion spec', () => {
  for (const [key, [min, max]] of Object.entries(motion.DURATION_BANDS_MS)) {
    const value = ms(motion.DURATION[key]);
    assert.ok(value >= min && value <= max, `${key}: ${value}ms is outside ${min}–${max}ms`);
  }
});

test('every exit duration sits inside its band and is never slower than the entrance', () => {
  for (const [key, exit] of Object.entries(motion.EXIT_DURATION)) {
    // The brief gives no band for toasts; they only have to stay snappy (≤ the modal band's upper bound).
    const [min, max] = motion.DURATION_BANDS_MS[key] ?? [100, 280];
    assert.ok(ms(exit) >= min && ms(exit) <= max, `${key} exit: ${ms(exit)}ms is outside ${min}–${max}ms`);
    assert.ok(exit <= motion.DURATION[key], `${key}: exit must not be slower than entrance`);
  }
});

test('stagger is monotonic, capped, and safe for bad input', () => {
  assert.equal(motion.stagger(0), 0);
  assert.ok(motion.stagger(2) > motion.stagger(1));
  assert.equal(motion.stagger(1000), 0.28, 'a long list never waits more than the cap');
  assert.equal(motion.stagger(1000, 0.03, 0.24), 0.24);
  assert.equal(motion.stagger(-5), 0);
  assert.equal(motion.stagger(Number.NaN), 0);
});

/* ───────── variants: compositor-only, well-formed ───────── */

const VARIANT_EXPORTS = [
  'pageVariants', 'pageFlatVariants', 'cardVariants', 'listItemVariants', 'listFadeVariants', 'backdropVariants',
  'modalVariants', 'sheetVariants', 'drawerRightVariants', 'drawerLeftVariants', 'dropdownVariants', 'toastVariants',
  'bannerVariants', 'tabContentVariants', 'loadingVariants', 'successVariants',
];
const ALLOWED_PROPS = new Set(['opacity', 'x', 'y', 'scale', 'pointerEvents']);

function resolved(variant, custom) {
  return typeof variant === 'function' ? variant(custom) : variant;
}

test('variants only animate opacity / transform (never layout, shadow or filter properties)', () => {
  for (const name of VARIANT_EXPORTS) {
    const variants = motion[name];
    assert.ok(variants && typeof variants === 'object', `${name} is exported`);
    for (const [state, raw] of Object.entries(variants)) {
      for (const custom of [0, 3, 40]) {
        const v = resolved(raw, custom);
        for (const key of Object.keys(v)) {
          if (key === 'transition') continue;
          assert.ok(ALLOWED_PROPS.has(key), `${name}.${state} animates "${key}", which is not compositor-friendly`);
        }
      }
    }
  }
});

test('every transition has a finite duration and a valid cubic-bezier ease', () => {
  const eases = Object.values(motion.EASE);
  for (const ease of eases) {
    assert.equal(ease.length, 4);
    assert.ok(ease[0] >= 0 && ease[0] <= 1 && ease[2] >= 0 && ease[2] <= 1, 'bezier x control points must be within 0..1');
  }
  for (const name of VARIANT_EXPORTS) {
    for (const [state, raw] of Object.entries(motion[name])) {
      const t = resolved(raw, 2).transition;
      if (!t) continue;
      assert.ok(Number.isFinite(t.duration) && t.duration > 0 && t.duration <= 0.45, `${name}.${state} duration ${t.duration}`);
      assert.ok(Array.isArray(t.ease) && t.ease.length === 4, `${name}.${state} ease`);
    }
  }
});

test('overlay variants define hidden / visible / exit', () => {
  for (const name of ['backdropVariants', 'modalVariants', 'sheetVariants', 'drawerRightVariants', 'drawerLeftVariants', 'dropdownVariants', 'toastVariants', 'bannerVariants', 'pageVariants', 'pageFlatVariants']) {
    for (const state of ['hidden', 'visible', 'exit']) assert.ok(motion[name][state], `${name}.${state}`);
  }
});

test('exit transitions never outlast their entrance', () => {
  for (const name of ['backdropVariants', 'modalVariants', 'sheetVariants', 'drawerRightVariants', 'dropdownVariants', 'toastVariants', 'bannerVariants', 'pageVariants', 'pageFlatVariants']) {
    const enter = motion[name].visible.transition.duration;
    const leave = motion[name].exit.transition.duration;
    assert.ok(leave <= enter, `${name}: exit ${leave}s > enter ${enter}s`);
  }
});

test('page variants for Kasir carry no transform (fixed layers inside a transformed ancestor would be re-anchored)', () => {
  for (const state of ['hidden', 'visible', 'exit']) {
    const keys = Object.keys(motion.pageFlatVariants[state]);
    for (const k of ['x', 'y', 'scale']) assert.ok(!keys.includes(k), `pageFlatVariants.${state}.${k}`);
  }
  assert.ok(Object.keys(motion.pageVariants.hidden).includes('y'), 'regular pages do rise slightly');
});

test('opacity-only list variants leave transform to CSS (hover lifts keep working)', () => {
  for (const custom of [0, 5]) {
    assert.deepEqual(Object.keys(resolved(motion.listFadeVariants.visible, custom)).filter((k) => k !== 'transition'), ['opacity']);
  }
  assert.deepEqual(Object.keys(motion.listFadeVariants.hidden), ['opacity']);
});

test('exiting pages and overlays become non-interactive immediately', () => {
  assert.equal(motion.pageVariants.exit.pointerEvents, 'none');
  assert.equal(motion.pageFlatVariants.exit.pointerEvents, 'none');
});

test('indicator spring is (almost) critically damped so it does not bounce', () => {
  const { stiffness, damping, mass } = motion.SPRING_INDICATOR;
  const ratio = damping / (2 * Math.sqrt(stiffness * mass));
  assert.ok(ratio >= 0.85, `damping ratio ${ratio.toFixed(2)} would visibly overshoot`);
});

/* ───────── smooth scroll ───────── */

test('Lenis config follows the brief: ~0.8–1.0 s, wheel smoothing only, native touch', () => {
  const c = scroll.LENIS_CONFIG;
  assert.ok(c.duration >= 0.8 && c.duration <= 1.0);
  assert.equal(c.smoothWheel, true);
  assert.equal(c.syncTouch, false, 'touch scrolling must stay native');
  assert.equal(c.orientation, 'vertical');
  assert.equal(c.gestureOrientation, 'vertical');
});

test('Lenis easing is an ease-out: monotonic, starts at ~0, lands exactly on 1', () => {
  assert.ok(scroll.lenisEasing(0) < 0.01);
  assert.equal(scroll.lenisEasing(1), 1);
  let prev = -1;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const v = scroll.lenisEasing(t);
    assert.ok(v >= prev && v <= 1);
    prev = v;
  }
  assert.ok(scroll.lenisEasing(0.5) > 0.9, 'most of the distance is covered early (soft landing)');
});

test('smooth scroll only runs for a hovering fine pointer and no reduced-motion preference', () => {
  assert.match(scroll.SMOOTH_SCROLL_MEDIA, /hover: hover/);
  assert.match(scroll.SMOOTH_SCROLL_MEDIA, /pointer: fine/);
  assert.match(scroll.SMOOTH_SCROLL_MEDIA, /prefers-reduced-motion: no-preference/);
});

test('native-scroll selectors cover every area the brief forbids smoothing', () => {
  const list = scroll.NATIVE_SCROLL_SELECTORS;
  for (const required of ['input', 'textarea', 'select', '[data-lenis-prevent]', '[data-scroll="native"]', '.modal', '.order-detail-modal', '.delete-dialog', '.notification-panel', '.ks-ticket', '.ks-sheet', '.sidebar']) {
    assert.ok(list.includes(required), `missing ${required}`);
  }
});

test('every class in the native-scroll list still exists in the components (no stale selectors)', () => {
  const walk = (dir) => readdirSync(join(root, dir)).flatMap((n) => {
    const rel = join(dir, n);
    return statSync(join(root, rel)).isDirectory() ? walk(rel) : rel.endsWith('.tsx') ? [rel] : [];
  });
  const source = walk('components').map(read).join('\n');
  for (const selector of scroll.NATIVE_SCROLL_SELECTORS.filter((s) => s.startsWith('.'))) {
    assert.ok(source.includes(selector.slice(1)), `class ${selector} is not used by any component`);
  }
});

test('shouldUseNativeScroll hands the whole list to matches() and ignores non-elements', () => {
  let seen = '';
  const node = { matches: (q) => { seen = q; return true; } };
  assert.equal(scroll.shouldUseNativeScroll(node), true);
  assert.equal(seen, scroll.NATIVE_SCROLL_SELECTORS.join(','));
  assert.equal(scroll.shouldUseNativeScroll({ matches: () => false }), false);
  assert.equal(scroll.shouldUseNativeScroll(null), false);
  assert.equal(scroll.shouldUseNativeScroll(undefined), false);
  assert.equal(scroll.shouldUseNativeScroll({}), false, 'document / window have no matches()');
});

test('scroll lock is reference-counted and its release is idempotent', () => {
  const events = [];
  const lock = scroll.createScrollLock((locked) => events.push(locked));
  assert.equal(lock.isLocked(), false);
  const a = lock.acquire();
  const b = lock.acquire();
  assert.deepEqual(events, [true], 'only the first acquire locks');
  a();
  a(); // StrictMode runs cleanups twice — must not release b's hold
  assert.equal(lock.isLocked(), true);
  assert.deepEqual(events, [true]);
  b();
  assert.equal(lock.isLocked(), false);
  assert.deepEqual(events, [true, false], 'only the last release unlocks');
  lock.acquire()();
  assert.deepEqual(events, [true, false, true, false]);
});

/* ───────── stylesheet contract (fast.css must stay in charge) ───────── */

test('layout imports motion.css before fast.css, and fast.css stays the last stylesheet', () => {
  const layout = read('app/layout.tsx');
  const css = [...layout.matchAll(/import '\.\/([\w.-]+\.css)'/g)].map((m) => m[1]);
  assert.equal(css[css.length - 1], 'fast.css', 'fast.css must load last');
  assert.ok(css.indexOf('motion.css') !== -1 && css.indexOf('motion.css') < css.indexOf('fast.css'));
});

test('motion.css and the new CSS never use global animation shortcuts', () => {
  const motionCss = read('app/motion.css');
  assert.ok(!/(^|\n)\s*\*\s*[,{]/.test(motionCss), 'no universal selector');
  assert.ok(!/transition:\s*all/.test(motionCss), 'no transition: all');
  assert.ok(!/will-change/.test(motionCss), 'no will-change');
  for (const file of ['app/fast.css', 'app/kasir-menu.css', 'app/motion.css']) {
    assert.ok(!/(^|\n)\s*\*\s*\{[^}]*transition:\s*all/.test(read(file)), `${file}: no global transition: all`);
  }
});

test('fast.css keeps its drawer duration inside the drawer band and keeps reduced motion', () => {
  const fast = read('app/fast.css');
  const rule = fast.match(/\.sidebar,\s*\.ks-side,\s*\.ks-ticket,\s*\.notification-panel\s*\{\s*transition-duration:\s*([\d.]+)s/);
  assert.ok(rule, 'drawer duration rule exists');
  const [min, max] = motion.DURATION_BANDS_MS.drawer;
  assert.ok(ms(Number(rule[1])) >= min && ms(Number(rule[1])) <= max);
  assert.match(fast, /prefers-reduced-motion: reduce/);
});

test('Kasir animations the CSS plays are short, and the drawer exit matches the drawer band', () => {
  const css = read('app/globals.css');
  assert.match(css, /\.ks-side\.ks-closing \.ks-ticket \{ animation: ks-out-right \.25s/);
  for (const name of ['ks-fade-out', 'ks-out-right', 'ks-out-down', 'ks-tile-in', 'ks-pop']) {
    assert.match(css, new RegExp(`@keyframes ${name} `), `keyframes ${name}`);
  }
  const tiles = read('app/kasir-menu.css');
  assert.match(tiles, /animation: ks-tile-in \.2s ease-out backwards/);
  assert.match(tiles, /\.ks-tile:nth-child\(n\+25\)\s*\{\s*animation: none/, 'long menus only animate the first screenful');
});
