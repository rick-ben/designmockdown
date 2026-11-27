/**
 * Selection overlay: the size badge, the resize handles, the spacing bands and the drag gestures.
 *
 * It is deliberately the only place in the canvas that turns a pointer gesture into a source edit.
 * The gestures follow Figma's model because that model is what people already have in their hands:
 * drag an element to reorder it among its siblings, Ctrl/Alt+drag to place it freely, drag a handle
 * to resize, and let the neighbours' edges pull the box into line.
 *
 * All numbers here are page pixels - the layer lives inside the page body, which the canvas scales
 * by the viewport zoom.
 */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CanvasOp, EditableTarget, PageView } from './api.ts'
import { interpretDrag } from '../../src/workbench/drag.ts'
import {
  CORNERS,
  HANDLES,
  cornerInward,
  insetRect,
  insertionGuide,
  nextRadius,
  outsetRect,
  parseInset,
  resizeRect,
  snapRect,
  stackAxis,
  type Guides,
  type Handle,
  type Rect,
} from './edit.ts'
import { measureSpacing, type Measure } from './spacing.ts'

/**
 * A gesture that moved is not also a click.
 *
 * The browser sends a click after a press and release on the same element even when the pointer
 * travelled in between, and that click lands on the page frame, which reads it as "clicked empty
 * space" and clears the selection the drag just made. Swallowing exactly one click fixes it without
 * a timing heuristic; the timer only exists for the case where no click follows at all.
 */
function swallowNextClick(): void {
  const kill = (ev: Event) => ev.stopPropagation()
  window.addEventListener('click', kill, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener('click', kill, true), 400)
}

/** Below this the gesture is a click, not a drag - the same threshold the server-side drag uses */
const DRAG_THRESHOLD = 4

export interface SelectionProps {
  page: PageView
  /** The primary selection: the one whose handles and panel are shown */
  nodeId: string | null
  /** Every selected node on this page, primary last */
  nodeIds: string[]
  /** The element the page SVG lives in; every measurement is relative to it */
  root: React.RefObject<HTMLDivElement | null>
  zoom: number
  readonly: boolean
  navigate: boolean
  onSelect: (nodeIds: string[]) => void
  onOp: (op: CanvasOp) => void
}

interface DragState {
  id: string
  target: EditableTarget
  mode: 'move' | 'resize' | 'radius'
  handle?: Handle
  /** Corner whose radius handle was grabbed */
  corner?: Handle
  /** Radius the element had when the gesture started, and the largest it can become */
  startRadius?: number
  maxRadius?: number
  start: Rect
  origin: { x: number; y: number }
  parent: Rect
  /** The parent's content origin: the `x` / `y` attributes are measured from it, padding included */
  content: { x: number; y: number }
  siblings: { line: number; endLine: number; rect: Rect }[]
  axis: 'x' | 'y'
  /** Ctrl / Alt was held when the gesture started: place freely instead of reordering */
  free: boolean
  moved: boolean
  /** A detached copy of the element, drawn under the pointer while it is dragged */
  ghost?: { html: string; matrix: string }
}

export function SelectionOverlay({ page, nodeId, nodeIds, root, zoom, readonly, navigate, onSelect, onOp }: SelectionProps) {
  const [rect, setRect] = useState<Rect | null>(null)
  const [live, setLive] = useState<Rect | null>(null)
  const [guides, setGuides] = useState<Guides | null>(null)
  const [insert, setInsert] = useState<{ axis: 'x' | 'y'; at: number } | null>(null)
  /** Live corner-radius value while a radius handle is being dragged */
  const [rounding, setRounding] = useState<{ corner: Handle; value: number } | null>(null)
  /** Rubber band being dragged over empty page space */
  const [marquee, setMarquee] = useState<Rect | null>(null)
  /** A copy of the dragged element that follows the pointer instead of jumping on release */
  const [ghost, setGhost] = useState<{ html: string; matrix: string; dx: number; dy: number } | null>(null)
  const drag = useRef<DragState | null>(null)
  const band = useRef<{ x: number; y: number; add: boolean; moved: boolean } | null>(null)

  const measure = useCallback(
    (id: string): Rect | null => {
      const host = root.current
      if (!host) return null
      const el = host.querySelector(`[data-mk-node="${CSS.escape(id)}"]`) as SVGGraphicsElement | null
      if (!el) return null
      try {
        const bb = el.getBBox()
        const m = el.getCTM()
        if (!m) return null
        // getCTM is relative to the SVG root, whose viewBox is 1:1 with the page: no zoom maths
        return {
          x: m.a * bb.x + m.c * bb.y + m.e,
          y: m.b * bb.x + m.d * bb.y + m.f,
          w: bb.width * Math.hypot(m.a, m.b),
          h: bb.height * Math.hypot(m.c, m.d),
        }
      } catch {
        return null
      }
    },
    [root],
  )

  /**
   * The node's rectangle in page pixels.
   *
   * The layout rect the server sends is authoritative: a container without a background paints
   * nothing, so its painted bbox covers only its children and the frame would be the wrong size.
   * The DOM measurement stays as the fallback for anything the layout tree does not know about.
   */
  const rectOf = useCallback(
    (id: string): Rect | null => {
      const known = page.targets.find((t) => t.nodeId === id)?.rect
      return known ? { x: known.x, y: known.y, w: known.w, h: known.h } : measure(id)
    },
    [page.targets, measure],
  )

  // Re-measure whenever the selection, the page or the zoom changes: the SVG is re-created on every
  // edit, so a cached rectangle would point at a detached element
  useLayoutEffect(() => {
    setRect(nodeId ? rectOf(nodeId) : null)
    setLive(null)
    setGuides(null)
    setInsert(null)
    setRounding(null)
  }, [nodeId, page.svg, zoom, rectOf])

  const target = nodeId ? page.targets.find((t) => t.nodeId === nodeId) ?? null : null

  /**
   * Spacing annotations for the current selection: gaps to the parent's content edges, to the
   * nearest neighbour on each side, and the parent's padding. Hidden while a gesture is running -
   * the numbers would describe the box as it was when the drag started.
   */
  const spacing = useMemo(() => {
    const shown = live ?? rect
    if (!target || !shown || live) return []
    const parentTarget = page.targets.find((t) => t.nodeId === target.parentId) ?? null
    const parentRect = parentTarget?.rect ?? null
    const base = parentRect ?? { x: 0, y: 0, w: page.width, h: page.height }
    const pad = parseInset(parentTarget?.attrs.p)
    const content = {
      x: base.x + pad[3],
      y: base.y + pad[0],
      w: Math.max(0, base.w - pad[3] - pad[1]),
      h: Math.max(0, base.h - pad[0] - pad[2]),
    }
    const siblings = page.targets
      .filter((t) => t.rect && t.parentId === target.parentId)
      .map((t) => ({
        line: t.line,
        endLine: t.endLine,
        rect: { x: t.rect!.x, y: t.rect!.y, w: t.rect!.w, h: t.rect!.h },
      }))
    return measureSpacing({
      rect: shown,
      content,
      parentRect,
      padding: pad,
      siblings,
      ownLine: target.line,
      axis: stackAxis(siblings.map((s) => s.rect)),
    })
  }, [target, rect, live, page.targets, page.width, page.height])

  const onPointerDown = useCallback(
    (e: React.PointerEvent, handle?: Handle) => {
      if (readonly || navigate || !nodeId || !target) return
      const start = rectOf(nodeId)
      if (!start) return
      const parentEl =
        (root.current?.querySelector(`[data-mk-node="${CSS.escape(nodeId)}"]`) as Element | null)?.parentElement?.closest(
          '[data-mk-node]',
        ) ?? null
      const parentId = parentEl?.getAttribute('data-mk-node') ?? page.id
      const parent = (parentId === page.id ? null : rectOf(parentId)) ?? { x: 0, y: 0, w: page.width, h: page.height }
      const parentTarget = page.targets.find((t) => t.nodeId === parentId) ?? null
      const pad = parseInset(parentTarget?.attrs.p)
      const siblings = childRects(parentEl, parentId, page, rectOf)
      drag.current = {
        id: nodeId,
        target,
        mode: handle ? 'resize' : 'move',
        handle,
        start,
        origin: { x: e.clientX, y: e.clientY },
        parent,
        content: { x: parent.x + pad[3], y: parent.y + pad[0] },
        siblings,
        axis: stackAxis(siblings.map((s) => s.rect)),
        free: e.ctrlKey || e.altKey || e.metaKey,
        moved: false,
      }
      e.stopPropagation()
    },
    [measure, navigate, nodeId, page.height, page.id, page.targets, page.width, readonly, root, target],
  )

  /**
   * Corner radius handle: pull it towards the centre to round the corner off, push it back out to
   * square it again. The radius is applied once, when the gesture ends - every step re-parses and
   * re-renders the page, and a half-applied radius makes the canvas jump under the pointer.
   */
  const onRadiusDown = useCallback(
    (e: React.PointerEvent, corner: Handle) => {
      if (readonly || navigate || !nodeId || !target) return
      const start = rectOf(nodeId)
      if (!start) return
      drag.current = {
        id: nodeId,
        target,
        mode: 'radius',
        corner,
        startRadius: target.rect?.radius ?? 0,
        maxRadius: Math.min(start.w, start.h) / 2,
        start,
        origin: { x: e.clientX, y: e.clientY },
        parent: start,
        content: { x: start.x, y: start.y },
        siblings: [],
        axis: 'y',
        free: false,
        moved: false,
      }
      setRounding({ corner, value: target.rect?.radius ?? 0 })
      e.stopPropagation()
    },
    [navigate, nodeId, readonly, rectOf, target],
  )

  // Listening on the window keeps the drag alive when the pointer leaves the page card, which it
  // always does on a real drag
  useEffect(() => {
    const host = root.current
    if (!host) return
    const down = (e: PointerEvent) => {
      if (readonly || navigate) return
      // The overlay's own grips are chrome, not content: a press on one is a resize, and it must
      // not read as "pressed empty space" and clear the very selection being handled
      if ((e.target as Element | null)?.closest?.('.sel-layer')) return
      const el = (e.target as Element | null)?.closest?.('[data-mk-node]')
      const id = el?.getAttribute('data-mk-node') ?? null
      // Empty page space starts a rubber band. It has to be handled here rather than on the
      // overlay layer, because that layer is pointer-transparent so clicks reach the SVG.
      if (!id || id === page.id) {
        band.current = { x: e.clientX, y: e.clientY, add: e.shiftKey, moved: false }
        return
      }
      const t = page.targets.find((x) => x.nodeId === id)
      const start = rectOf(id)
      if (!t || !start) return
      // Shift is a toggle, and the click handler owns it: replacing the selection here would make
      // the click that follows remove the very element this press just added
      if (id !== nodeId && !e.shiftKey) onSelect([id])
      const parentEl = el!.parentElement?.closest('[data-mk-node]') ?? null
      const parentId = parentEl?.getAttribute('data-mk-node') ?? page.id
      const parent = (parentId === page.id ? null : rectOf(parentId)) ?? { x: 0, y: 0, w: page.width, h: page.height }
      const parentTarget = page.targets.find((x) => x.nodeId === parentId) ?? null
      const pad = parseInset(parentTarget?.attrs.p)
      const siblings = childRects(parentEl, parentId, page, rectOf)
      drag.current = {
        id,
        target: t,
        mode: 'move',
        start,
        origin: { x: e.clientX, y: e.clientY },
        parent,
        // `x` / `y` attributes are measured from the parent's CONTENT origin, while the arranged
        // child coordinates already include the padding - so writing a position has to subtract
        // exactly one padding (see the note on `content` above)
        content: { x: parent.x + pad[3], y: parent.y + pad[0] },
        siblings,
        axis: stackAxis(siblings.map((s) => s.rect)),
        free: e.ctrlKey || e.altKey || e.metaKey,
        moved: false,
        // A copy of the element itself, so the thing under the pointer stays visible while the
        // real one is still in its old place in the document
        ghost: captureGhost(el as SVGGraphicsElement) ?? undefined,
      }
    }
    host.addEventListener('pointerdown', down)
    return () => host.removeEventListener('pointerdown', down)
  }, [measure, navigate, nodeId, onSelect, page.height, page.id, page.targets, page.width, readonly, root])

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const bnd = band.current
      if (bnd) {
        const host = root.current
        if (!host) return
        if (!bnd.moved && Math.hypot(e.clientX - bnd.x, e.clientY - bnd.y) < DRAG_THRESHOLD) return
        bnd.moved = true
        setMarquee(rectBetween(host, bnd.x, bnd.y, e.clientX, e.clientY, zoom))
        return
      }
      const d = drag.current
      if (!d) return
      const dx = (e.clientX - d.origin.x) / zoom
      const dy = (e.clientY - d.origin.y) / zoom
      if (!d.moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return
        d.moved = true
      }
      // The copy follows the pointer from the first pixel past the threshold: the element underneath
      // stays where the document has it, so the gesture reads as "picking it up"
      if (d.ghost) setGhost({ ...d.ghost, dx, dy })

      if (d.mode === 'radius' && d.corner) {
        setRounding({
          corner: d.corner,
          value: nextRadius(d.startRadius ?? 0, d.corner, dx, dy, d.maxRadius ?? 0),
        })
        return
      }

      if (d.mode === 'resize' && d.handle) {
        const next = resizeRect(d.start, d.handle, dx, dy)
        setLive(next)
        const others = d.siblings.filter((s) => s.line !== d.target.line).map((s) => s.rect)
        const snap = snapRect(next, others)
        setGuides(snap.guides)
        return
      }

      // A plain drag reorders: that keeps the source in flow layout, which is the language's
      // default and never surprises anyone with an attribute they did not ask for. Placing freely
      // writes `position=abs` into the file, so it takes a deliberate modifier.
      if (d.free) {
        const raw = { ...d.start, x: d.start.x + dx, y: d.start.y + dy }
        const others = d.siblings.filter((s) => s.line !== d.target.line).map((s) => s.rect)
        const snap = snapRect(raw, others)
        setLive({ ...raw, x: raw.x + snap.dx, y: raw.y + snap.dy })
        setGuides(snap.guides)
        setInsert(null)
        return
      }

      const delta = d.axis === 'y' ? dy : dx
      const next = d.axis === 'y' ? { ...d.start, y: d.start.y + delta } : { ...d.start, x: d.start.x + delta }
      setLive(next)
      setGuides(null)
      const sibling = d.axis === 'y' ? d.start.y + delta + d.start.h / 2 : d.start.x + delta + d.start.w / 2
      const line = insertionGuide(d.siblings, d.target.line, d.axis, sibling)
      setInsert(line === null ? null : { axis: d.axis, at: line })
    }

    const up = (e: PointerEvent) => {
      const bnd = band.current
      if (bnd) {
        band.current = null
        setMarquee(null)
        // The click that follows a band would read as a click on empty space and undo it
        if (bnd.moved) swallowNextClick()
        const host = root.current
        const rect = host && bnd.moved ? rectBetween(host, bnd.x, bnd.y, e.clientX, e.clientY, zoom) : null
        if (rect && bnd.moved) {
          const hit = bandHits(page, rect)
          onSelect(bnd.add ? [...new Set([...nodeIds, ...hit])] : hit)
        } else if (!bnd.add) {
          // A click on empty page space clears the selection, exactly like canvas space does
          onSelect([])
        }
        return
      }
      const d = drag.current
      if (!d) return
      drag.current = null
      setGhost(null)
      const dx = (e.clientX - d.origin.x) / zoom
      const dy = (e.clientY - d.origin.y) / zoom
      if (!d.moved) {
        setLive(null)
        setGuides(null)
        setInsert(null)
        setRounding(null)
        return
      }
      // A drag ends with a click on whatever is under the pointer; it is not a selection
      swallowNextClick()
      const others = d.siblings.filter((s) => s.line !== d.target.line).map((s) => s.rect)

      if (d.mode === 'radius' && d.corner) {
        const value = nextRadius(d.startRadius ?? 0, d.corner, dx, dy, d.maxRadius ?? 0)
        setRounding(null)
        // One edit for the whole gesture: `rounded` takes a px number, and 0 is a real value that
        // squares the corner off even when the component ships with a default radius
        if (value !== (d.startRadius ?? 0)) {
          onOp({ type: 'attrs', line: d.target.line, set: { rounded: String(value) } })
        }
        setLive(null)
        setGuides(null)
        setInsert(null)
        return
      }

      if (d.mode === 'resize' && d.handle) {
        const next = resizeRect(d.start, d.handle, dx, dy)
        const snap = snapRect(next, others)
        const final = { ...next, x: next.x + snap.dx, y: next.y + snap.dy }
        const set: Record<string, string> = { w: String(Math.round(final.w)), h: String(Math.round(final.h)) }
        // Dragging the west or north edge moves the origin as well, and only an absolutely
        // positioned box has a position to write
        if (d.handle.includes('w') || d.handle.includes('n')) {
          set.position = 'abs'
          set.x = String(Math.round(final.x - d.content.x))
          set.y = String(Math.round(final.y - d.content.y))
        }
        onOp({ type: 'attrs', line: d.target.line, set })
      } else if (d.free) {
        const raw = { ...d.start, x: d.start.x + dx, y: d.start.y + dy }
        const snap = snapRect(raw, others)
        onOp({
          type: 'attrs',
          line: d.target.line,
          set: {
            position: 'abs',
            x: String(Math.round(raw.x + snap.dx - d.content.x)),
            y: String(Math.round(raw.y + snap.dy - d.content.y)),
          },
        })
      } else {
        const intent = interpretDrag({
          target: d.target,
          delta: d.axis === 'y' ? dy : dx,
          crossDelta: d.axis === 'y' ? dx : dy,
          shift: false,
          parentStart: d.content.y,
          parentCross: d.content.x,
          originStart: d.axis === 'y' ? d.start.y : d.start.x,
          originCross: d.axis === 'y' ? d.start.x : d.start.y,
          siblings: d.siblings.map((s) =>
            d.axis === 'y'
              ? { line: s.line, endLine: s.endLine, start: s.rect.y, end: s.rect.y + s.rect.h }
              : { line: s.line, endLine: s.endLine, start: s.rect.x, end: s.rect.x + s.rect.w },
          ),
          width: d.start.w,
          height: d.start.h,
        })
        // `end` carries the dragged subtree: a table's rows are not children lines, and a container
        // has children, so moving the header line alone would strand the rest of the block.
        if (intent?.kind === 'reorder')
          onOp({ type: 'move', from: intent.fromLine, end: intent.fromEnd, to: intent.toLine })
      }
      setLive(null)
      setGuides(null)
      setInsert(null)
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [onOp, onSelect, nodeIds, page, root, zoom])

  if (readonly || navigate) return null
  const shown = live ?? rect
  // Dragging a rubber band over empty space happens with nothing selected, so the layer has to
  // draw that one rectangle on its own before any of the selection chrome exists
  if (!nodeId || !target || !shown) {
    return marquee ? (
      <div className="sel-layer">
        <div
          className="sel-marquee"
          style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
        />
      </div>
    ) : null
  }

  const pad = parseInset(target.attrs.p)
  const margin = parseInset(target.attrs.m)
  const padding = insetRect(shown, pad)
  const marginBox = outsetRect(shown, margin)
  // Edge handles only appear once there is room for them: on a 16px-tall text line the n, e, s and
  // w grips sit on top of each other and none of them can be hit
  const handles = HANDLES.filter((h) =>
    h === 'n' || h === 's' ? shown.h * zoom >= 20 : h === 'e' || h === 'w' ? shown.w * zoom >= 20 : true,
  )
  const scale = 1 / zoom
  /**
   * Gap between a corner and its radius grip, in SCREEN pixels. It shrinks on small boxes, and the
   * grips disappear below 30px, where the north and south grip would sit on top of each other and
   * neither of them could be hit.
   */
  const shortSide = Math.min(shown.w, shown.h) * zoom
  const radiusInset = Math.min(14, Math.max(6, shortSide / 3)) / zoom
  /**
   * The radius badge hangs *outside* the corner so it never sits on the element's own text, and
   * falls back inside when the element hugs the page edge and the chip would be clipped (the layer
   * is `overflow: hidden`, so "outside the page" means "invisible").
   */
  const radiusBadgeAt = (c: Handle) => {
    const inward = cornerInward(c)
    const corner = {
      left: c.includes('w') ? shown.x : shown.x + shown.w,
      top: c.includes('n') ? shown.y : shown.y + shown.h,
    }
    const lead = 24 / zoom
    const candidates = [
      { left: corner.left + inward.x * lead * 0.5, top: corner.top - inward.y * lead },
      { left: corner.left - inward.x * lead, top: corner.top + inward.y * lead * 0.5 },
      { left: corner.left - inward.x * lead, top: corner.top - inward.y * lead },
      { left: corner.left + inward.x * (radiusInset + lead), top: corner.top + inward.y * (radiusInset + lead) },
    ]
    const fits = (p: { left: number; top: number }) =>
      p.left > 12 && p.top > 8 && p.left < page.width - 12 && p.top < page.height - 8
    return candidates.find(fits) ?? candidates[3]
  }
  const roundingBadge = rounding ? { ...radiusBadgeAt(rounding.corner), value: rounding.value } : null
  /**
   * Where a measurement chip goes. Chips are counter-scaled, so at low zoom they are much taller
   * than the gap they describe - a 12px gap at 58% is 7px on screen under a 12px chip. Thin gaps
   * therefore push the number out to the far side of the line instead of straddling the outline.
   */
  const chipPos = (m: Measure) => {
    const gap = (m.axis === 'x' ? m.h : m.w) * zoom
    const thin = m.kind === 'sibling' && gap < 14
    // Edge numbers sit at 72% along the line: the centre is where the size badge hangs, and a
    // centred edge chip would also land right next to the w / e resize handles. Sibling numbers
    // hug the start of the line instead, for the same reason.
    const inset = 14 / zoom
    const along = (start: number, length: number, kind: Measure['kind']) =>
      kind === 'sibling' ? start + inset : start + length * 0.72
    if (m.axis === 'x') {
      const left = m.kind === 'padding' ? m.cx : along(m.x, m.w, m.kind)
      const away = m.cy < shown.y + shown.h / 2 ? -1 : 1
      return { left, top: thin ? m.cy + away * (10 / zoom) : m.cy }
    }
    const top = m.kind === 'padding' ? m.cy : along(m.y, m.h, m.kind)
    const away = m.cx < shown.x + shown.w / 2 ? -1 : 1
    return { left: thin ? m.cx + away * (10 / zoom) : m.cx, top }
  }

  return (
    // Handles take pointers while the layer itself is click-through, so their clicks bubble up to
    // the page frame and read as "clicked empty space" - which deselects the element being
    // handled. Stopping them here keeps a press-and-release on a grip from clearing the selection.
    <div className="sel-layer" onClick={(e) => e.stopPropagation()}>
      {/* The rest of a multi-selection: outlines only, because handles for every element would
          be a field of grips rather than a tool. The primary one keeps the full chrome. */}
      {nodeIds
        .filter((id) => id !== nodeId)
        .map((id) => {
          const r = rectOf(id)
          return r ? (
            <div key={id} className="sel-box multi" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
          ) : null
        })}
      {marginBox && (
        <div
          className="sel-margin"
          style={{ left: marginBox.x, top: marginBox.y, width: marginBox.w, height: marginBox.h }}
        />
      )}
      {padding && (
        <div className="sel-padding" style={{ left: padding.x, top: padding.y, width: padding.w, height: padding.h }} />
      )}
      {/* The dragged copy: same markup, lifted by the element's own CTM and then by the pointer */}
      {ghost && (
        <svg
          className="sel-ghost"
          width={page.width}
          height={page.height}
          viewBox={`0 0 ${page.width} ${page.height}`}
          aria-hidden="true"
        >
          <g
            transform={`translate(${ghost.dx},${ghost.dy}) ${ghost.matrix}`}
            dangerouslySetInnerHTML={{ __html: ghost.html }}
          />
        </svg>
      )}
      {marquee && (
        <div
          className="sel-marquee"
          style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
        />
      )}
      <div className="sel-box" style={{ left: shown.x, top: shown.y, width: shown.w, height: shown.h }} />
      {spacing.map((m, i) =>
        m.kind === 'padding' ? (
          <div
            key={`p${i}`}
            className="sel-chip pad"
            style={{ left: m.cx, top: m.cy, transform: `translate(-50%, -50%) scale(${scale})` }}
            title={`padding ${m.text ?? m.value}`}
          >
            {m.text ?? m.value}
          </div>
        ) : (
          <Fragment key={`m${i}`}>
            <div
              className={`sel-meas ${m.kind}`}
              style={{ left: m.x, top: m.y, width: Math.max(m.w, 1), height: Math.max(m.h, 1) }}
            />
            <div
              className={`sel-chip ${m.kind}`}
              // A sibling gap is only a few pixels tall, so a centred chip would land on top of
              // the resize handle; sliding it along the line keeps both readable and clickable
              style={{ ...chipPos(m), transform: `translate(-50%, -50%) scale(${scale})` }}
              title={m.kind === 'sibling' ? `间距 ${m.value}` : `到父容器边缘 ${m.value}`}
            >
              {m.value}
            </div>
          </Fragment>
        ),
      )}
      {handles.map((h) => (
        <div
          key={h}
          className={`sel-handle h-${h}`}
          style={{ left: handleX(shown, h), top: handleY(shown, h), transform: `translate(-50%, -50%) scale(${scale})` }}
          onPointerDown={(e) => onPointerDown(e, h)}
          title="拖动改变尺寸"
        />
      ))}
      {/*
       * Radius grips are inset in SCREEN pixels, not page pixels: at 58% a page-pixel inset
       * shrinks to six screen px and the round grip lands on top of the square resize handle.
       * They are hidden while another gesture is running, so the box never shows two overlapping
       * sets of grips mid-drag.
       */}
      {live === null &&
        shortSide >= 30 &&
        CORNERS.map((c) => {
          const p = cornerDot(shown, c, radiusInset)
          return (
            <div
              key={`r${c}`}
              className={`sel-radius r-${c}`}
              style={{ left: p.left, top: p.top, transform: `translate(-50%, -50%) scale(${scale})` }}
              onPointerDown={(e) => onRadiusDown(e, c)}
              title="向内拖加圆角，向外拖变直角"
            />
          )
        })}
      {/* Live rounding preview: the radius is written once on release, so this is the feedback */}
      {rounding && (
        <div
          className="sel-round"
          style={{
            left: shown.x,
            top: shown.y,
            width: shown.w,
            height: shown.h,
            borderRadius: rounding.value,
          }}
        />
      )}
      {roundingBadge && (
        <div
          className="sel-chip radius"
          style={{ left: roundingBadge.left, top: roundingBadge.top, transform: `translate(-50%, -50%) scale(${scale})` }}
          title="圆角"
        >
          圆角 {roundingBadge.value}
        </div>
      )}
      {guides?.xs.map((x) => (
        <div key={`x${x}`} className="sel-guide v" style={{ left: x }} />
      ))}
      {guides?.ys.map((y) => (
        <div key={`y${y}`} className="sel-guide h" style={{ top: y }} />
      ))}
      {insert && (
        <div
          className={`sel-insert ${insert.axis === 'y' ? 'h' : 'v'}`}
          style={insert.axis === 'y' ? { top: insert.at } : { left: insert.at }}
        />
      )}
      <div
        className="sel-size"
        style={{
          left: shown.x + shown.w / 2,
          top: shown.y + shown.h + 6,
          transform: `translate(-50%, 0) scale(${scale})`,
        }}
      >
        {Math.round(shown.w)} × {Math.round(shown.h)}
      </div>
    </div>
  )
}

/** A point `inset` px inside a corner, along the diagonal towards the centre */
function cornerDot(r: Rect, corner: Handle, inset: number): { left: number; top: number } {
  const inward = cornerInward(corner)
  return {
    left: (corner.includes('w') ? r.x : r.x + r.w) + inward.x * inset,
    top: (corner.includes('n') ? r.y : r.y + r.h) + inward.y * inset,
  }
}

function handleX(r: Rect, h: Handle): number {
  if (h.includes('w')) return r.x
  if (h.includes('e')) return r.x + r.w
  return r.x + r.w / 2
}

function handleY(r: Rect, h: Handle): number {
  if (h.includes('n')) return r.y
  if (h.includes('s')) return r.y + r.h
  return r.y + r.h / 2
}

/** The siblings of one element, with their source lines, measured in page pixels */
function childRects(
  parentEl: Element | null,
  parentId: string,
  page: PageView,
  measure: (id: string) => Rect | null,
): { line: number; endLine: number; rect: Rect }[] {
  // Prefer the layout rects the server sent: they know parent/child exactly, while walking the
  // DOM would also pick up slot children that the flow does not treat as siblings
  const known = page.targets.filter((t) => t.rect && t.parentId === parentId)
  if (known.length > 0) {
    return known.map((t) => ({
      line: t.line,
      endLine: t.endLine,
      rect: { x: t.rect!.x, y: t.rect!.y, w: t.rect!.w, h: t.rect!.h },
    }))
  }
  if (!parentEl) return []
  const out: { line: number; endLine: number; rect: Rect }[] = []
  for (const kid of Array.from(parentEl.children)) {
    const id = kid.getAttribute('data-mk-node')
    if (!id) continue
    const line = page.targets.find((t) => t.nodeId === id)?.line
    const rect = measure(id)
    if (line === undefined || !rect) continue
    out.push({ line, endLine: page.targets.find((t) => t.nodeId === id)?.endLine ?? line, rect })
  }
  return out
}
/**
 * A rectangle between two client points, converted to page pixels.
 *
 * The host's own bounding box is the zero: it is inside the scaled canvas, so dividing by the zoom
 * cancels the viewport transform without any of the parent transforms getting in the way.
 */
function rectBetween(host: HTMLElement, x1: number, y1: number, x2: number, y2: number, zoom: number): Rect {
  const b = host.getBoundingClientRect()
  return {
    x: (Math.min(x1, x2) - b.left) / zoom,
    y: (Math.min(y1, y2) - b.top) / zoom,
    w: Math.abs(x2 - x1) / zoom,
    h: Math.abs(y2 - y1) / zoom,
  }
}

/**
 * The elements inside a rubber band.
 *
 * Only outermost ones: a band that swallows a whole card must select the card, not the card and
 * each of its five children. That is the difference between a selection and a pile.
 */
function bandHits(page: PageView, band: Rect): string[] {
  const inside = (r: Rect) =>
    r.x < band.x + band.w && r.x + r.w > band.x && r.y < band.y + band.h && r.y + r.h > band.y
  const byId = new Map(page.targets.map((t) => [t.nodeId, t]))
  return page.targets
    .filter((t) => t.nodeId !== page.id && t.rect && t.rect.w > 0 && t.rect.h > 0 && inside(t.rect))
    .filter((t) => {
      // Top-level blocks always qualify: a band over the whole page would otherwise select
      // nothing at all, because the page is "inside" it and every block gets skipped
      if (t.parentId === page.id) return true
      const parent = byId.get(t.parentId)
      return !parent?.rect || !inside(parent.rect)
    })
    .map((t) => t.nodeId)
}

/**
 * A detached copy of an element with the transform that puts it back where it was.
 *
 * `outerHTML` keeps the element's own transform and paint; the CTM lifts it from the SVG root, so
 * the copy can be drawn from the layer's origin and then slid by the pointer delta.
 */
function captureGhost(el: SVGGraphicsElement | null): { html: string; matrix: string } | null {
  if (!el || !el.getCTM) return null
  const m = el.getCTM()
  if (!m) return null
  // The copy is decoration, so it must not be clickable: a clone that keeps its edit-mode hit area
  // sits exactly under the pointer, and the click that ends the gesture lands on it - which used to
  // turn a simple click into "select nothing".
  const clone = el.cloneNode(true) as SVGGraphicsElement
  for (const node of [clone, ...Array.from(clone.querySelectorAll('*'))]) {
    node.removeAttribute('data-mk-node')
    node.removeAttribute('data-mk-onclick')
    node.removeAttribute('pointer-events')
    node.removeAttribute('tabindex')
    node.removeAttribute('role')
  }
  return { html: clone.outerHTML, matrix: `matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})` }
}

