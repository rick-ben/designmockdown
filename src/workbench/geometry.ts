/**
 * Layout geometry for the canvas.
 *
 * The workbench needs to know where each node actually sits. Measuring the painted SVG is not
 * enough: a container without a background paints nothing, so its bounding box only covers its
 * children, and the selection handles would hug the text instead of the frame.
 */

import type { LayoutBox } from '../layout/types.ts'

/** Absolute rectangle of a node inside its page, in page pixels */
export interface NodeRect {
  x: number
  y: number
  w: number
  h: number
  /** Resolved corner radius in px, so the canvas can offer a radius handle without re-parsing */
  radius?: number
}

/**
 * Flatten the layout tree into absolute rectangles, keyed by node id.
 *
 * Mirror what the renderer does: every box is wrapped in `translate(x, y)` relative to its parent's
 * own origin, so an absolute position is just the sum of the chain. Do NOT add the parent's padding
 * on the way down - the arranged child coordinates already include it. Adding it twice pushes every
 * nested box one padding step down and to the right, which looks like a selection that "floats" off
 * the element it belongs to.
 */
export function collectRects(box: LayoutBox, ox: number, oy: number, out: Map<string, NodeRect>): void {
  const x = ox + box.x
  const y = oy + box.y
  out.set(box.id, { x, y, w: box.width, h: box.height, radius: box.style.radius ?? 0 })
  for (const child of box.children) collectRects(child, x, y, out)
  for (const list of Object.values(box.slots ?? {})) {
    for (const child of list) collectRects(child, x, y, out)
  }
}