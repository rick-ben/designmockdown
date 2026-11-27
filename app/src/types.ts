import type { Node } from '@xyflow/react'
import type { CanvasOp, PageView } from './api.ts'
import type { DropSpot } from './edit.ts'

/** Everything a page frame needs from the app */
export type PageNodeData = {
  page: PageView
  /** Id of the selected node inside this page, if any */
  highlight: string | null
  /** Every selected node inside this page; `highlight` is the last (primary) one */
  selectedIds: string[]
  /** Where a component being dragged from the palette would land, in page pixels */
  dropSpot: DropSpot | null
  readonly: boolean
  /** Preview clicks follow goto: links; the workbench selects instead */
  navigate: boolean
  onSelect: (pageKey: string, ids: string[]) => void
  /** Shift+click: add or remove one node from the selection */
  onToggle: (pageKey: string, id: string) => void
  /** Element-level edits from the selection overlay */
  onOp: (op: CanvasOp) => void
  onGoto: (key: string) => void
  /** Open the full-screen player starting at this page */
  onPlay: (pageKey: string) => void
  /** Report where this page's clickable elements are, in page-local pixels */
  onHotspots: (pageKey: string, hotspots: import('./edges.ts').Hotspot[]) => void
  /** Hovering a frame reveals its prototype links; leaving hides them again */
  onHover: (pageKey: string | null) => void
}

export type FlowPageNode = Node<PageNodeData, 'page'>