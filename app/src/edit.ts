/**
 * Canvas editing geometry.
 *
 * Pure maths for the selection overlay: where a resize handle puts the box, how far a drag has to
 * snap to line up with its neighbours, and how a spacing attribute turns into a rectangle. Kept
 * away from the DOM so it can be tested without a browser.
 */

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Handle names, clockwise from the top-left corner */
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

/** Padding / margin shorthand, CSS order: top, right, bottom, left */
export type Pad = [number, number, number, number]

/**
 * Resolve a 1-4 value inset shorthand.
 *
 * The three-value form is `top horizontal bottom` and is easy to forget: treating it as "the first
 * three of four sides" silently drops the left value and every box ends up 24px off.
 */
export function parseInset(value: unknown): Pad {
  if (value === undefined || value === null || value === true || value === false) return [0, 0, 0, 0]
  const parts = String(value)
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number(p))
    .filter((n) => Number.isFinite(n))
  if (parts.length === 0) return [0, 0, 0, 0]
  if (parts.length === 1) return [parts[0], parts[0], parts[0], parts[0]]
  if (parts.length === 2) return [parts[0], parts[1], parts[0], parts[1]]
  if (parts.length === 3) return [parts[0], parts[1], parts[2], parts[1]]
  return [parts[0], parts[1], parts[2], parts[3]]
}

/** The box a padding or margin band occupies, or null when there is nothing to draw */
export function insetRect(rect: Rect, pad: Pad): Rect | null {
  const [t, r, b, l] = pad
  if (t === 0 && r === 0 && b === 0 && l === 0) return null
  const w = rect.w - l - r
  const h = rect.h - t - b
  if (w <= 0 || h <= 0) return null
  return { x: rect.x + l, y: rect.y + t, w, h }
}

/** The box a margin band occupies: the element grown by its margins */
export function outsetRect(rect: Rect, pad: Pad): Rect | null {
  const [t, r, b, l] = pad
  if (t === 0 && r === 0 && b === 0 && l === 0) return null
  return { x: rect.x - l, y: rect.y - t, w: rect.w + l + r, h: rect.h + t + b }
}

/**
 * New box for a handle drag. Edges that the handle does not touch stay put, and the origin follows
 * the edge when the west or north side is dragged, so the opposite edge never creeps.
 */
export function resizeRect(start: Rect, handle: Handle, dx: number, dy: number, min = 8): Rect {
  let { x, y, w, h } = start
  if (handle.includes('e')) w = Math.max(min, start.w + dx)
  if (handle.includes('s')) h = Math.max(min, start.h + dy)
  if (handle.includes('w')) {
    w = Math.max(min, start.w - dx)
    x = start.x + (start.w - w)
  }
  if (handle.includes('n')) {
    h = Math.max(min, start.h - dy)
    y = start.y + (start.h - h)
  }
  return { x, y, w, h }
}

/** The four corners, in the order the radius handles are drawn */
export const CORNERS: Handle[] = ['nw', 'ne', 'se', 'sw']

/** Unit vector pointing from a corner towards the centre of the box */
export function cornerInward(corner: Handle): { x: number; y: number } {
  return { x: corner.includes('w') ? 1 : -1, y: corner.includes('n') ? 1 : -1 }
}

/**
 * Corner radius after dragging a corner handle `dx` / `dy` page pixels.
 *
 * Dragging towards the centre rounds the corner more, away from it less - the handle sits inside
 * the corner, so pulling it in is literally "round this off further". The motion is projected onto
 * the diagonal, so a drag of `n` px along one axis is worth about `0.7n` of radius.
 */
export function nextRadius(start: number, corner: Handle, dx: number, dy: number, max: number): number {
  const inward = cornerInward(corner)
  const along = (dx * inward.x + dy * inward.y) / Math.SQRT2
  return Math.max(0, Math.min(Math.round(start + along), Math.floor(max)))
}

export interface Guides {
  /** Vertical guide lines, in page pixels */
  xs: number[]
  /** Horizontal guide lines, in page pixels */
  ys: number[]
}

/**
 * Snap a box to the edges and centres of its neighbours.
 *
 * Returns the offset to apply plus the guide lines to draw, so what the user sees and what gets
 * written are always the same move.
 */
export function snapRect(rect: Rect, others: Rect[], threshold = 6): { dx: number; dy: number; guides: Guides } {
  const ownX = [rect.x, rect.x + rect.w / 2, rect.x + rect.w]
  const ownY = [rect.y, rect.y + rect.h / 2, rect.y + rect.h]
  const candX = others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])
  const candY = others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])
  const dx = nearestDelta(ownX, candX, threshold)
  const dy = nearestDelta(ownY, candY, threshold)
  const alignedX = ownX.map((v) => v + dx)
  const alignedY = ownY.map((v) => v + dy)
  return {
    dx,
    dy,
    guides: {
      xs: dx === 0 ? [] : unique(candX.filter((c) => alignedX.some((o) => Math.abs(o - c) < 0.5))),
      ys: dy === 0 ? [] : unique(candY.filter((c) => alignedY.some((o) => Math.abs(o - c) < 0.5))),
    },
  }
}

function nearestDelta(own: number[], cand: number[], threshold: number): number {
  let best = 0
  let bestAbs = threshold + 1
  for (const o of own) {
    for (const c of cand) {
      const d = c - o
      const abs = Math.abs(d)
      if (abs <= threshold && abs < bestAbs) {
        bestAbs = abs
        best = d
      }
    }
  }
  return bestAbs > threshold ? 0 : best
}

function unique(values: number[]): number[] {
  const out: number[] = []
  for (const v of values) if (!out.some((o) => Math.abs(o - v) < 0.5)) out.push(v)
  return out
}

/**
 * Insertion preview for a reorder drag: the line to draw, and which side of the landing sibling the
 * dragged element will end up on.
 */
export function insertionGuide(
  siblings: { line: number; rect: Rect }[],
  dragLine: number,
  axis: 'x' | 'y',
  pointer: number,
): number | null {
  const others = siblings
    .filter((s) => s.line !== dragLine)
    .map((s) => (axis === 'y' ? { line: s.line, start: s.rect.y, end: s.rect.y + s.rect.h } : { line: s.line, start: s.rect.x, end: s.rect.x + s.rect.w }))
    .sort((a, b) => a.start - b.start)
  if (others.length === 0) return null
  // The pointer decides, not the dragged box: during a reorder the box follows the pointer, so the
  // two agree, and at the ends of the list the pointer is the only thing that is still honest.
  const before = others.filter((s) => pointer < (s.start + s.end) / 2)
  if (before.length === 0) return others[others.length - 1].end
  return before[0].start
}

/** Whichever axis the siblings are stacked along: a row shares its top edge, a column its left */
export function stackAxis(rects: Rect[]): 'x' | 'y' {
  if (rects.length < 2) return 'y'
  const sameRow = rects.every((r) => Math.abs(r.y - rects[0].y) < 2)
  return sameRow ? 'x' : 'y'
}

/** What a drag from the palette would do if it were dropped right now */
export interface DropSpot {
  /** Line to insert after, in the same convention as `insertLines` */
  after: number
  /** Spaces to indent the new line with */
  indent: number
  /** The container that will receive the element, in page pixels */
  container: Rect
  /** The gap indicator: a line across the container at `at`, spanning `from`..`to` on the other axis */
  gap: { axis: 'x' | 'y'; at: number; from: number; to: number }
}

/**
 * Where a component dropped at `point` (page pixels) should go.
 *
 * The rule is "insert between the siblings nearest the pointer", which is what makes a drop look
 * like it landed where you let go. Pointing at a container puts the element inside it; pointing at
 * a leaf puts it beside that leaf, because an element with no children has nowhere inside to hold
 * anything.
 */
export function dropSpot(
  targets: {
    nodeId: string
    line: number
    endLine: number
    indent?: number
    name?: string
    parentId: string
    rect?: Rect | null
  }[],
  page: { id: string; width: number; height: number },
  point: { x: number; y: number },
  /** Names of the components meant to hold children, from the palette metadata */
  containers: ReadonlySet<string> = new Set(),
): DropSpot | null {
  const boxed = targets.filter((t) => t.rect)
  const pageRect: Rect = { x: 0, y: 0, w: page.width, h: page.height }
  const hit = boxed
    .filter((t) => t.nodeId !== page.id)
    .filter((t) => {
      const r = t.rect!
      return point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h
    })
    // Deepest box under the pointer wins: the smallest area is always the innermost one
    .sort((a, b) => a.rect!.h * a.rect!.w - b.rect!.h * b.rect!.w)[0]

  let containerId = page.id
  if (hit) {
    // An element with children is a container by definition; an empty one is judged by what the
    // registry says it is for, because the layout tree looks identical either way
    const hasChildren = boxed.some((t) => t.parentId === hit.nodeId)
    const holds = hasChildren || (hit.name !== undefined && containers.has(hit.name))
    containerId = holds ? hit.nodeId : hit.parentId
  }
  const container = containerId === page.id ? pageRect : (boxed.find((t) => t.nodeId === containerId)?.rect ?? pageRect)

  // Kids are stacked either across or down; sorting along that axis is what makes "nearest" work
  const own = boxed.filter((t) => t.parentId === containerId)
  const stacked: 'x' | 'y' =
    own.length > 1 && own.every((t) => Math.abs(t.rect!.y - own[0].rect!.y) < 2) ? 'x' : 'y'
  const kids = [...own].sort((a, b) => (stacked === 'x' ? a.rect!.x - b.rect!.x : a.rect!.y - b.rect!.y))

  // No children yet: the element becomes the container's first child, one level deeper
  if (kids.length === 0) {
    const owner = targets.find((t) => t.nodeId === containerId)
    const indent = (owner?.indent ?? 0) + 2
    return { after: owner?.line ?? 0, indent, container, gap: { axis: 'y', at: container.y + 8, from: container.x, to: container.x + container.w } }
  }

  const axis = stackAxis(kids.map((k) => k.rect!))
  const along = axis === 'y' ? point.y : point.x
  const span = (r: Rect) => (axis === 'y' ? { start: r.y, end: r.y + r.h } : { start: r.x, end: r.x + r.w })
  const next = kids.find((k) => {
    const s = span(k.rect!)
    return along < (s.start + s.end) / 2
  })

  const indent = kids[0].indent ?? 0
  if (next) {
    const s = span(next.rect!)
    return {
      after: next.line - 1,
      indent,
      container,
      gap: axis === 'y'
        ? { axis, at: s.start, from: container.x, to: container.x + container.w }
        : { axis, at: s.start, from: container.y, to: container.y + container.h },
    }
  }
  const last = kids[kids.length - 1]
  const s = span(last.rect!)
  return {
    after: last.endLine,
    indent,
    container,
    gap: axis === 'y'
      ? { axis, at: s.end, from: container.x, to: container.x + container.w }
      : { axis, at: s.end, from: container.y, to: container.y + container.h },
  }
}