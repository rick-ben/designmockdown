/**
 * The component definition contract.
 * Every component = defaults + intrinsic size + render function.
 */

import type { Attrs } from '../core/ast.ts'
import type { LayoutBox, Style } from '../layout/types.ts'
import type { Theme } from '../core/tokens.ts'

/** Palette grouping: what the component is for, not which file it lives in */
export type ComponentCategory = 'layout' | 'content' | 'form' | 'nav' | 'data' | 'feedback'

export interface RenderContext {
  /** Directory of the .dm file, used to resolve image paths */
  baseDir: string
  theme: Theme
  /** Collects <defs> content (filters, gradients, clip paths) */
  defs: string[]
  /** Generates an id unique within the document */
  uid: (prefix: string) => string
  /** Prototype mode: onclick and other interactions take effect */
  interactive: boolean
  /**
   * Edit mode: the renderer tags every box with data-mk-node so the workbench can map a canvas
   * click back to its AST node. Off for every static export.
   */
  editMode: boolean
  /** Play `@anim` entrance animations (`RenderOptions.animate`); absent means the still render */
  animate?: boolean
}

export interface IntrinsicSize {
  width?: number
  height?: number
}

export interface ComponentDef {
  name: string
  /** Default attributes; user-written attributes override them */
  defaults?: Attrs
  /** Intrinsic size when w/h are not given explicitly */
  intrinsic?: (attrs: Attrs, style: Style, theme: Theme, content: string) => IntrinsicSize
  /** Renders itself only (children are handled by the renderer) */
  render: (box: LayoutBox, ctx: RenderContext) => string
  /** true means the component places its own children/slots; the renderer stops drawing them */
  handlesChildren?: boolean
  /**
   * true means the component's inline content (`@card 标题`) is painted as a measured text child.
   *
   * Opt in only for pure containers: components that read box.text themselves (button, input, navbar,
   * stat, avatar, badge, tag, alert, loading, quote, code, ...) must leave this off, or their label
   * would be drawn twice. Leaving it off used to mean the text was dropped silently - the synthesized
   * child box was never measured, so it rendered nothing and took no space.
   */
  textAsChild?: boolean
  /** Palette grouping; set in registry.ts, not on the individual definitions */
  category?: ComponentCategory
  /**
   * Inline content the palette thumbnail renders with. Without it a text-bearing component
   * (`@button` with no label, `@input` with no placeholder) draws as an empty box, which tells
   * the user nothing about what the component does.
   */
  sample?: string
  /** One-line description shown by `schema`; only plugins set it */
  doc?: string
  /**
   * Semantic-backend hooks (DOM / React). Only plugins provide them.
   *
   * Built-ins keep their per-component branches in dom.ts / react.ts: turning those two switches
   * into hooks would be a rewrite of both backends, and the plugin feature does not need it.
   * Returning null (or omitting the hook) falls back to the generic box either way.
   */
  dom?: (box: LayoutBox, ctx: SemanticContext) => string | null
  react?: (box: LayoutBox, ctx: SemanticContext) => string | null
}

/**
 * What a semantic-backend hook is given.
 *
 * There are no absolute coordinates here: the DOM and React backends use flexbox, so `box.x` /
 * `box.y` are laid out by the browser. A hook expresses structure and style, never a position.
 */
export interface SemanticContext {
  theme: Theme
  baseDir: string
  /** `style="…"` in HTML, `style={{…}}` in JSX: one Style, in the backend's own spelling */
  style(style: Style): string
  /** The component's inline content, wrapped lines already joined */
  text(box: LayoutBox): string
  /** Escape text for this backend (HTML entities / JSX braces) */
  escape(text: string): string
}

/**
 * What a plugin hands to `registerComponent`.
 *
 * Deliberately the same shape as ComponentDef: the registry merges the two, so a plugin that
 * omits a field inherits it from its `extends` base (or gets nothing, when it has no base).
 */
export interface ComponentPlugin {
  name: string
  /** Contract version; defaults to 1. A plugin newer than this build is refused, not half-run */
  api?: number
  /** Copy another component's fields first, then apply this object's */
  extends?: string
  defaults?: Attrs
  intrinsic?: ComponentDef['intrinsic']
  render?: ComponentDef['render']
  textAsChild?: boolean
  doc?: string
  /** Palette metadata; without it the component lands in the plugin section */
  group?: string
  category?: ComponentCategory
  sample?: string
  preview?: string[]
  container?: boolean
  dom?: ComponentDef['dom']
  react?: ComponentDef['react']
}
