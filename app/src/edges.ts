/**
 * Prototype link routing.
 *
 * Kept free of React so it can be unit tested: the canvas only turns these strings into React Flow
 * edges. Two shapes cover every real case:
 *
 *   forward - the target sits to the right, so the link leaves the trigger element and arrives at
 *             the target's left edge as one smooth curve. It never crosses a frame.
 *   return  - anything else (backwards, or skipping columns) drops below the row, travels in its own
 *             lane and rises into the target. Lanes live under the frames because above them sits the
 *             chrome: the page header, the toolbars, the fit padding.
 */

export interface Hotspot {
  /** Page-local pixels, the same units the SVG renderer used */
  x: number
  y: number
  w: number
  h: number
  /** Raw action, e.g. `goto:详情` */
  action: string
}

export interface FlowFrame {
  id: string
  key: string
  name: string
  /** Top-left of the page body in flow coordinates (the header strip is already subtracted) */
  x: number
  y: number
  width: number
  height: number
  hotspots: Hotspot[]
}

export interface FlowRoute {
  id: string
  source: string
  target: string
  targetKey: string
  path: string
  kind: 'forward' | 'return'
  title: string
}

/** Clearance below the lowest frame, and between two return lanes */
export const RETURN_GAP = 26
export const RETURN_LANE_H = 16
const CORNER = 12

/** A target further right than this reads as "skip a column" rather than a neighbour */
const NEIGHBOUR_SLACK = 240

const clamp = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))

function round(v: number): number {
  // Three decimals keep the path strings readable without visible rounding at 100% zoom
  return Math.round(v * 1000) / 1000
}

function forwardPath(sx: number, sy: number, tx: number, ty: number): string {
  const dx = clamp((tx - sx) * 0.45, 48, 160)
  return `M ${round(sx)} ${round(sy)} C ${round(sx + dx)} ${round(sy)} ${round(tx - dx)} ${round(ty)} ${round(tx)} ${round(ty)}`
}

function returnPath(sx: number, sy: number, tx: number, ty: number, bottom: number): string {
  const dir = tx >= sx ? 1 : -1
  // A short horizontal run would break the corner radii, so never round more than half the span
  const r = Math.min(CORNER, Math.abs(tx - sx) / 2, Math.abs(bottom - sy), Math.abs(bottom - ty))
  const parts = [`M ${round(sx)} ${round(sy)}`, `L ${round(sx)} ${round(bottom - r)}`]
  if (r > 0) parts.push(`Q ${round(sx)} ${round(bottom)} ${round(sx + dir * r)} ${round(bottom)}`)
  parts.push(`L ${round(tx - dir * r)} ${round(bottom)}`)
  if (r > 0) parts.push(`Q ${round(tx)} ${round(bottom)} ${round(tx)} ${round(bottom - r)}`)
  parts.push(`L ${round(tx)} ${round(ty)}`)
  return parts.join(' ')
}

/** Where a link should leave its frame: the trigger's right edge, or the frame edge as a fallback */
function anchor(frame: FlowFrame, hotspot: Hotspot | undefined): { x: number; y: number } {
  if (!hotspot) return { x: frame.x + frame.width, y: frame.y + frame.height / 2 }
  return { x: frame.x + hotspot.x + hotspot.w, y: frame.y + hotspot.y + hotspot.h / 2 }
}

/**
 * Turn the document's `goto:` targets into routed paths.
 *
 * Frames without measured hotspots produce no links: the canvas routes again as soon as the first
 * measurement lands, and an invented anchor would draw a line to nowhere until then.
 */
export function routeFlow(frames: FlowFrame[]): FlowRoute[] {
  const byKey = new Map(frames.map((f) => [f.key, f]))
  const seen = new Set<string>()
  const out: FlowRoute[] = []
  let lane = 0

  for (const frame of frames) {
    for (const target of frame.hotspots) {
      if (!target.action.startsWith('goto:')) continue
      const dest = byKey.get(target.action.slice(5))
      if (!dest || dest.id === frame.id) continue
      const id = `${frame.id}->${dest.id}`
      // Several buttons may lead to the same page; one line is enough to read the flow
      if (seen.has(id)) continue
      seen.add(id)

      const from = anchor(frame, target)
      const gap = dest.x - (frame.x + frame.width)
      const isReturn = dest.x <= frame.x || gap > NEIGHBOUR_SLACK

      let path: string
      let bottom = 0
      if (isReturn) {
        const route = lane
        bottom = Math.max(frame.y + frame.height, dest.y + dest.height) + RETURN_GAP + route * RETURN_LANE_H
        lane += 1
        // Leave from under the middle of the control that triggers the link, so it stays traceable
        // back to its button; arrive at the target's bottom centre, where nothing is in the way.
        // Two full-width buttons share a centre, so each lane also nudges its drop sideways. 16px
        // stays readable even when the canvas is zoomed out to fit four pages.
        const startX = clamp(
          frame.x + target.x + target.w / 2 + route * 16,
          frame.x + 24,
          frame.x + frame.width - 24,
        )
        path = returnPath(startX, frame.y + frame.height, dest.x + dest.width / 2, dest.y + dest.height, bottom)
      } else {
        const ty = dest.y + clamp(from.y - dest.y, 40, dest.height - 40)
        path = forwardPath(from.x, from.y, dest.x, ty)
      }

      out.push({
        id,
        source: frame.id,
        target: dest.id,
        targetKey: dest.key,
        path,
        kind: isReturn ? 'return' : 'forward',
        title: `${frame.name} → ${dest.name}`,
      })
    }
  }
  return out
}