/**
 * The canvas: every page of the document is a node, and `goto:` actions become edges.
 *
 * Positions are React Flow's own state while dragging, and are written back to the source only on
 * drag stop. Sending an edit per pointer-move would re-parse and re-render the document dozens of
 * times per second - the drag would feel laggy and the undo history would fill with noise.
 *
 * Links follow Figma: the canvas is clean until you point at something. Hovering or selecting a page
 * reveals its own links, so the flow map only appears while you are reading it.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useViewport,
  type Edge,
  type EdgeProps,
  type NodeProps,
  type OnNodeDrag,
} from '@xyflow/react'
import type { CanvasOp, PageView } from './api.ts'
import type { FlowPageNode, PageNodeData } from './types.ts'
import { routeFlow, type FlowFrame, type Hotspot } from './edges.ts'
import type { DropSpot } from './edit.ts'
import { SelectionOverlay } from './Selection.tsx'

export interface CanvasProps {
  pages: PageView[]
  selected: { pageKey: string; nodeId: string | null; extra?: string[] } | null
  readonly: boolean
  /** Follow goto: links on click (preview) instead of selecting (workbench) */
  navigate: boolean
  /** Fit the view whenever this number changes */
  fitSignal: number
  /** Center a single page whenever this token changes (page navigation) */
  focus: { id: string; token: number } | null
  onSelect: (pageKey: string, ids: string[]) => void
  /** Shift+click: add or remove an element from the selection */
  onToggle: (pageKey: string, id: string) => void
  onMove: (page: PageView, x: number, y: number) => void
  /** Element-level edits from the selection overlay (reorder, position, size) */
  onOp: (op: CanvasOp) => void
  /** Where a palette drag would land right now, if it is over a page */
  drop: { pageKey: string; spot: DropSpot } | null
  onGoto: (key: string) => void
  onPlay: (key: string) => void
}

/**
 * Height of the page header strip. Must match `.page-head` in styles.css: the node box includes it,
 * so every coordinate that leaves the frame subtracts it.
 */
export const LABEL_H = 34

/**
 * The header is ordinary card content and scales with the card: a fitted 58% view draws it 20px
 * tall, not 34px. It is deliberately *not* counter-scaled - a strip pinned to a constant screen
 * height reads as a fixed bar floating over a shrinking page.
 */
const HEAD_H = LABEL_H

/** Room left for the panels: the fit must not slide a page card under the inspector */
const FIT_PADDING = { top: 72, left: 236, right: 320, bottom: 210 } as const

/** Padding used when centering a single page: the side panels are narrower than a full fit */
const FOCUS_PADDING = { top: 80, left: 240, right: 328, bottom: 210 } as const

/** Auto layout for pages without an explicit @page position */
function layout(pages: PageView[]): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>()
  let cursor = 0
  for (const page of pages) {
    const x = page.x ?? cursor
    const y = (page.y ?? 0) - LABEL_H
    out.set(page.id, { x, y })
    cursor = Math.max(cursor, x + page.width + 80)
  }
  return out
}

type GotoData = { path: string }

function GotoEdge({ data, markerEnd, style }: EdgeProps) {
  const path = (data as GotoData | undefined)?.path ?? ''
  // The visible line is 1.5px; the grab band is 20px, otherwise a link is impossible to click
  return <BaseEdge path={path} markerEnd={markerEnd} style={style} interactionWidth={20} />
}

/** Same list in the same order? Used to keep measurement from re-rendering the canvas on every frame */
function sameHotspots(a: Hotspot[], b: Hotspot[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const p = a[i]
    const q = b[i]
    if (p.action !== q.action || p.x !== q.x || p.y !== q.y || p.w !== q.w || p.h !== q.h) return false
  }
  return true
}

/**
 * Is this frame byte-for-byte the one already on screen?
 *
 * React Flow re-renders a node whenever the node object changes, and a palette drag changes the
 * drop hint several times a second. Handing back the untouched nodes keeps that to the one frame
 * under the pointer instead of repainting the whole canvas.
 */
function sameFrame(node: FlowPageNode, pos: { x: number; y: number }, draggable: boolean, data: PageNodeData): boolean {
  const a = node.data
  return (
    node.position.x === pos.x &&
    node.position.y === pos.y &&
    node.draggable === draggable &&
    a.page === data.page &&
    a.highlight === data.highlight &&
    a.readonly === data.readonly &&
    a.navigate === data.navigate &&
    a.dropSpot === data.dropSpot &&
    a.selectedIds.length === data.selectedIds.length &&
    a.selectedIds.every((id, i) => id === data.selectedIds[i]) &&
    a.onSelect === data.onSelect &&
    a.onToggle === data.onToggle &&
    a.onOp === data.onOp &&
    a.onGoto === data.onGoto &&
    a.onPlay === data.onPlay &&
    a.onHotspots === data.onHotspots &&
    a.onHover === data.onHover
  )
}

function PageFrame({ data, selected }: NodeProps<FlowPageNode>) {
  const {
    page,
    highlight,
    selectedIds,
    dropSpot,
    readonly,
    navigate,
    onSelect,
    onToggle,
    onOp,
    onGoto,
    onPlay,
    onHotspots,
    onHover,
  } = data
  // Editing chrome (handles, spacing bands, drag) belongs to design mode only: preview walks the
  // prototype, it does not restructure it
  const editable = !readonly && !navigate
  const body = useRef<HTMLDivElement>(null)
  const { zoom: rawZoom } = useViewport()
  const zoom = rawZoom || 1
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  // The highlight is measured in page pixels, not screen pixels: the frame is scaled by the viewport
  useLayoutEffect(() => {
    const root = body.current
    if (!root || !highlight) {
      setBox(null)
      return
    }
    const el = root.querySelector(`[data-mk-node="${CSS.escape(highlight)}"]`) as SVGGraphicsElement | null
    if (!el) {
      setBox(null)
      return
    }
    const a = el.getBoundingClientRect()
    const b = root.getBoundingClientRect()
    setBox({ x: (a.left - b.left) / zoom, y: (a.top - b.top) / zoom, w: a.width / zoom, h: a.height / zoom })
  }, [highlight, page.svg, zoom])

  // Where the links start. Measured in the page's own coordinate system, so panning and zooming never
  // moves a line head; the SVG viewBox is 1:1 with the page, which makes the numbers interchangeable.
  useLayoutEffect(() => {
    const root = body.current
    if (!root) return
    const list: Hotspot[] = []
    const nodes = root.querySelectorAll('[data-mk-onclick]')
    for (const node of Array.from(nodes)) {
      const action = node.getAttribute('data-mk-onclick') ?? ''
      if (!action.startsWith('goto:')) continue
      const g = node as SVGGraphicsElement
      let x = 0
      let y = 0
      let w = 0
      let h = 0
      try {
        const bb = g.getBBox()
        const m = g.getCTM()
        if (m) {
          const sx = Math.hypot(m.a, m.b)
          const sy = Math.hypot(m.c, m.d)
          x = m.a * bb.x + m.c * bb.y + m.e
          y = m.b * bb.x + m.d * bb.y + m.f
          w = bb.width * sx
          h = bb.height * sy
        }
      } catch {
        // getBBox throws on detached elements; the rect fallback below is enough then
      }
      if (w <= 0 || h <= 0) {
        const a = g.getBoundingClientRect?.()
        const b = root.getBoundingClientRect()
        if (!a || !b.width) continue
        x = (a.left - b.left) / zoom
        y = (a.top - b.top) / zoom
        w = a.width / zoom
        h = a.height / zoom
      }
      list.push({ action, x, y, w, h })
    }
    onHotspots(page.key, list)
  }, [page.key, page.svg, zoom, onHotspots])

  const onClick = useCallback(
    (e: React.MouseEvent) => {
      const el = (e.target as Element).closest('[data-mk-node]')
      const hit = el?.getAttribute('data-mk-node') ?? null
      // The page root is not an editable element: selecting it means selecting the page
      const nodeId = hit === page.id ? null : hit
      if (navigate) {
        const action = (e.target as Element).closest('[data-mk-onclick]')?.getAttribute('data-mk-onclick') ?? ''
        if (action.startsWith('goto:')) {
          onGoto(action.slice(5))
          return
        }
      }
      if (readonly) return
      // Shift adds or removes one element: that is how a multi-selection is built without a rubber
      // band, and a page has no "frame" to select first.
      if (e.shiftKey && nodeId) {
        onToggle(page.key, nodeId)
        return
      }
      onSelect(page.key, nodeId ? [nodeId] : [])
    },
    [navigate, onGoto, onSelect, onToggle, page.key, page.id, readonly],
  )

  return (
    <div
      className={`page-frame${selected ? ' is-selected' : ''}`}
      data-page-key={page.key}
      onClick={onClick}
      onMouseEnter={() => onHover(page.key)}
      onMouseLeave={() => onHover(null)}
      style={{ width: page.width, height: page.height + HEAD_H }}
    >
      {/* Invisible anchors: edges need handles, but a page frame has no visible ones */}
      <Handle type="target" position={Position.Left} className="ghost-handle" />
      <Handle type="source" position={Position.Right} className="ghost-handle" />
      {/* The header is plain card content: no counter-scaling, it shrinks with everything else */}
      <div className="page-head" style={{ height: HEAD_H }}>
        <div className="page-head-inner">
          <button
            className="page-play"
            title="交互预览"
            aria-label={`从「${page.name}」开始播放`}
            // The button sits outside the drag handle, and the click must not select the frame either
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onPlay(page.key)
            }}
          >
            <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
              <path d="M3 1.6 L10.2 6 L3 10.4 Z" fill="currentColor" />
            </svg>
          </button>
          <div className="page-drag page-title" title="拖动页面位置">
            <span className="name">{page.name}</span>
            <span className="dims">
              {page.width}×{page.height}
            </span>
          </div>
          {page.svg === null && <span className="bad">!</span>}
        </div>
      </div>
      <div className="page-body" ref={body}>
        {page.svg ? (
          <div className="svg-host" dangerouslySetInnerHTML={{ __html: page.svg }} />
        ) : (
          <div className="page-error">第 {page.line} 行的页面无法渲染</div>
        )}
        {box && !editable && (
          <div className="node-highlight" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />
        )}
        {editable && (
          <SelectionOverlay
            page={page}
            nodeId={highlight}
            nodeIds={selectedIds}
            root={body}
            zoom={zoom}
            readonly={readonly}
            navigate={navigate}
            onSelect={(ids) => onSelect(page.key, ids)}
            onOp={onOp}
          />
        )}
        {editable && dropSpot && (
          <>
            <div
              className="drop-box"
              style={{
                left: dropSpot.container.x,
                top: dropSpot.container.y,
                width: dropSpot.container.w,
                height: dropSpot.container.h,
              }}
            />
            <div
              className={`drop-line ${dropSpot.gap.axis === 'y' ? 'h' : 'v'}`}
              style={
                dropSpot.gap.axis === 'y'
                  ? { top: dropSpot.gap.at, left: dropSpot.gap.from, width: dropSpot.gap.to - dropSpot.gap.from }
                  : { left: dropSpot.gap.at, top: dropSpot.gap.from, height: dropSpot.gap.to - dropSpot.gap.from }
              }
            />
          </>
        )}
      </div>
    </div>
  )
}

const nodeTypes = { page: PageFrame }
const edgeTypes = { goto: GotoEdge }

const EDGE_DEFAULT = '#b9c3da'
const EDGE_ACTIVE = '#4f6ef7'

export function Canvas({
  pages,
  selected,
  readonly,
  navigate,
  fitSignal,
  focus,
  onSelect,
  onToggle,
  onMove,
  onOp,
  drop,
  onGoto,
  onPlay,
}: CanvasProps) {
  const positions = useMemo(() => layout(pages), [pages])
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowPageNode>([])
  const [edges, setEdges] = useEdgesState<Edge>([])
  const { fitView, zoomIn, zoomOut } = useReactFlow()
  const [zoom, setZoom] = useState(1)
  const [hotspots, setHotspots] = useState<Map<string, Hotspot[]>>(() => new Map())
  const [hovered, setHovered] = useState<string | null>(null)
  const clearTimer = useRef<number | null>(null)

  const selectedKey = selected?.pageKey ?? null
  // Hover wins over selection: pointing somewhere else should show that page's links immediately
  const revealKey = hovered ?? selectedKey

  const reportHotspots = useCallback((pageKey: string, list: Hotspot[]) => {
    setHotspots((prev) => {
      const old = prev.get(pageKey)
      if (old && sameHotspots(old, list)) return prev
      const next = new Map(prev)
      next.set(pageKey, list)
      return next
    })
  }, [])

  const onHover = useCallback((pageKey: string | null) => {
    if (clearTimer.current !== null) {
      window.clearTimeout(clearTimer.current)
      clearTimer.current = null
    }
    // Leaving a frame must not snap the links away while the pointer travels towards them
    if (pageKey === null) {
      clearTimer.current = window.setTimeout(() => setHovered(null), 140)
      return
    }
    setHovered(pageKey)
  }, [])

  useEffect(
    () => () => {
      if (clearTimer.current !== null) window.clearTimeout(clearTimer.current)
    },
    [],
  )

  const frames = useMemo<FlowFrame[]>(
    () =>
      pages.map((page) => {
        const pos = positions.get(page.id) ?? { x: 0, y: 0 }
        return {
          id: page.id,
          key: page.key,
          name: page.name,
          x: pos.x,
          // Links anchor at the top of the page body, i.e. just below the header strip
          y: pos.y + HEAD_H,
          width: page.width,
          height: page.height,
          hotspots: hotspots.get(page.key) ?? [],
        }
      }),
    [pages, positions, hotspots, zoom],
  )

  const routes = useMemo(() => routeFlow(frames), [frames])
  const keyById = useMemo(() => new Map(pages.map((p) => [p.id, p.key])), [pages])

  // Fit padding no longer reserves room above the frames: return links travel underneath now
  const fitOptions = useMemo(() => ({ padding: FIT_PADDING }), [])

  useEffect(() => {
    setNodes((prev) => {
      const before = new Map(prev.map((n) => [n.id, n]))
      return pages.map((page) => {
        const pos = positions.get(page.id) ?? { x: 0, y: 0 }
        const onThisPage = selected?.pageKey === page.key
        const data: PageNodeData = {
          page,
          highlight: onThisPage ? selected.nodeId : null,
          // Multi-selection is per page: the overlay only draws what belongs to its own frame
          selectedIds: onThisPage
            ? [selected.nodeId, ...(selected.extra ?? [])].filter((id): id is string => !!id)
            : [],
          dropSpot: drop?.pageKey === page.key ? drop.spot : null,
          readonly,
          navigate,
          onSelect,
          onToggle,
          onOp,
          onGoto,
          onPlay,
          onHotspots: reportHotspots,
          onHover,
        }
        const old = before.get(page.id)
        // React Flow re-renders a node whenever its object identity changes, so handing back the
        // same node for pages that did not change keeps a moving drop hint from repainting (and
        // visibly flickering) every other page on the canvas.
        if (old && sameFrame(old, pos, !readonly, data)) return old
        return {
          ...old,
          id: page.id,
          type: 'page',
          position: pos,
          // No fixed width/height: the frame carries them and the header shrinks with the zoom, so
          // React Flow has to measure the rendered box instead of being told a stale size.
          dragHandle: '.page-drag',
          draggable: !readonly,
          data,
        }
      })
    })
  }, [pages, positions, selected, readonly, navigate, onSelect, onToggle, onOp, drop, onGoto, onPlay, reportHotspots, onHover, setNodes])

  useEffect(() => {
    setEdges(
      routes.map((route) => {
        const from = keyById.get(route.source) ?? ''
        const out = revealKey !== null && from === revealKey
        const incoming = revealKey !== null && route.targetKey === revealKey
        const visible = out || incoming
        const color = out ? EDGE_ACTIVE : EDGE_DEFAULT
        return {
          id: route.id,
          source: route.source,
          target: route.target,
          type: 'goto',
          data: { path: route.path } satisfies GotoData,
          hidden: !visible,
          selectable: false,
          focusable: false,
          style: {
            stroke: color,
            strokeWidth: out ? 1.6 : 1.1,
            // Incoming links answer "who comes to me"; they stay quieter than the page's own links
            opacity: out ? 1 : incoming ? 0.45 : 0,
          },
          markerEnd: { type: 'arrowclosed', color, width: 12, height: 12 },
        } satisfies Edge
      }),
    )
  }, [routes, revealKey, keyById, setEdges])

  const dragStop: OnNodeDrag<FlowPageNode> = useCallback(
    (_e, node) => {
      // The node box includes the label strip; the source position is the page body's top
      onMove(node.data.page, Math.round(node.position.x), Math.round(node.position.y) + LABEL_H)
    },
    [onMove],
  )

  const didFit = useRef(false)

  // The document arrives after mount, so the fitView prop runs against an empty canvas. Fit once
  // the first real pages are in and measured.
  useEffect(() => {
    if (didFit.current || pages.length === 0) return
    didFit.current = true
    const timer = window.setTimeout(() => void fitView({ ...fitOptions, duration: 0 }), 120)
    return () => window.clearTimeout(timer)
  }, [pages.length, fitView, fitOptions])

  useEffect(() => {
    if (fitSignal > 0) void fitView({ ...fitOptions, duration: 260 })
  }, [fitSignal, fitView, fitOptions])

  // Page navigation: center the target frame instead of re-fitting the whole document
  useEffect(() => {
    if (focus) void fitView({ nodes: [{ id: focus.id }], padding: FOCUS_PADDING, duration: 300, maxZoom: 1 })
    // The token is the trigger: the id alone would not fire when the same page is clicked twice
  }, [focus?.token, fitView])

  const fit = useCallback(() => {
    void fitView({ ...fitOptions, duration: 260 })
  }, [fitView, fitOptions])

  const onEdgeClick = useCallback(
    (_e: React.MouseEvent, edge: Edge) => {
      void fitView({ nodes: [{ id: edge.target }], padding: FOCUS_PADDING, duration: 300, maxZoom: 1 })
      if (!navigate) onSelect(keyById.get(edge.target) ?? '', [])
    },
    [fitView, keyById, navigate, onSelect],
  )

  return (
    <div className="canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={dragStop}
        onNodeDragStart={() => setHovered(null)}
        onEdgeClick={onEdgeClick}
        onPaneClick={() => onSelect('', [])}
        onMove={(_e, vp) => setZoom(vp.zoom)}
        minZoom={0.05}
        maxZoom={2.5}
        zoomOnScroll={false}
        zoomOnPinch
        panOnScroll
        panOnScrollSpeed={0.8}
        panOnDrag
        selectionOnDrag={false}
        // React Flow binds Shift to its own rubber-band selection, which swallowed every
        // Shift+drag on an element before the overlay could see it. Multi-select of pages is not a
        // feature here, so the shortcut is handed back to the canvas.
        selectionKeyCode={null}
        nodesConnectable={false}
        nodesDraggable={!readonly}
        edgesFocusable={false}
        onlyRenderVisibleElements
        proOptions={{ hideAttribution: true }}
        fitViewOptions={fitOptions}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#d3d9e6" />
        {/*
         * React Flow parks the minimap in the corner, where the inspector sits on top of it;
         * both floats move left of the panel and stack vertically instead.
         */}
        <MiniMap
          pannable
          zoomable
          nodeColor="#4F6EF7"
          maskColor="rgba(237, 239, 244, 0.72)"
          style={{
            // Small enough that the fit can keep the page cards clear of it: every pixel of
            // height here is a pixel the canvas cannot use
            width: 148,
            height: 98,
            right: 'calc(var(--panel-w-right) + 17px)',
            bottom: 64,
          }}
        />
      </ReactFlow>

      <div className="zoombar" data-nodrag>
        <button onClick={() => void zoomOut({ duration: 120 })} title="缩小">
          −
        </button>
        <span className="pct">{Math.round(zoom * 100)}%</span>
        <button onClick={() => void zoomIn({ duration: 120 })} title="放大">
          +
        </button>
        <span className="sep" />
        <button onClick={fit} title="适应画布 (F)">
          适应
        </button>
      </div>
    </div>
  )
}