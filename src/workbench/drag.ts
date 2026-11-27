/**
 * Drag gesture → source edit.
 *
 * DesignMockdown is a flow layout: there is no absolute coordinate to move a box to. So a drag has to be
 * translated into something the language can express, and the translation has to be predictable -
 * a user who drags a card 20px right and gets `position=abs` they did not ask for will not trust
 * the tool again.
 *
 * The mapping, in order of how often it is wanted:
 *   - drag within the same parent        → reorder (move the line)
 *   - drag with Ctrl / Alt held          → absolute position (position=abs + x/y)
 *   - drag a right / bottom edge handle  → resize (w / h)
 *
 * Cross-parent dragging is deliberately absent: it needs an indent change plus a line move, and
 * guessing the destination from a pointer position is exactly the kind of magic that produces
 * surprising source. The property panel's margin controls cover that case for now.
 */

import type { EditableTarget } from './select.ts'

export type DragIntent =
  | { kind: 'reorder'; fromLine: number; fromEnd: number; toLine: number }
  | { kind: 'absolute'; line: number; x: number; y: number }
  | { kind: 'resize-width'; line: number; w: number }
  | { kind: 'resize-height'; line: number; h: number }

/** A sibling as the drag logic sees it: its lines and where it sits on the main axis */
export interface SiblingBox {
  line: number
  /** Last line of the sibling's own subtree: a container is more than its opening line */
  endLine: number
  /** Position on the layout's main axis (y for a column, x for a row) */
  start: number
  end: number
}

export interface DragInput {
  target: EditableTarget
  /** Movement along the main axis, in canvas units (already divided by zoom) */
  delta: number
  /** Movement along the cross axis */
  crossDelta: number
  shift: boolean
  /** The parent's content origin on the main axis, for absolute positioning */
  parentStart: number
  /** The parent's content origin on the cross axis */
  parentCross: number
  /** The target's own start on the main axis before the drag began */
  originStart: number
  /** The target's own start on the cross axis before the drag began */
  originCross: number
  siblings: SiblingBox[]
  /** Current width / height, for the resize handles */
  width: number
  height: number
}

/** Below this the gesture is a click, not a drag */
const DRAG_THRESHOLD = 4

/**
 * Translate a drag into a source edit, or null when the gesture is not a drag yet.
 *
 * `delta` is measured on the parent's main axis, so the same code serves a column (vertical) and a
 * row (horizontal) parent - the caller decides which axis that is.
 */
export function interpretDrag(input: DragInput): DragIntent | null {
  const { target, delta, crossDelta, shift, siblings } = input

  if (Math.abs(delta) < DRAG_THRESHOLD && Math.abs(crossDelta) < DRAG_THRESHOLD) return null

  // Shift means "place it exactly here", which is the only way to express a free position
  if (shift) {
    return {
      kind: 'absolute',
      line: target.line,
      x: Math.round(input.originCross + input.crossDelta - input.parentCross),
      y: Math.round(input.originStart + delta - input.parentStart),
    }
  }

  if (!target.reorderable || siblings.length < 2) return null

  const others = siblings.filter((s) => s.line !== target.line)
  if (others.length === 0) return null

  // Reorder when the dragged element's leading edge passes a sibling's midpoint. Comparing against
  // the midpoint rather than the band matters because the dragged element is excluded from the
  // bands: its own old slot is a hole, and a point inside that hole would otherwise match nothing
  // and fall through to an arbitrary sibling.
  //
  // Only siblings ahead of the drag direction are candidates. Without that filter a downward drag
  // would also satisfy the midpoint test of every sibling above, because the point is past their
  // midpoints by definition.
  const movingDown = delta > 0
  const ahead = others.filter((s) => (movingDown ? s.start >= input.originStart : s.end <= input.originStart))
  if (ahead.length === 0) return null

  // Scan from the nearest candidate so the closest one wins
  const candidates = movingDown ? [...ahead].reverse() : ahead
  const nowStart = input.originStart + delta
  let landing: SiblingBox | null = null
  for (const s of candidates) {
    const mid = (s.start + s.end) / 2
    if (movingDown ? nowStart >= mid : nowStart <= mid) {
      landing = s
      break
    }
  }

  if (!landing || landing.line === target.line) return null
  // Both ends of both blocks have to travel. The moved block is [line, endLine] (a container is more
  // than its opening line, and a table's rows are not children at all); the landing point is the
  // neighbour's *last* line going down and its *first* line going up, so a drop onto a card lands
  // after the card's body instead of between its header and its children.
  return {
    kind: 'reorder',
    fromLine: target.line,
    fromEnd: target.endLine,
    toLine: movingDown ? landing.endLine : landing.line,
  }
}

/** A resize drag on the right edge */
export function interpretResizeWidth(delta: number, width: number): number {
  return Math.max(0, Math.round(width + delta))
}

/** A resize drag on the bottom edge */
export function interpretResizeHeight(delta: number, height: number): number {
  return Math.max(0, Math.round(height + delta))
}

/**
 * Which edge, if any, a point hits.
 *
 * The hot zone is a few pixels wide and sits inside the box, so grabbing an edge does not require
 * pixel-perfect aim and never overlaps the neighbouring element's own hot zone.
 */
export function hitHandle(
  px: number,
  py: number,
  box: { x: number; y: number; w: number; h: number },
  zone = 6,
): 'right' | 'bottom' | 'corner' | null {
  const insideX = px >= box.x && px <= box.x + box.w
  const insideY = py >= box.y && py <= box.y + box.h
  if (!insideX || !insideY) return null
  const nearRight = px >= box.x + box.w - zone
  const nearBottom = py >= box.y + box.h - zone
  if (nearRight && nearBottom) return 'corner'
  if (nearRight) return 'right'
  if (nearBottom) return 'bottom'
  return null
}
