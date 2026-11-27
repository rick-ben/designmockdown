/**
 * Canvas hit → editable target.
 *
 * The SVG renderer tags every box with `data-mk-node` in edit mode; this module turns such an id
 * back into something the property panel can act on: which source line to rewrite, which attributes
 * exist, and which siblings the node can be reordered against.
 *
 * Everything is recomputed from the AST on every call. Positions drift as soon as an edit lands, so
 * caching them would eventually write to the wrong line - and it would do so silently.
 */

import type { AnyNode, Attrs, ComponentNode, PageNode } from '../core/ast.ts'
import { isHidden } from '../core/ast.ts'
import { getComponent } from '../components/registry.ts'
import { STYLE_KEYS } from '../layout/engine.ts'
import type { NodeRect } from './geometry.ts'

export interface EditableTarget {
  nodeId: string
  /** 1-based source line of the node's own line */
  line: number
  /** Last source line of the node's subtree (its own line when it has no children) */
  endLine: number
  /** Leading spaces on the node's line; filled in by the server, which has the source text */
  indent?: number
  /** Component name, or undefined for page / section / text */
  name?: string
  /** `@define` template this node was expanded from; the panel hides "转为组件" for it */
  define?: string
  /** Marked `hidden`: in the source, off the canvas. The panel lists these so they can come back */
  hidden?: boolean
  /** Inline content */
  content: string
  /** Attributes currently on the line */
  attrs: Attrs
  /** Attribute keys the panel should offer, in a sensible order */
  editableKeys: string[]
  /** Index among the parent's flow children, for reordering */
  index: number
  /** Parent node id */
  parentId: string
  /** Where the node sits on the page (absolute px); filled in by the server after layout */
  rect?: NodeRect | null
  /** Source lines of the siblings, ascending; the node's own line is included */
  siblingLines: number[]
  /** Whether the node can be reordered at all (needs siblings in the same parent) */
  reorderable: boolean
}

/** Attributes shown first in the panel, because they are the ones people reach for */
const PRIORITY_KEYS = ['bg', 'color', 'p', 'm', 'gap', 'w', 'h', 'size', 'rounded', 'border']

/**
 * The keys worth offering for a component: its own defaults plus the global style keys.
 *
 * A component's `defaults` is the honest list of what it reads, and the style keys cover everything
 * the resolver accepts on any box. Anything else on the line is data or a slot marker and is not
 * editable through the panel.
 */
export function editableKeysFor(name: string | undefined): string[] {
  const own = name ? Object.keys(getComponent(name)?.defaults ?? {}) : []
  const all = new Set<string>([...own, ...STYLE_KEYS])
  const ordered = PRIORITY_KEYS.filter((k) => all.has(k))
  for (const k of all) if (!ordered.includes(k)) ordered.push(k)
  return ordered
}

/** Walk the AST collecting every node with its parent and sibling context */
function collect(page: PageNode): Map<string, { node: AnyNode; parent: AnyNode; siblings: AnyNode[] }> {
  const out = new Map<string, { node: AnyNode; parent: AnyNode; siblings: AnyNode[] }>()
  const visit = (node: AnyNode, parent: AnyNode, siblings: AnyNode[]) => {
    out.set(node.id, { node, parent, siblings })
    // AnyNode is a union and leaf nodes carry no children, so both accesses are optional
    const holder = node as Partial<PageNode>
    const kids = holder.children ?? []
    for (const kid of kids) visit(kid, node, kids)
    // Slot children share the parent's line context, so they reorder against their slot siblings
    for (const group of Object.values(holder.slots ?? {})) {
      for (const kid of group) visit(kid, node, group)
    }
  }
  visit(page, page, [])
  return out
}

/** Last source line covered by a node and everything under it */
function subtreeEnd(node: AnyNode, memo: Map<string, number>): number {
  const holder = node as Partial<PageNode>
  // endLine covers the node's own lines, which is the only way to see a table's rows (they live in
  // `rows`, not in `children`); children still widen it for expanded subtrees
  let last = Math.max(node.pos.line, node.endLine ?? 0)
  for (const kid of holder.children ?? []) last = Math.max(last, subtreeEnd(kid, memo))
  for (const group of Object.values(holder.slots ?? {})) {
    for (const kid of group) last = Math.max(last, subtreeEnd(kid, memo))
  }
  memo.set(node.id, last)
  return last
}

/** Subtree end line for every node on the page */
function endLines(page: PageNode): Map<string, number> {
  const memo = new Map<string, number>()
  subtreeEnd(page, memo)
  return memo
}

/** Find the editable target for a node id, or null when the id is unknown */
export function findTarget(page: PageNode, nodeId: string, ends = endLines(page)): EditableTarget | null {
  const index = collect(page)
  const hit = index.get(nodeId)
  if (!hit) return null
  const { node, siblings } = hit

  const comp = node.type === 'component' ? (node as ComponentNode) : undefined
  const name = comp?.name
  const siblingLines = siblings.map((s) => s.pos.line).sort((a, b) => a - b)
  /** Chart bound to a table (`from=#sales`): its numbers come from there, not from the panel */
  const bound = comp?.chart !== undefined


  return {
    nodeId,
    line: node.pos.line,
    endLine: ends.get(nodeId) ?? node.pos.line,
    name,
    define: comp?.definedAs,
    content: comp?.content ?? '',
    attrs: comp?.attrs ?? {},
    // A chart fed by a table has no data of its own: `data` / `labels` are derived on every
    // resolve, so offering them in the panel would promise an edit that the next render undoes
    editableKeys: editableKeysFor(name).filter((k) => !(bound && (k === 'data' || k === 'labels'))),
    index: siblings.findIndex((s) => s.id === nodeId),
    parentId: hit.parent.id,
    siblingLines,
    reorderable: siblings.length > 1,
    hidden: isHidden(node) || undefined,
  }
}

/** Every editable target on the page, in source order. The panel uses this to build its list. */
export function allTargets(page: PageNode): EditableTarget[] {
  // One end-line pass for the whole page: findTarget would otherwise walk the subtree per node
  const ends = endLines(page)
  return [...collect(page).values()]
    .map(({ node }) => findTarget(page, node.id, ends))
    .filter((t): t is EditableTarget => t !== null)
    .sort((a, b) => a.line - b.line)
}
