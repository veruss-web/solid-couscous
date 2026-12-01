# Architecture

## Overview

```text
app/layout.tsx           fonts, metadata, global CSS
app/page.tsx             auth gate
   ├─ not configured  →  <ConfigError/>
   ├─ no session      →  <Login/>          sign in, or "Lupa password": email → emailed code
   ├─ recovery        →  <ResetPassword/>  code accepted, the client picks a new password
   └─ session         →  <Dashboard session=…/>
                            ├─ sidebar + top bar + universal search + notification center
                            └─ one screen at a time (components/screens/*)
```

The whole UI is a client-side application (`'use client'`) that talks to Supabase directly. There are no custom API routes:
authorization is enforced by Row Level Security and by the `create_sale` database function.

## Modules

| Path | Responsibility |
|---|---|
| `app/page.tsx` | Reads the Supabase session and chooses between Login, ConfigError, ResetPassword and Dashboard. Holds the "recovery" flag (mirrored in `sessionStorage`) so a client who typed the emailed code stays on the new-password form instead of reaching the dashboard |
| `components/auth/login.tsx` | Sign-in, forgot-password (email → 6-digit code, `resetPasswordForEmail` + `verifyOtp`) and the new-password form (`updateUser`) with its strength meter; the missing-configuration notice |
| `components/dashboard/dashboard.tsx` | Owns all domain state, loads data, subscribes to realtime changes, handles create/update/delete, notifications, navigation |
| `components/dashboard/global-search.tsx` | Results of the universal search in the top bar |
| `components/screens/*` | Presentational screens. They receive data and callbacks as props and hold only UI state |
| `components/overview/sales-chart.tsx` | SVG revenue chart of the Overview hero (monotone curve, previous period dashed; hover / click-to-pin / keyboard, revenue ↔ transactions) |
| `components/analytics/*` | Analisa parts: `trend-chart` (interactive area / bar chart), `widgets` (KPI card with sparkline, busy hours, payment donut, best sellers). Styles: `app/analisa.css` (prefix `an-`) |
| `components/pos/*` | Kasir parts: `menu-tile` (menu card with stepper), `ticket` (order ticket and payment), `receipt-sheet` (receipt after payment) |
| `components/screens/product-form.tsx` | Full-page add / edit product form (replaces the old modal): live preview, inline validation, local photo preview |
| `components/shared/modal.tsx` | Category / customer form dialog and the delete confirmation dialog |
| `components/shared/option-sheet.tsx` | Single-choice bottom sheet (period, payment method, status) used by Riwayat Transaksi |
| `components/shared/primitives.tsx` | `Kpi`, `Actions`, `Empty`, `Field` |
| `components/shared/customer-picker.tsx` | Searchable customer selector used at checkout |
| `lib/types.ts` | Domain types shared by every module |
| `lib/customers.ts` | Pure logic: parse customer order targets, match them to completed orders (unit-tested) |
| `lib/format.ts` | `money()` (IDR) |
| `lib/auth.ts` | Pure logic of the auth screens: `cleanCode` (keeps leading zeros), `passwordChecks` / `passwordStrength`, `formatCountdown`, `throttleSeconds`, `friendlyAuthError` (unit-tested) |
| `lib/products.ts` | Pure logic of the product form: money field, the single validator `parseDraft` (unit-tested) |
| `lib/inventory.ts` | `levelOf` / `LOW_STOCK` (the one definition of "menipis") and the sort comparator (unit-tested) |
| `lib/analytics.ts` | Pure logic of Analisa: `analyze` (range, previous period, buckets, hours, payments, products), `pct`, `presetRange`, `toCsv` (unit-tested) |
| `lib/chart-path.ts` | SVG helpers shared by both charts: `smoothPath`, `niceScale`, `axisTicks` (unit-tested) |
| `lib/overview.ts` | Sales series (running per hour / per day vs previous period), top products, restock list, `timeAgo` (unit-tested) |
| `lib/pos.ts` | Cart maths, change, `quickCashAmounts`, `filterMenu`, `menuCategories` (unit-tested) |
| `lib/receipt.ts` | `receiptCss()` (the only receipt stylesheet, used by the on-screen sheet and the print window) and `printReceipt()` |
| `lib/payments.ts` | Payment-method labels and tones, including the legacy `qris` / `card` values (unit-tested) |
| `lib/navigation.ts` | Sidebar items, page titles and descriptions |
| `lib/store.ts` | Receipt store profile (`NEXT_PUBLIC_STORE_*`) |
| `lib/product-images.ts` | Product photo upload to the `product-images` bucket |
| `lib/supabase.ts` | Supabase client, `ensureFreshSession`, `runWithAuthRetry`, `friendlySupabaseError` |

## Data flow

1. `Dashboard` calls `load()` once after mount. Every query is filtered with `owner_id = <user id>`; RLS enforces the same on the server.
2. Relations are joined **on the client** (category → product, customer → order) from the freshly loaded lists.
3. Realtime subscribes to `orders` and `order_items`, and (in a separate channel) to `products` and `categories`. A catalog change from Produk/Kasir or another device re-reads products + categories, so the customer form's menu picker always shows the current menu. The catalog is also re-read when the tab regains focus and when the customer form opens, so this works even if Realtime is not enabled for those tables (migration `004_realtime_catalog.sql` enables it). Other tables are refreshed by `load()` or by the local update that follows each write.
4. Writes go through `runWithAuthRetry`, which refreshes the session and retries once when an auth-looking error occurs.
5. After a **delete**, local state mirrors the database's `ON DELETE SET NULL`: deleting a category clears `category_id` on its
   products, deleting a customer clears `customer_id` on their orders, deleting a product clears `product_id` on its order items.
   Without this, stale labels would remain until the next reload.

## Checkout

`POS` calls the `create_sale` RPC with the cart. The function runs in one transaction: it locks the product rows, checks ownership,
stock and the paid amount, creates the order and its items, decrements stock, and writes stock movements. The client then
fetches the order items and opens the receipt sheet. Valid payment methods are `cash`, `ewallet` and `atm`.

The cart is state of `Dashboard`, not of `POS`: adding an item already takes its stock (`adjust_product_stock`), so a cart that disappeared when you left Kasir
would leave that stock missing. `create_sale` therefore neither decrements stock nor compares it with the order size.

## CSS gotchas

- Never put `overflow-x: hidden` on an ancestor of a sticky element: it turns the other axis into `auto` and silently disables `position: sticky`. Use `overflow-x: clip`.
- `.open` and `.danger` are global classes with rules (and `!important`). Prefix state classes (`ks-open`, `pf-…`).
- Do not wrap fixed / mobile-drawer content in `<aside>`: the mobile sidebar rules hit every `aside` inside `.shell`.

## Stock adjustments

`Inventory` updates stock with a compare-and-swap (`update … where stock = <value shown on screen>`). If another device changed the
stock in the meantime, nothing is written, the screen is refreshed with the latest value and the user is asked to repeat the
adjustment. This prevents a manual adjustment from overwriting a sale.

The Inventory list does **not** re-sort when a stock number changes: row order and the "Perlu perhatian" strip are frozen on a snapshot
(`useFrozenIds`) that is recomputed only when the filter, sort, search or product list changes, or when the user presses *Perbarui urutan*.
Numbers, bars and status badges stay live. Sorting on live stock made a row jump away from under the cursor after +1 / +10.

## Product form

`Dashboard` keeps `productForm: { product: Product | null } | null`. While it is set, `renderPage()` shows `ProductForm` instead of the current page
(the sidebar and the `page` state are untouched, so closing the form returns to where it was opened: Produk or Inventory). The form validates with
`parseDraft` (`lib/products.ts`) and hands typed `ProductInput` to `saveProduct`. A picked photo is compressed in the browser and kept as a local WebP
data URL; `saveProduct` uploads it only on save, so cancelling never leaves files in the bucket. Errors thrown by `saveProduct` are shown inside the form.

## Styling

`app/globals.css` is a single ordered cascade of refinements. Later rules override earlier ones on purpose, so the file must not be
reordered or split without re-checking every screen. When changing a style, edit the **last** rule that matches the selector rather
than appending another override. The v0.2.0 clean-up and the one after the product-form change removed rules that could never match and declarations that were always overridden;
see the [changelog](../CHANGELOG.md) for how rendering equivalence was verified. New styles for the product form use the `pf-` prefix and the shared `--pm-*` tokens.

The stylesheet also respects `prefers-reduced-motion` and provides a keyboard focus ring for controls without their own focus style.

## Motion system

One system, one vocabulary. Everything that moves is built from the same tokens, so the app has a single motion identity.

| File | Role |
|---|---|
| `lib/motion.ts` | Pure data: `DURATION` / `EXIT_DURATION`, `EASE`, `stagger()`, and every framer-motion variant (`pageVariants`, `cardVariants`, `modalVariants`, `sheetVariants`, `dropdownVariants`, `toastVariants`, `successVariants`, …). No React, so it is unit-tested (`tests/motion.test.mjs`). |
| `lib/smooth-scroll.ts` | Pure data + logic for the Lenis layer: config, the media query, the native-scroll selector list, the reference-counted scroll lock. |
| `components/motion/motion-root.tsx` | `<MotionConfig reducedMotion="user">` around the whole app (login, reset, dashboard). |
| `components/motion/smooth-scroll.tsx` | The single Lenis instance, `scrollToTop()`, and the `useScrollLock()` hook. |
| `components/motion/reveal.tsx` | `<Reveal as="section" index={n}>`: staggered entrance of a screen's top-level blocks, rendered as the element itself (no extra wrapper). |
| `components/shared/fade-image.tsx` | `<img>` that fades in after decoding (attribute-based, no extra render per image). |
| `app/motion.css` | The few CSS rules that belong to the system (Lenis base, `.page-stage`, image fade). Loaded before `fast.css`; `fast.css` stays last. |

**Rules** (the tests enforce the numbers):
- Animate `opacity` and `transform` (x / y / scale) only. Never layout properties, `box-shadow` or `filter`.
- Durations stay inside their band: button 100–150 ms, micro 100–180, dropdown 160–220, modal 200–280, drawer 250–320, page 180–240, card 200–350. An exit is never slower than its entrance.
- No `will-change`, no `transition: all`, no universal selectors, no infinite animations.
- Reduced motion is handled once: `MotionRoot` for framer, the `prefers-reduced-motion` block in `fast.css` for CSS.

**Page transitions** (`dashboard.tsx`): the active screen sits in `<div class="page-stage"><AnimatePresence mode="popLayout">`. The new page enters at once (fade + 8 px); the old page is lifted out of the flow and fades for 180 ms, so nothing ever waits for it or for a lazy chunk. The key is `page:loading|ready`, so it only changes on navigation and once when the first load finishes. Kasir uses `pageFlatVariants` (opacity only): it contains `position: fixed` layers (dock, ticket, receipt) and a transformed ancestor would re-anchor them mid-animation. Every page opens at the top (`scrollToTop()` in a layout effect, before paint).

**Smooth scrolling (Lenis).** One instance, created in `<SmoothScroll/>` (mounted by the dashboard), driven by a single `requestAnimationFrame` loop that goes to sleep when idle (no `autoRaf`; an idle page costs zero frames).
- On only for a hovering fine pointer without reduced motion (`SMOOTH_SCROLL_MEDIA`, observed live). Phones and tablets keep 100 % native touch scrolling, and Lenis is not even created there.
- Kasir is native by design: `<main data-scroll="native">` while `page === 'POS'`.
- Anything that scrolls on its own is native: inputs, modals, drawers, the notification panel, the ticket, the sidebar (`NATIVE_SCROLL_SELECTORS`). **A new inner scroller needs `data-lenis-prevent`** (or an entry in that list; a test fails if a listed class no longer exists).
- Overlays call `useScrollLock()` while mounted: wheel events over the dimmed backdrop are swallowed instead of scrolling the page underneath. It is reference-counted, so stacked overlays are safe. The existing `body.style.overflow` locks are untouched.

**Sidebar indicator.** `.nav-pill` is measured onto the active button (CSS variables written on the `<aside>`, no React state) and animated with a compositor-only transform, so it slides between items, down to "Pengaturan". It is deliberately not a framer `layoutId`: shared-layout animation inside a `position: fixed` element drifts when the page scroll changes during the animation, and navigation resets the scroll.

**Kasir.** Nothing in the order flow waits for an animation. The ticket drawer exit is CSS (`.ks-closing`, 250 ms) while `ticketOpen` still flips to `false` at once; it is skipped after payment and at ≥ 1280 px. Tiles fade in when they are *created* (category switch, search, first load; only the first 24, via `nth-child(n+25)`), and quantity badges re-key (`key={qty}`) to replay a 160 ms pop. Both use opacity plus the individual `translate` / `scale` properties, which compose with the hover `transform` and the `:active` `scale` from `fast.css`.

**Gotchas**
- After a y-animation framer leaves an inline `transform: none`, which silently disables a CSS `:hover { transform }` on that element. Use `listFadeVariants` (opacity only) for elements whose CSS owns `transform` (`.transaction-card`).
- `AnimatePresence` must wrap the conditional (`<AnimatePresence>{open && <X key="x"/>}</AnimatePresence>`), never sit inside it, or the exit never plays.
- Give each conditional child of an `AnimatePresence` its own `key`.

**Recipes**
- New dialog: backdrop `variants={backdropVariants}` with `initial="hidden" animate="visible" exit="exit"`, panel `variants={modalVariants}` (or `sheetVariants`) with no `initial`/`animate` of its own (it inherits the labels), and `useScrollLock()` in the component.
- New screen: wrap its top-level blocks in `<Reveal index={n}>`; it gets the page transition for free.
- New list: `variants={listItemVariants} custom={index} initial="hidden" animate="visible"` on each row. The delay is capped, so long lists never feel slow.

**Dependency.** `lenis` (`^1.2.0`) is the only addition. After pulling this change run `npm install` once and commit the updated `package-lock.json` (CI uses `npm ci`, which refuses an out-of-sync lockfile).

## Conventions

- Props are typed where a contract matters (`lib/types.ts`); screens that predate the split still accept `any` props. Tighten them when you touch them.
- Never spread form state into a database write. Build an explicit payload (see `save()` in the dashboard).
- Never use `alert()`; surface errors through the dashboard's `error` banner.
- Keep pure logic in `lib/` without React or Supabase imports so it can be unit-tested (`scripts/run-tests.mjs` compiles `lib/customers.ts` and `lib/format.ts`).

### Adding a screen

1. Create `components/screens/<name>.tsx` exporting the component.
2. Add the page key to `Page` in `lib/types.ts` and an entry in `lib/navigation.ts` (`nav`, `pageTitle`, `pageDescription`).
3. Render it in the dashboard's page switch and pass the data and callbacks it needs.

## Known limitations and next steps

- `dashboard.tsx` is still large (data loading, handlers and layout in one component). Extract hooks (`useDashboardData`, `useNotifications`) when it next changes.
- Source files keep their dense one-line style. Run `npx prettier --write "{app,components,lib}/**/*.{ts,tsx}"` once (`.prettierrc.json` is included);
  Prettier does not change behavior, but commit the result separately.
- About 330 selectors in `globals.css` are still declared in more than one place (partial overrides, not exact duplicates). Merging them is only safe with a
  cascade-aware tool; verify any such change by comparing computed styles of every element across the UI states (see the changelog).
- `@next/swc-wasm-nodejs` is listed in `package.json` but never imported. Remove it unless you build on a platform without native SWC binaries.
- Next.js 13.5.1 predates several security advisories. Run `npm audit` and upgrade to the latest patched release of your major line.
- Spaced teen numbers in customer targets (“dua belas”) are not converted to digits; only “duabelas” is.
