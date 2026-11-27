/**
 * DesignMockdown AST.
 * Every node carries a stable id (explicit `#id` or auto-generated);
 * animation targets, event binding, test selectors and collab presence all rely on it.
 */

import type { Pos } from './errors.ts'

export type AttrValue = string | number | boolean
export type Attrs = Record<string, AttrValue>

export interface BaseNode {
  id: string
  pos: Pos
  /**
   * Last source line this node covers, its own lines only (no descendants).
   *
   * The parser stamps it on close because table rows live in `rows` rather than `children`:
   * walking the tree cannot tell that `@table` spans its rows, and an insert "after the table"
   * would land between the header and the data.
   */
  endLine?: number
}

/** Page-level metadata (front-matter / @page attributes) */
export interface PageMeta {
  /** Document title for the preview's browser tab; falls back to the file name */
  title?: string
  canvas?: string
  theme?: string
  width?: number
  height?: number
  bg?: string
  /** L2: the `data:` block, the page's data scope */
  data?: Record<string, unknown>
  /** File-level @theme tokens, merged under this page's own @theme */
  tokens?: Record<string, string>
}

interface ChildHolder {
  children: DocNode[]
  /** Children with slot=xxx are grouped by slot name */
  slots: Record<string, DocNode[]>
}

export interface PageNode extends BaseNode, ChildHolder {
  type: 'page'
  title: string
  meta: PageMeta
  /** Canvas position from `@page {x=..., y=...}`; absent means auto-layout */
  x?: number
  y?: number
  /** 1-based line of the `@page` line */
  startLine?: number
  /** 1-based last line that belongs to this page (inclusive) */
  endLine?: number
  /** `goto:` target: the explicit #id or the page name */
  key?: string
  /**
   * User-defined component templates from `@define`, keyed by name.
   * Kept on the page rather than in a module-level registry so two files in the same process can
   * define the same name without leaking into each other.
   */
  defs?: Record<string, ComponentNode>
}

/**
 * A whole .dm file. A file holds one or more pages; each page is an independent drawing.
 *
 * The document owns what is shared by every page: front-matter defaults, file-level `@theme`
 * tokens and `@define` templates. Pages own only their own body.
 */
export interface DocumentNode {
  type: 'document'
  id: string
  pos: Pos
  pages: PageNode[]
  meta: PageMeta
  /** File-level @theme tokens, applied to every page */
  tokens: Record<string, string>
  /** File-level @define templates, cloned per page at parse time */
  defs: Record<string, ComponentNode>
}

export interface SectionNode extends BaseNode, ChildHolder {
  type: 'section'
  title: string
  level: number
}

export interface ComponentNode extends BaseNode, ChildHolder {
  type: 'component'
  name: string
  /** Inline text content ({} interpolation from L2 onwards) */
  content: string
  attrs: Attrs
  /** table only: row data from a Markdown pipe table */
  rows?: string[][]
  /** theme only: token overrides */
  tokens?: Record<string, string>
  /**
   * Interaction variants from `@state`, keyed by name (hover / active / disabled / ...).
   * Each entry is a set of attribute overrides applied on top of the base attributes.
   */
  states?: Record<string, Attrs>
  /**
   * Entrance animations from `@anim`, keyed by name (fade-in / slide-up / ...).
   * Each entry carries duration / delay / easing overrides.
   */
  anims?: Record<string, Attrs>
  /**
   * The raw text after `@name` / `#id`, exactly as written.
   * L2 needs it to re-split attribute blocks against the data scope: `{t}` and `{primary}` are
   * syntactically identical, so only the scope can decide which is a data reference.
   */
  rawTail?: string
  /**
   * Name of the `@define` template this node was expanded from, if any.
   *
   * Expansion replaces the call site with the template's own root component, so the node keeps the
   * template's `name` (`@feature-card` whose body is a card looks exactly like a card). Tooling
   * that asks "is this already a component?" needs exactly this difference, and only the parser
   * knows it.
   */
  definedAs?: string
  /**
   * Chart data derived from the table this chart references (`@chart-bar {from=#sales}`).
   *
   * Kept off `attrs` on purpose: attributes are the author's text and what the panel edits, so
   * computed numbers stored there would look editable and then be overwritten on the next resolve.
   */
  chart?: import('./chart-source.ts').ChartData
}

export interface TextNode extends BaseNode {
  type: 'text'
  content: string
}

export interface DividerNode extends BaseNode {
  type: 'divider'
  content: string
  attrs: Attrs
}

/** Design annotation (starts with `>`), rendered as a yellow note */
export interface AnnotationNode extends BaseNode {
  type: 'annotation'
  content: string
}

/** `@if {cond}` — the whole subtree is dropped when the condition is falsy */
export interface IfNode extends BaseNode, ChildHolder {
  type: 'if'
  /** The condition expression, without the surrounding braces */
  cond: string
}

/** `@for item in collection` — the subtree is cloned once per item */
export interface ForNode extends BaseNode, ChildHolder {
  type: 'for'
  varName: string
  /** The collection expression */
  over: string
}

export interface ThemeNode extends BaseNode {
  type: 'theme'
  tokens: Record<string, string>
}

export type DocNode =
  | SectionNode
  | ComponentNode
  | TextNode
  | DividerNode
  | AnnotationNode
  | ThemeNode
  | IfNode
  | ForNode

/** Any drawable node: the root page or anything below it */
export type AnyNode = PageNode | DocNode

/** The document root, which owns pages instead of children */
export type RootNode = DocumentNode | AnyNode

export type ContainerNode = PageNode | SectionNode | ComponentNode | IfNode | ForNode
export function isContainer(node: AnyNode): node is ContainerNode {
  return (
    node.type === 'page' ||
    node.type === 'section' ||
    node.type === 'component' ||
    node.type === 'if' ||
    node.type === 'for'
  )
}

/**
 * True for a node marked `hidden`.
 *
 * Hidden means "in the source, out of the picture": layout drops the node and its subtree, so the
 * space it would have taken goes back to its siblings. It stays in the AST, which is what keeps
 * `from=#table` working when the table itself is hidden, and what lets the panel list it again.
 */
export function isHidden(node: AnyNode): boolean {
  if (!('attrs' in node)) return false
  const v = node.attrs.hidden
  return v === true || String(v) === 'true' || String(v) === '1' || String(v) === 'yes'
}

/** Depth-first walk over nodes (the document visits every page) */
export function walk(node: RootNode, visit: (n: RootNode) => void): void {
  visit(node)
  if (node.type === 'document') {
    for (const p of node.pages) walk(p, visit)
    return
  }
  if (isContainer(node)) {
    for (const c of node.children) walk(c, visit)
    for (const list of Object.values(node.slots)) for (const c of list) walk(c, visit)
  }
}
