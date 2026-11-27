/**
 * Spacing measurements for the selection overlay.
 *
 * Figma shows a selected layer's breathing room as pink lines with numbers: how far it sits from
 * its parent's content edges, how far it is from its neighbours, and what the parent's padding is.
 * That is the information a designer keeps alt-hovering for, so it should just be on screen.
 *
 * Everything here is pure geometry in page pixels; the overlay only has to place divs. Kept out of
 * the component so the numbers can be unit-tested without a DOM.
 */

import type { Pad, Rect } from './edit.ts'

/** Gaps below half a pixel are rounding noise from percentage widths, not design intent */
const MIN_GAP = 0.5

export interface Measure {
  kind: 'edge' | 'sibling' | 'padding'
  /** 'x' means the line runs horizontally and measures a horizontal distance */
  axis: 'x' | 'y'
  /** The line box, in page pixels; 1px thick on the measured axis */
  x: number
  y: number
  w: number
  h: number
  /** The number shown next to the line */
  value: number
  /** Where the number chip is centred */
  cx: number
  cy: number
  /** Chip caption when a single number cannot say it, e.g. the padding shorthand `16 24` */
  text?: string
}

export interface SpacingInput {
  /** The selected element */
  rect: Rect
  /** The parent's content box: its laid-out box with its padding removed */
  content: Rect
  /** The parent's own box, used to place the padding chips; null for the page root */
  parentRect: Rect | null
  /** The parent's padding, CSS order */
  padding: Pad
  /** Every laid-out sibling, including the element itself */
  siblings: { line: number; rect: Rect }[]
  /** Source line of the element, so it is not measured against itself */
  ownLine: number
  /** The parent's flow direction: 'y' for a column, 'x' for a row */
  axis: 'x' | 'y'
}

/**
 * All spacing annotations for one selection.
 *
 * Edges are measured against the parent's *content* box rather than its border box: the padding band
 * is already tinted, and a number that repeated the padding would say nothing about the gap that is
 * actually left over.
 */
export function measureSpacing(input: SpacingInput): Measure[] {
  const { rect, content, parentRect, padding, siblings, ownLine, axis } = input
  const out: Measure[] = []

  const add = (kind: Measure['kind'], line: { x: number; y: number; w: number; h: number }, value: number) => {
    const rounded = Math.round(value)
    if (rounded < 1) return
    out.push({ kind, axis: line.w >= line.h ? 'x' : 'y', ...line, value: rounded, cx: line.x + line.w / 2, cy: line.y + line.h / 2 })
  }

  // Cross-axis span the element shares with the parent's content box: measuring along a segment
  // that pokes out of the parent would read as if the parent were bigger than it is
  const spanX = span(rect.x, rect.x + rect.w, content.x, content.x + content.w)
  const spanY = span(rect.y, rect.y + rect.h, content.y, content.y + content.h)

  const top = rect.y - content.y
  const bottom = content.y + content.h - (rect.y + rect.h)
  const left = rect.x - content.x
  const right = content.x + content.w - (rect.x + rect.w)

  if (top > MIN_GAP) add('edge', { x: spanX.from, y: content.y + top / 2, w: spanX.length, h: 1 }, top)
  if (bottom > MIN_GAP) add('edge', { x: spanX.from, y: rect.y + rect.h + bottom / 2, w: spanX.length, h: 1 }, bottom)
  if (left > MIN_GAP) add('edge', { x: content.x + left / 2, y: spanY.from, w: 1, h: spanY.length }, left)
  if (right > MIN_GAP) add('edge', { x: rect.x + rect.w + right / 2, y: spanY.from, w: 1, h: spanY.length }, right)

  // Distance to the nearest neighbour on either side of the flow axis. Only the nearest one: listing
  // every sibling turns the overlay into a table of numbers nobody asked for.
  const others = siblings.filter((s) => s.line !== ownLine)
  const mainStart = (r: Rect) => (axis === 'y' ? r.y : r.x)
  const mainEnd = (r: Rect) => (axis === 'y' ? r.y + r.h : r.x + r.w)

  const before = others
    .filter((s) => mainEnd(s.rect) <= mainStart(rect) + MIN_GAP)
    .sort((a, b) => mainEnd(b.rect) - mainEnd(a.rect))[0]
  const after = others
    .filter((s) => mainStart(s.rect) >= mainEnd(rect) - MIN_GAP)
    .sort((a, b) => mainStart(a.rect) - mainStart(b.rect))[0]

  const gapLine = (a: Rect, b: Rect, gap: number) => {
    if (axis === 'y') {
      const s = span(a.x, a.x + a.w, b.x, b.x + b.w)
      return { x: s.from, y: a.y + a.h + gap / 2, w: s.length, h: 1 }
    }
    const s = span(a.y, a.y + a.h, b.y, b.y + b.h)
    return { x: a.x + a.w + gap / 2, y: s.from, w: 1, h: s.length }
  }

  if (before) {
    const gap = mainStart(rect) - mainEnd(before.rect)
    if (gap > MIN_GAP) add('sibling', gapLine(before.rect, rect, gap), gap)
  }
  if (after) {
    const gap = mainStart(after.rect) - mainEnd(rect)
    if (gap > MIN_GAP) add('sibling', gapLine(rect, after.rect, gap), gap)
  }

  // Padding is one chip in the parent's top-left band, not four: a chip per side turns a uniform
  // `p=20` card into four identical bubbles that bury the distance lines and the size badge
  if (parentRect) {
    const shorthand = padShorthand(padding)
    if (shorthand !== '') {
      const [pt, , , pl] = padding
      // Anchored inside the content box rather than on the border box: on a full-bleed card the
      // chip would otherwise be half clipped by the page edge
      const cx = content.x + Math.min(28, content.w / 3)
      const cy = parentRect.y + (pt > MIN_GAP ? pt / 2 : 10)
      out.push({
        kind: 'padding',
        axis: 'x',
        x: cx,
        y: cy,
        w: 0,
        h: 0,
        value: Math.round(Math.max(pt, padding[1], padding[2], pl)),
        cx,
        cy,
        text: shorthand,
      })
    }
  }

  return out
}

/** CSS-style shorthand for the four padding values, or '' when there is none */
export function padShorthand([t, r, b, l]: Pad): string {
  const n = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10))
  if (t === 0 && r === 0 && b === 0 && l === 0) return ''
  if (t === r && r === b && b === l) return n(t)
  if (t === b && r === l) return `${n(t)} ${n(r)}`
  return `${n(t)} ${n(r)} ${n(b)} ${n(l)}`
}

/** Intersection of two 1-d ranges, with a short stub when they do not overlap at all */
function span(a0: number, a1: number, b0: number, b1: number): { from: number; length: number } {
  const from = Math.max(a0, b0)
  const to = Math.min(a1, b1)
  if (to - from >= 4) return { from, length: to - from }
  const centre = (Math.max(a0, b0) + Math.min(a1, b1)) / 2
  return { from: centre - 6, length: 12 }
}