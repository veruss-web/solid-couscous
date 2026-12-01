/** Keeps object identities when a re-fetch brings back the same data.
 *
 *  Why: Dashboard re-reads the catalog (products + categories) whenever the tab regains focus, the tab becomes visible again,
 *  a product/category changes on another device, or the customer form opens. Every read used to put brand-new objects in state,
 *  so React re-rendered the whole active screen (menu grid, lists, charts) even though nothing had changed.
 *  With these helpers an unchanged row keeps its old object, and an unchanged list keeps its old array: React sees "same props" and skips the work.
 *
 *  The result always has exactly the content of `next` (same rows, same order, same values); only the identity of unchanged parts is reused. */

type Row = { id: string };

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Same keys, and every value identical (===). */
export function shallowEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || a[key] !== b[key]) return false;
  }
  return true;
}

/** Row equality: every value is identical, or is a plain object (e.g. the joined category) that is shallow-equal. Anything else (arrays, ...) counts as changed. */
export function rowEqual(a: Row, b: Row): boolean {
  if (a === b) return true;
  const left = a as unknown as Record<string, unknown>;
  const right = b as unknown as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(right, key)) return false;
    const x = left[key];
    const y = right[key];
    if (x === y) continue;
    if (isPlainObject(x) && isPlainObject(y) && shallowEqual(x, y)) continue;
    return false;
  }
  return true;
}

/** Returns `prev` itself when `next` holds the same rows in the same order; otherwise a new array that reuses every unchanged row object from `prev`. */
export function reuseRows<T extends Row>(prev: readonly T[], next: readonly T[]): T[] {
  const before = new Map<string, T>();
  for (const row of prev) before.set(row.id, row);

  let allSame = prev.length === next.length;
  const merged = next.map((row, index) => {
    const old = before.get(row.id);
    const keep = old !== undefined && rowEqual(old, row) ? old : row;
    if (allSame && prev[index] !== keep) allSame = false;
    return keep;
  });
  return allSame ? (prev as T[]) : merged;
}
