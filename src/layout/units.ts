/**
 * Numeric attribute parsing shared by the layout engine and the component registry.
 *
 * Why this exists: components used to read sizes with `Number(attrs.h ?? 40)`, which turns
 * `h=auto` into NaN. A NaN height reaches the layout engine, is added into the running y of the
 * column, and every following sibling drifts off the page. Both layers must therefore agree on
 * what "not a number" means - and the answer is `undefined`, not 0 and not NaN.
 */

import type { AttrValue } from '../core/ast.ts'

const NUMERIC = /^-?\d+(?:\.\d+)?$/
const PX = /^(-?\d+(?:\.\d+)?)px$/

/** A number, or undefined when the value is a keyword (`auto` / `fit` / `full` / `100%`) or junk. */
export function maybeNum(v: AttrValue | undefined): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (v === undefined || v === true) return undefined
  const s = String(v).trim()
  if (NUMERIC.test(s)) return Number(s)
  const m = PX.exec(s)
  if (m) return Number(m[1])
  return undefined
}

/**
 * like maybeNum, but a keyword falls back to the component's default instead of NaN.
 *
 * `h=auto` on a leaf component means "let the intrinsic size decide", so returning the default
 * is the closest thing to "attribute not given".
 */
export function numAttr(v: AttrValue | undefined, fallback: number): number {
  return maybeNum(v) ?? fallback
}

/** Last line of defence: a non-finite number becomes the fallback instead of poisoning the tree. */
export function finiteOr(n: number, fallback = 0): number {
  return Number.isFinite(n) ? n : fallback
}
