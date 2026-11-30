/**
 * DesignMockdown Layout Engine.
 *
 * Implements a sufficient flex/grid subset:
 * - column (default): children stack top to bottom, width stretches by default;
 * - row (@row): children lay out at their intrinsic width, flex=1 distributes the leftover space;
 * - grid (@grid): equal-width cells, row major;
 * - intrinsic size: every component may declare an intrinsic width and height.
 *
 * Conventions:
 * - a box's children are positioned relative to its own origin; the parent only translates;
 * - box.children are positioned by the layout engine; box.slots are measured only and placed by the component render function.
 */

import type { AnyNode, Attrs, AttrValue, DocNode } from '../core/ast.ts'
import { isContainer, isHidden } from '../core/ast.ts'
import type { Theme } from '../core/tokens.ts'
import {
  FONT_SIZE_SCALE,
  FONT_WEIGHT_SCALE,
  RADIUS_SCALE,
  SHADOW_SCALE,
  SPACE_SCALE,
  lookupToken,
} from '../core/tokens.ts'
import { measureText, wrapText } from './measure.ts'
import { finiteOr, maybeNum } from './units.ts'
import type { Align, Dim, EdgeInsets, Justify, LayoutBox, PinPosition, Style } from './types.ts'
import { PIN_POSITIONS } from './types.ts'
import { DesignMockdownError } from '../core/errors.ts'
import { getComponent } from '../components/registry.ts'

const ZERO_INSET: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 }

/** A layout item: either an AST node or an already-built box (such as a section title) */
type Item = DocNode | LayoutBox

function isBox(item: Item): item is LayoutBox {
  return (item as LayoutBox).kind !== undefined
}

/* ------------------------------------------------------------------ value parsing */


function resolveColor(v: AttrValue | undefined, theme: Theme, fallback?: string): string | undefined {
  if (v === undefined || v === true || typeof v === 'number') return fallback
  const s = String(v)
  if (s === 'none' || s === 'transparent') return undefined
  return lookupToken(theme, s) ?? s
}

function resolveLen(v: AttrValue | undefined, theme: Theme, fallback: number): number {
  if (v === undefined || v === true) return fallback
  if (typeof v === 'number') return v
  const s = String(v)
  const n = maybeNum(s)
  if (n !== undefined) return n
  if (s in SPACE_SCALE) return SPACE_SCALE[s]
  const token = lookupToken(theme, s)
  if (token !== undefined) {
    const tn = maybeNum(token)
    if (tn !== undefined) return tn
  }
  return fallback
}

function resolveDim(v: AttrValue | undefined, fallback: 'auto' | 'full'): Dim {
  if (v === undefined || v === true) return { kind: fallback }
  if (typeof v === 'number') return { kind: 'px', value: v }
  const s = String(v)
  if (s === 'full' || s === '100%') return { kind: 'full' }
  if (s === 'fit' || s === 'auto' || s === 'content') return { kind: 'auto' }
  const pct = /^(\d+(?:\.\d+)?)%$/.exec(s)
  if (pct) return { kind: 'pct', value: Number(pct[1]) }
  const n = maybeNum(s)
  if (n !== undefined) return { kind: 'px', value: n }
  return { kind: fallback }
}

function resolveInset(v: AttrValue | undefined, theme: Theme, fallback: number): EdgeInsets {
  if (v === undefined || v === true) return { top: fallback, right: fallback, bottom: fallback, left: fallback }
  if (typeof v === 'number') return { top: v, right: v, bottom: v, left: v }
  const nums = String(v)
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => resolveLen(p, theme, fallback))
  if (nums.length === 1) return { top: nums[0], right: nums[0], bottom: nums[0], left: nums[0] }
  if (nums.length === 2) return { top: nums[0], right: nums[1], bottom: nums[0], left: nums[1] }
  // Three values are CSS's top / horizontal / bottom shorthand; without it p=64 24 0 falls back entirely
  if (nums.length === 3) return { top: nums[0], right: nums[1], bottom: nums[2], left: nums[1] }
  if (nums.length === 4) return { top: nums[0], right: nums[1], bottom: nums[2], left: nums[3] }
  return { top: fallback, right: fallback, bottom: fallback, left: fallback }
}

/**
 * Expand the shorthand (p/m) into four sides, then let single-side attributes (pt/pr/pb/pl) override.
 *
 * The fallback must be the value already in baseStyle: passing 0 once silently
 * overwrote the section default margin-top:32 and every module gap was lost.
 */
function sideInset(attrs: Attrs, theme: Theme, base: EdgeInsets, shorthand?: AttrValue): EdgeInsets {
  const inset = shorthand === undefined ? base : resolveInset(shorthand, theme, base.top)
  return {
    top: attrs.pt !== undefined ? resolveLen(attrs.pt, theme, inset.top) : inset.top,
    right: attrs.pr !== undefined ? resolveLen(attrs.pr, theme, inset.right) : inset.right,
    bottom: attrs.pb !== undefined ? resolveLen(attrs.pb, theme, inset.bottom) : inset.bottom,
    left: attrs.pl !== undefined ? resolveLen(attrs.pl, theme, inset.left) : inset.left,
  }
}

function sideMargin(attrs: Attrs, theme: Theme, base: EdgeInsets, shorthand?: AttrValue): EdgeInsets {
  const inset = shorthand === undefined ? base : resolveInset(shorthand, theme, base.top)
  return {
    top: attrs.mt !== undefined ? resolveLen(attrs.mt, theme, inset.top) : inset.top,
    right: attrs.mr !== undefined ? resolveLen(attrs.mr, theme, inset.right) : inset.right,
    bottom: attrs.mb !== undefined ? resolveLen(attrs.mb, theme, inset.bottom) : inset.bottom,
    left: attrs.ml !== undefined ? resolveLen(attrs.ml, theme, inset.left) : inset.left,
  }
}

/* ------------------------------------------------------------- style= escape hatch */

/**
 * The L1 escape hatch: `style="padding:16px;background:brand;border-radius:8px"`.
 *
 * Only the property families the layout engine can actually consume are supported (box model,
 * colors, radius, font size). Anything else - calc(), var(), transforms - is silently skipped:
 * the hatch is best-effort by design, and a design draft must never fail to render because of it.
 * Declarations are separated by `;`, or by `,` when the next segment looks like `prop:`.
 */
const STYLE_ESCAPE_PROPS = new Set([
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'background', 'background-color', 'border-radius', 'font-size', 'color',
])

export function applyStyleEscape(style: Style, css: string, theme: Theme): void {
  for (const decl of css.split(/[;,](?=\s*[a-zA-Z-]+\s*:)/)) {
    const idx = decl.indexOf(':')
    if (idx < 0) continue
    const prop = decl.slice(0, idx).trim().toLowerCase()
    const raw = decl.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
    if (raw === '' || !STYLE_ESCAPE_PROPS.has(prop)) continue
    switch (prop) {
      case 'padding':
        style.padding = resolveInset(raw, theme, 0)
        break
      case 'padding-top':
        style.padding = { ...style.padding, top: resolveLen(raw, theme, style.padding.top) }
        break
      case 'padding-right':
        style.padding = { ...style.padding, right: resolveLen(raw, theme, style.padding.right) }
        break
      case 'padding-bottom':
        style.padding = { ...style.padding, bottom: resolveLen(raw, theme, style.padding.bottom) }
        break
      case 'padding-left':
        style.padding = { ...style.padding, left: resolveLen(raw, theme, style.padding.left) }
        break
      case 'margin':
        style.margin = resolveInset(raw, theme, 0)
        break
      case 'margin-top':
        style.margin = { ...style.margin, top: resolveLen(raw, theme, style.margin.top) }
        break
      case 'margin-right':
        style.margin = { ...style.margin, right: resolveLen(raw, theme, style.margin.right) }
        break
      case 'margin-bottom':
        style.margin = { ...style.margin, bottom: resolveLen(raw, theme, style.margin.bottom) }
        break
      case 'margin-left':
        style.margin = { ...style.margin, left: resolveLen(raw, theme, style.margin.left) }
        break
      case 'background':
      case 'background-color':
        // 'none' / 'transparent' resolve to undefined, which correctly clears the background
        style.bg = resolveColor(raw, theme, style.bg)
        break
      case 'border-radius':
        style.radius = resolveLen(raw, theme, style.radius ?? 0)
        break
      case 'font-size':
        style.fontSize = resolveLen(raw, theme, style.fontSize)
        break
      case 'color':
        style.color = resolveColor(raw, theme, style.color)
        break
      default:
        break
    }
  }
}

/* ------------------------------------------------------------- style parsing */

/**
 * Every attribute the style resolver understands.
 *
 * Exported because the workbench's property panel needs the same list to decide what it can offer
 * for editing; a second copy would drift and the panel would show keys the resolver ignores.
 */
export const STYLE_KEYS = new Set([
  'dir', 'wrap', 'justify', 'align', 'align-self', 'gap',
  'p', 'pt', 'pr', 'pb', 'pl', 'm', 'mt', 'mr', 'mb', 'ml',
  'w', 'h', 'flex', 'order', 'min-w', 'max-w', 'min-h', 'max-h',
  'bg', 'rounded', 'bw', 'border', 'shadow', 'op', 'position', 'x', 'y', 'z', 'overflow',
  'size', 'weight', 'line', 'ls', 'text-align', 'color', 'hidden',
])

function kindOf(node: AnyNode): string {
  switch (node.type) {
    case 'page':
      return 'page'
    case 'section':
      return 'section'
    case 'text':
      return 'text'
    case 'divider':
      return 'divider'
    case 'annotation':
      return 'annotation'
    case 'theme':
      return 'theme'
    case 'if':
    case 'for':
      // Control flow is expanded away before layout; reaching here means the resolver was skipped
      return node.type
    default:
      return node.name
  }
}

function attrsOf(node: AnyNode): Attrs {
  if (node.type === 'component') {
    const def = getComponent(node.name)
    return { ...(def?.defaults ?? {}), ...node.attrs }
  }
  if (node.type === 'divider') return node.attrs
  return {}
}

function childrenOf(node: AnyNode): DocNode[] {
  // Hidden children never reach arrangement: dropping them here (rather than in the renderer)
  // is what gives their space back to the siblings, and it keeps every backend in agreement.
  return isContainer(node) ? node.children.filter((c) => !isHidden(c)) : []
}

function textOf(node: AnyNode): string {
  switch (node.type) {
    case 'text':
      return node.content
    case 'component':
      return node.content
    case 'divider':
      return node.content
    case 'annotation':
      return node.content
    default:
      return ''
  }
}

function baseStyle(kind: string, theme: Theme): Style {
  const font = maybeNum(lookupToken(theme, 'font')) ?? 14
  const common: Style = {
    direction: 'column',
    wrap: false,
    justifyContent: 'start',
    alignItems: 'stretch',
    gap: 0,
    padding: ZERO_INSET,
    margin: ZERO_INSET,
    widthDim: { kind: 'auto' },
    heightDim: { kind: 'auto' },
    flexGrow: 0,
    flexShrink: 1,
    borderWidth: 0,
    fontSize: font,
    fontWeight: 400,
    lineHeight: Math.round(font * 1.6),
    textAlign: 'left',
    letterSpacing: 0,
    opacity: 1,
    position: 'static',
    overflow: 'visible',
    extra: {},
  }

  if (kind === 'page') return { ...common, bg: lookupToken(theme, 'bg') }
  if (kind === 'section') {
    const fs = maybeNum(lookupToken(theme, 'font-lg')) ?? 16
    return {
      ...common,
      gap: 12,
      margin: { top: 32, right: 0, bottom: 0, left: 0 },
      fontSize: fs,
      fontWeight: 600,
      lineHeight: Math.round(fs * 1.4),
    }
  }
  if (kind === 'text') return { ...common, color: lookupToken(theme, 'text') }
  if (kind === 'divider') {
    return { ...common, heightDim: { kind: 'px', value: 1 }, margin: { top: 16, right: 0, bottom: 16, left: 0 } }
  }
  if (kind === 'annotation') {
    return { ...common, fontSize: 12, lineHeight: 18, color: '#8A6D1F' }
  }
  return common
}

export function resolveStyle(node: AnyNode, theme: Theme): Style {
  const kind = kindOf(node)
  const style = baseStyle(kind, theme)
  const attrs = attrsOf(node)

  if (attrs.dir !== undefined) style.direction = String(attrs.dir) === 'row' ? 'row' : 'column'
  if (attrs.wrap !== undefined) style.wrap = attrs.wrap === true || String(attrs.wrap) === 'true'
  if (attrs.justify !== undefined) style.justifyContent = String(attrs.justify) as Justify
  if (attrs.align !== undefined) style.alignItems = String(attrs.align) as Align
  if (attrs['align-self'] !== undefined) style.alignSelf = String(attrs['align-self']) as Align
  style.gap = resolveLen(attrs.gap, theme, style.gap)

  style.padding = sideInset(attrs, theme, style.padding, attrs.p)
  style.margin = sideMargin(attrs, theme, style.margin, attrs.m)
  style.widthDim = resolveDim(attrs.w, kind === 'page' ? 'full' : 'auto')
  style.heightDim = resolveDim(attrs.h, 'auto')
  style.flexGrow = maybeNum(attrs.flex) ?? 0
  if (attrs.order !== undefined) style.order = maybeNum(attrs.order)
  if (attrs['min-w'] !== undefined) style.minWidth = resolveLen(attrs['min-w'], theme, 0)
  if (attrs['max-w'] !== undefined) style.maxWidth = resolveLen(attrs['max-w'], theme, Number.MAX_SAFE_INTEGER)
  if (attrs['min-h'] !== undefined) style.minHeight = resolveLen(attrs['min-h'], theme, 0)
  if (attrs['max-h'] !== undefined) style.maxHeight = resolveLen(attrs['max-h'], theme, Number.MAX_SAFE_INTEGER)

  style.bg = resolveColor(attrs.bg, theme, style.bg)
  if (attrs.rounded !== undefined) {
    const key = RADIUS_SCALE[String(attrs.rounded)]
    style.radius = key === undefined ? resolveLen(attrs.rounded, theme, 0) : (maybeNum(lookupToken(theme, key)) ?? 0)
  }
  style.borderWidth = resolveLen(attrs.bw, theme, 0)
  style.borderColor = resolveColor(attrs.border, theme, style.borderColor)
  // A resolved `borderColor` cannot tell "the author wanted no border" from "the author said
  // nothing", because `border=none` also resolves to undefined. Components with a built-in
  // stroke (button's ghost variant) need the difference to know whether to keep their own.
  style.borderColorSet = attrs.border !== undefined
  style.borderWidthSet = attrs.bw !== undefined
  if (attrs.shadow !== undefined) {
    const key = SHADOW_SCALE[String(attrs.shadow)]
    style.shadow = key === undefined || key === 'none' ? undefined : lookupToken(theme, key)
  }
  style.opacity = maybeNum(attrs.op) ?? 1
  if (attrs.position !== undefined) style.position = String(attrs.position) === 'abs' ? 'abs' : 'static'
  if (attrs.x !== undefined) style.x = resolveLen(attrs.x, theme, 0)
  if (attrs.y !== undefined) style.y = resolveLen(attrs.y, theme, 0)
  if (attrs.z !== undefined) style.z = maybeNum(attrs.z)
  // pin implies absolute positioning: a pinned box leaves the flow, exactly like position=abs
  if (attrs.pin !== undefined) {
    const p = String(attrs.pin)
    if (!PIN_POSITIONS.includes(p as PinPosition)) {
      throw new DesignMockdownError(
        `invalid pin position "${p}"`,
        { line: 1, col: 1 },
        `expected one of: ${PIN_POSITIONS.join(', ')}`,
      )
    }
    style.pin = p as PinPosition
    style.position = 'abs'
  }
  if (attrs.offset !== undefined) style.pinOffset = resolveLen(attrs.offset, theme, 0)
  if (attrs.overflow !== undefined) style.overflow = String(attrs.overflow) === 'hidden' ? 'hidden' : 'visible'

  if (attrs.size !== undefined) {
    style.fontSize = FONT_SIZE_SCALE[String(attrs.size)] ?? resolveLen(attrs.size, theme, style.fontSize)
  }
  if (attrs.weight !== undefined) {
    style.fontWeight = FONT_WEIGHT_SCALE[String(attrs.weight)] ?? (maybeNum(attrs.weight) ?? style.fontWeight)
  }
  if (attrs.line !== undefined) style.lineHeight = resolveLen(attrs.line, theme, style.lineHeight)
  if (attrs.ls !== undefined) style.letterSpacing = resolveLen(attrs.ls, theme, 0)
  if (attrs['text-align'] !== undefined) style.textAlign = String(attrs['text-align']) as Style['textAlign']
  style.color = resolveColor(attrs.color, theme, style.color)

  for (const [k, v] of Object.entries(attrs)) {
    if (!STYLE_KEYS.has(k)) style.extra[k] = v
  }

  // The escape hatch runs last so it wins over every shorthand attribute above
  if (attrs.style !== undefined) applyStyleEscape(style, String(attrs.style), theme)

  return style
}

/* --------------------------------------------------------------- layout pipeline */

function makeBox(node: AnyNode, kind: string, style: Style): LayoutBox {
  // The source node is kept on the box so non-SVG backends (DOM, React) can read component attrs
  // such as `src` / `ph` / `rows` that only exist on the AST, not on the resolved Style
  return { id: node.id, kind, style, x: 0, y: 0, width: 0, height: 0, children: [], slots: {}, node }
}

function makeText(text: string, style: Style, id: string): LayoutBox {
  return { id, kind: 'text', style, x: 0, y: 0, width: 0, height: 0, children: [], slots: {}, text }
}

/**
 * Last line of defence against NaN reaching the renderer.
 *
 * Every layout number is arithmetic over a child's size, so one non-finite value is carried into
 * the parent's flow height and into every following sibling's y. Clamping at the layout boundary
 * keeps the damage local to the box that produced it.
 */
function sanitizeBox(box: LayoutBox): LayoutBox {
  box.x = finiteOr(box.x)
  box.y = finiteOr(box.y)
  box.width = Math.max(0, finiteOr(box.width))
  box.height = Math.max(0, finiteOr(box.height))
  return box
}

/**
 * Intrinsic size of a leaf node, or {} when the node has none.
 *
 * Values are filtered here on purpose: a plugin or a component that computes NaN (for example
 * `Number('auto')`) must lose its size, not hand NaN to the layout engine - a NaN height is
 * added into every following sibling's y and takes the whole page with it.
 */
function intrinsicLeaf(node: AnyNode, style: Style, theme: Theme): { width?: number; height?: number } {
  if (node.type === 'divider') return { height: 1 }
  if (node.type !== 'component') return {}
  const def = getComponent(node.name)
  if (!def?.intrinsic) return {}
  const leaf = def.intrinsic(attrsOf(node), style, theme, textOf(node))
  return {
    width: typeof leaf.width === 'number' && Number.isFinite(leaf.width) ? leaf.width : undefined,
    height: typeof leaf.height === 'number' && Number.isFinite(leaf.height) ? leaf.height : undefined,
  }
}

/**
 * Does this node paint its inline content as a text child?
 *
 * Only pure containers opt in (textAsChild). Everything else either draws box.text itself or ignores
 * it, and page/section titles are never drawn at all.
 */
function paintsInlineText(node: AnyNode): boolean {
  if (node.type !== 'component') return false
  return getComponent(node.name)?.textAsChild === true
}

/**
 * Build the measured text child for a container's inline content (`@card 标题`).
 *
 * Measuring here is what makes the title visible: drawLines emits nothing for a box without lines,
 * and an unmeasured box also contributes no height, so the title would be invisible AND free.
 */
function makeInlineText(content: string, style: Style, contentWidth: number, theme: Theme, id: string): LayoutBox {
  const textStyle: Style = {
    ...style,
    // Containers carry no text color of their own; fall back to the theme's body color so a
    // card title does not turn black on a dark canvas
    color: style.color ?? lookupToken(theme, 'text'),
    padding: ZERO_INSET,
    margin: ZERO_INSET,
    widthDim: { kind: 'auto' },
    heightDim: { kind: 'auto' },
  }
  const textBox = makeText(content, textStyle, id)
  textBox.width = contentWidth
  textBox.lines = wrapText(content, contentWidth, textStyle.fontSize)
  textBox.height = textBox.lines.length * textStyle.lineHeight
  return textBox
}

/**
 * A container's "max content width": the width needed when no child wraps.
 * Row direction sums the children's widths; column direction takes the widest one.
 *
 * Why this exists: measuring a row child's intrinsic width goes through inline measurement,
 * and containers such as @col/@box have no intrinsic and no inline text, so they measured 0 wide
 * and their text broke per character (that is how the "Edit profile" row in settings.dm broke).
 */
function maxContentWidth(item: Item, theme: Theme): number {
  // Already a laid-out box, read its width directly
  if (isBox(item)) return item.width + item.style.margin.left + item.style.margin.right
  const node: AnyNode = item
  const style = styleOf(node, theme)
  const pad = style.padding.left + style.padding.right

  if (style.widthDim.kind === 'px') return style.widthDim.value + pad
  // pct / full depend on the parent width, which is unknown here; leave it to flex or stretching
  if (style.widthDim.kind === 'pct' || style.widthDim.kind === 'full') return 0

  if (node.type === 'component') {
    const def = getComponent(node.name)
    if (def?.intrinsic) {
      const leaf = def.intrinsic(attrsOf(node), style, theme, textOf(node))
      if (leaf.width !== undefined) return leaf.width + pad
    }
  }

  const text = textOf(node)
  if (text !== '' && childrenOf(node).length === 0) {
    return measureText(text, style.fontSize, style.fontWeight) + pad
  }

  const kids = childrenOf(node)
  if (kids.length === 0) return pad

  const widths = kids.map((k) => {
    const ks = styleOf(k, theme)
    return maxContentWidth(k, theme) + ks.margin.left + ks.margin.right
  })
  const content =
    style.direction === 'row'
      ? widths.reduce((a, b) => a + b, 0) + style.gap * Math.max(0, kids.length - 1)
      : Math.max(...widths)
  return content + pad
}

/** `rounded=full` resolves to this sentinel (see tokens.ts) instead of a real length */
const FULL_RADIUS = 9999

/**
 * The height a box will end up with, before it is applied. Callers that position children on the
 * block axis (justify) need it early: explicit heights are stamped on after arranging, so measuring
 * against the parent's availHeight leaves `justify=center` with no free space to distribute.
 */
function resolvedHeight(s: Style, availHeight: number, flow: number): number {
  let h = flow
  if (s.heightDim.kind === 'px') h = s.heightDim.value
  else if (s.heightDim.kind === 'full' && Number.isFinite(availHeight)) h = availHeight
  else if (s.heightDim.kind === 'pct' && Number.isFinite(availHeight)) h = (availHeight * s.heightDim.value) / 100
  if (s.minHeight !== undefined) h = Math.max(h, s.minHeight)
  if (s.maxHeight !== undefined) h = Math.min(h, s.maxHeight)
  return h
}

function applyExplicitHeight(box: LayoutBox, availHeight: number): void {
  box.height = resolvedHeight(box.style, availHeight, box.height)
  // SVG clamps a rect's rx to half the width and ry to half the height independently, so the
  // sentinel renders a wide pill as an ellipse (pointed ends). Pin it to the short side here, and
  // every consumer - chrome, clip paths, CSS border-radius, inspector handles - sees one number.
  if (box.style.radius !== undefined && box.style.radius >= FULL_RADIUS) {
    box.style.radius = Math.min(box.width, box.height) / 2
  }
}

/**
 * Height to arrange children against, or undefined when the box is auto-sized. Only an explicitly
 * sized box knows its final block size this early; an auto-height box must keep using the parent's
 * availHeight, or justify/align would hand out space the box is never going to have.
 */
function explicitBlockHeight(s: Style, availHeight: number, flow: number): number | undefined {
  const sized = s.heightDim.kind !== 'auto' || s.minHeight !== undefined || s.maxHeight !== undefined
  return sized ? resolvedHeight(s, availHeight, flow) : undefined
}

function crossOffset(child: LayoutBox, contentSize: number, alignItems: Align, alignSelf?: Align): number {
  const a = alignSelf ?? alignItems
  if (a === 'center') return Math.max(0, (contentSize - child.height) / 2)
  if (a === 'end') return Math.max(0, contentSize - child.height)
  return 0
}

/** Column cross-axis (horizontal) offset: positions fixed-width children per alignItems */
function crossOffsetX(child: LayoutBox, contentSize: number, alignItems: Align, alignSelf?: Align): number {
  const a = alignSelf ?? alignItems
  const free = contentSize - child.width
  if (free <= 0) return 0
  if (a === 'center') return free / 2
  if (a === 'end') return free
  return 0
}

function outerHeight(b: LayoutBox): number {
  return b.height + b.style.margin.top + b.style.margin.bottom
}

function styleOf(item: Item, theme: Theme): Style {
  return isBox(item) ? item.style : resolveStyle(item, theme)
}

function toBox(item: Item, contentWidth: number, theme: Theme, inline: boolean, override?: number): LayoutBox {
  return isBox(item) ? item : layoutNode(item, 0, 0, contentWidth, Infinity, inline, theme, override)
}

/**
 * Stable sort by the `order` attribute. Items without `order` keep their source position,
 * so adding order= to one child never reorders the rest.
 */
function sortByOrder(items: Item[], theme: Theme): Item[] {
  const orders = items.map((it) => styleOf(it, theme).order)
  if (orders.every((o) => o === undefined)) return items
  return items
    .map((it, i) => ({ it, i, o: orders[i] ?? 0 }))
    .sort((a, b) => a.o - b.o || a.i - b.i)
    .map((x) => x.it)
}

/**
 * Intrinsic outer width (margins included) of an item.
 * Row layout and absolute positioning share it so both agree on "how wide is this naturally".
 */
function intrinsicOuterWidth(item: Item, contentWidth: number, theme: Theme): number {
  const cs = styleOf(item, theme)
  const m = cs.margin.left + cs.margin.right
  if (cs.widthDim.kind === 'full') return contentWidth
  if (cs.widthDim.kind === 'pct') return (contentWidth * cs.widthDim.value) / 100
  if (cs.widthDim.kind === 'px') return cs.widthDim.value
  // Already a laid-out box, read its width directly
  if (isBox(item)) return item.width + m
  // Components with an intrinsic size (button/input/icon...) use their own width
  const leaf = intrinsicLeaf(item, cs, theme)
  if (leaf.width !== undefined) return leaf.width + m
  // Containers have no intrinsic, so use max content width or they collapse to 0
  if (childrenOf(item).length > 0) return maxContentWidth(item, theme) + m
  return toBox(item, contentWidth, theme, true).width + m
}

/**
 * Intrinsic width of a row item, where `flex` wins over `w=full`.
 *
 * `w=full` means "the whole content box", so a full-width item plus any sibling cannot fit; with
 * `flex` set the intent is clearly "share the row", and keeping the full-width basis would push
 * every sibling past the canvas edge. The item therefore starts from zero and grows with the
 * others.
 */
function rowItemWidth(item: Item, cs: Style, contentWidth: number, theme: Theme): number {
  if (cs.flexGrow > 0 && cs.widthDim.kind === 'full') return 0
  return intrinsicOuterWidth(item, contentWidth, theme)
}

/**
 * The override handed to toBox for a row item.
 *
 * An override is a border-box width, while intrinsicOuterWidth adds margins on its intrinsic
 * branch only - so just that branch has to subtract them again. Passing the parent's content
 * width as availWidth also stops `w=50%` from being applied twice (once here, once in toBox).
 */
function rowOverride(cs: Style, outerWidth: number): number {
  const m = cs.widthDim.kind === 'auto' ? cs.margin.left + cs.margin.right : 0
  return Math.max(0, outerWidth - m)
}

/** Split items into the flow sequence and the absolutely positioned ones */
function splitAbs(items: Item[], theme: Theme): { flow: Item[]; abs: Item[] } {
  const flow: Item[] = []
  const abs: Item[] = []
  for (const it of items) {
    if (styleOf(it, theme).position === 'abs') abs.push(it)
    else flow.push(it)
  }
  return { flow, abs }
}

/**
 * Place absolutely positioned children.
 *
 * They leave the flow entirely (they contribute no height) and are painted last, ordered by z so a
 * higher z lands on top. They must stay inside box.children - the renderer only walks that array,
 * so removing them here would make them invisible.
 *
 * A `pin` child gets a provisional placement here; `repositionPinned` re-places it once the parent's
 * final height is known, because the arrange pass runs before the explicit height is applied.
 */
function placeAbs(items: Item[], contentWidth: number, theme: Theme, style: Style): LayoutBox[] {
  const boxes = items.map((it) => {
    const cs = styleOf(it, theme)
    const w = intrinsicOuterWidth(it, contentWidth, theme)
    const override = cs.widthDim.kind === 'auto' ? Math.max(0, w - cs.margin.left - cs.margin.right) : undefined
    const b = toBox(it, w, theme, false, override)
    b.x = style.padding.left + (cs.x ?? 0)
    b.y = style.padding.top + (cs.y ?? 0)
    return b
  })
  boxes.sort((a, b) => (a.style.z ?? 0) - (b.style.z ?? 0))
  return boxes
}

export function layoutNode(
  node: AnyNode,
  x: number,
  y: number,
  availWidth: number,
  availHeight: number,
  inline: boolean,
  theme: Theme,
  widthOverride?: number,
): LayoutBox {
  const kind = kindOf(node)
  const style = resolveStyle(node, theme)
  if (node.type === 'component' && node.name === 'table' && node.rows) {
    style.extra.rows = node.rows
  }
  const box = makeBox(node, kind, style)

  // --- width ---
  let width: number
  if (widthOverride !== undefined) width = widthOverride
  else if (style.widthDim.kind === 'full') width = availWidth
  else if (style.widthDim.kind === 'pct') width = (availWidth * style.widthDim.value) / 100
  else if (style.widthDim.kind === 'px') width = style.widthDim.value
  else if (inline) {
    const leaf = intrinsicLeaf(node, style, theme)
    width = leaf.width ?? measureText(textOf(node), style.fontSize, style.fontWeight)
  } else {
    width = availWidth
  }
  if (style.minWidth !== undefined) width = Math.max(width, style.minWidth)
  if (style.maxWidth !== undefined) width = Math.min(width, style.maxWidth)
  box.width = Math.max(0, width)
  box.x = x
  box.y = y

  const contentWidth = Math.max(0, box.width - style.padding.left - style.padding.right)
  const content = textOf(node)
  if (content !== '') {
    box.text = content
    box.lines = wrapText(content, contentWidth, style.fontSize)
  }

  const childNodes = childrenOf(node)

  // Slot children: measured only, excluded from flow height, placed by the component render function
  if (isContainer(node)) {
    for (const [slotName, list] of Object.entries(node.slots)) {
      // @sidebar places its own main slot (it needs a real width, not an inline measurement)
      if (kind === 'sidebar' && slotName === 'main') continue
      for (const slotNode of list) {
        // A hidden slot child (an icon in `slot=append`) must not be measured either: the component
        // render function places slots from these boxes, so a hidden one would still paint.
        if (isHidden(slotNode)) continue
        const slotBox = layoutNode(slotNode, 0, 0, contentWidth, Infinity, true, theme)
        ;(box.slots[slotName] ??= []).push(slotBox)
      }
    }
  }

  // A container's inline content becomes a real text child, but only for components that opt in
  // via textAsChild. page/section titles are grouping markers the renderer never draws, so they must
  // not take layout space either - otherwise an empty title earns a free gap.
  // The box has to be measured here: an unmeasured text box has no lines, and drawLines then emits
  // nothing, which is how `@card 标题` used to lose its title silently.
  const inlineText = content !== '' && paintsInlineText(node) ? makeInlineText(content, style, contentWidth, theme, `${node.id}-content`) : undefined

  // A container carrying only inline text must still take the container path: the leaf path below
  // would return before the text box is ever created, so `@card 标题` (no explicit children) vanished
  if (childNodes.length === 0 && inlineText === undefined) {
    const leaf = intrinsicLeaf(node, style, theme)
    // A component's intrinsic size is its border box: it already accounts for its own padding.
    // Adding the padding again here made `@alert 内容` 24px taller than `@alert 内容 {h=46}`,
    // and made `@stat` / `@modal` / `@sidebar` disagree with their own `h=` default.
    // Only text and plain nodes measure content, so only they need the padding added back.
    if (leaf.height !== undefined) {
      box.height = leaf.height
    } else if (box.lines) {
      box.height = box.lines.length * style.lineHeight + style.padding.top + style.padding.bottom
    } else {
      box.height = style.padding.top + style.padding.bottom
    }
    applyExplicitHeight(box, availHeight)
    return sanitizeBox(box)
  }

  // --- container ---
  const items: Item[] = []
  if (inlineText) items.push(inlineText)
  items.push(...childNodes)

  if (kind === 'stack') {
    const r = arrangeStack(items, contentWidth, theme, style)
    box.children = r.boxes
    box.height = r.height
  } else if (kind === 'form') {
    const r = arrangeForm(items, contentWidth, theme, style)
    box.children = r.boxes
    box.height = r.height
  } else if (kind === 'sidebar') {
    const main = isContainer(node) ? (node.slots.main ?? []).filter((c) => !isHidden(c)) : []
    const r = arrangeSidebar(items, main, contentWidth, theme, style)
    box.children = r.boxes
    box.height = r.height
  } else if (kind === 'grid') {
    const r = arrangeGrid(items, contentWidth, theme, style)
    box.children = r.boxes
    box.height = r.height
  } else if (style.direction === 'row') {
    const r = arrangeRow(items, contentWidth, theme, style, explicitBlockHeight(style, availHeight, box.height))
    box.children = r.boxes
    box.height = r.height
  } else {
    const columnHeight = explicitBlockHeight(style, availHeight, box.height) ?? availHeight
    const r = arrangeColumn(items, contentWidth, columnHeight, theme, style, kind === 'page')
    box.children = r.boxes
    box.height = r.height
  }

  // A component with a declared intrinsic height (scroll / stack / sidebar) keeps it when it has no
  // explicit children, so `@scroll 标题` does not collapse to a single line of text
  if (childNodes.length === 0) {
    box.height = Math.max(box.height, intrinsicLeaf(node, style, theme).height ?? 0)
  }

  applyExplicitHeight(box, availHeight)
  // Pinned children are placed against the parent's final box, which is only known after the
  // explicit height has been applied - arranging them earlier would use the flow height and put a
  // bottom-pinned child above the bottom edge
  repositionPinned(box)
  return sanitizeBox(box)
}

/**
 * Re-place `pin` children against the parent's final content box.
 *
 * The arrange pass runs before the parent's explicit height is known, so a bottom-pinned child
 * would be measured against the flow height. This second pass runs once box.height is final.
 */
function repositionPinned(box: LayoutBox): void {
  const style = box.style
  const innerW = Math.max(0, box.width - style.padding.left - style.padding.right)
  const innerH = Math.max(0, box.height - style.padding.top - style.padding.bottom)
  for (const child of box.children) {
    const cs = child.style
    if (!cs.pin) continue
    const off = cs.pinOffset ?? 0
    // A bare "top"/"bottom"/"left"/"right" pins one axis and centres the other, which is what a
    // badge or a FAB wants. "center" centres both.
    const parts = cs.pin.split('-')
    const v = parts.length === 2 ? parts[0] : cs.pin === 'left' || cs.pin === 'right' ? 'center' : cs.pin
    const h = parts.length === 2 ? parts[1] : cs.pin === 'top' || cs.pin === 'bottom' ? 'center' : cs.pin
    if (v === 'top') child.y = off
    else if (v === 'bottom') child.y = innerH - child.height - off
    else child.y = (innerH - child.height) / 2
    if (h === 'left') child.x = off
    else if (h === 'right') child.x = innerW - child.width - off
    else child.x = (innerW - child.width) / 2
  }
}

function arrangeColumn(items: Item[], contentWidth: number, availHeight: number, theme: Theme, style: Style, isPageRoot = false) {
  const gap = style.gap
  const { flow, abs } = splitAbs(items, theme)
  const boxes = sortByOrder(flow, theme).map((it, i) => {
    const b = toBox(it, contentWidth, theme, false)
    // The first section on the page keeps no margin, or the canvas top gains a blank strip
    if (isPageRoot && i === 0) b.style.margin = { ...b.style.margin, top: 0 }
    return b
  })
  const total = boxes.reduce((a, b) => a + outerHeight(b), 0) + gap * Math.max(0, boxes.length - 1)

  let startY = style.padding.top
  let step = gap
  if (Number.isFinite(availHeight)) {
    const free = availHeight - style.padding.top - style.padding.bottom - total
    if (free > 0 && boxes.length > 0) {
      if (style.justifyContent === 'center') startY = style.padding.top + free / 2
      else if (style.justifyContent === 'end') startY = style.padding.top + free
      else if (style.justifyContent === 'between' && boxes.length > 1) step = gap + free / (boxes.length - 1)
      else if (style.justifyContent === 'around') step = gap + free / boxes.length
    }
  }

  let y = startY
  for (const b of boxes) {
    const cs = b.style
    // When the parent asks for center/end, text inherits textAlign (the render layer supports it),
    // while fixed-width children (avatars, icons) get their x from crossOffsetX
    if (cs.textAlign === 'left') {
      if (style.alignItems === 'center') cs.textAlign = 'center'
      else if (style.alignItems === 'end') cs.textAlign = 'right'
    }
    b.x = style.padding.left + cs.margin.left + crossOffsetX(b, contentWidth - cs.margin.left - cs.margin.right, style.alignItems, cs.alignSelf)
    b.y = y + cs.margin.top
    y += outerHeight(b) + step
  }
  // Absolutely positioned children are appended last so they paint above the flow
  boxes.push(...placeAbs(abs, contentWidth, theme, style))
  return { boxes, height: total + style.padding.top + style.padding.bottom }
}

function arrangeRow(items: Item[], contentWidth: number, theme: Theme, style: Style, blockH?: number) {
  const { flow, abs } = splitAbs(sortByOrder(items, theme), theme)
  const r = style.wrap
    ? arrangeRowWrapped(flow, contentWidth, theme, style)
    : arrangeRowSingle(flow, contentWidth, theme, style, blockH)
  return { boxes: [...r.boxes, ...placeAbs(abs, contentWidth, theme, style)], height: r.height }
}

function arrangeRowSingle(items: Item[], contentWidth: number, theme: Theme, style: Style, blockH?: number) {
  const gap = style.gap
  const childStyles = items.map((it) => styleOf(it, theme))
  const intrinsic = items.map((it, i) => rowItemWidth(it, childStyles[i], contentWidth, theme))

  const growTotal = childStyles.reduce((a, cs) => a + cs.flexGrow, 0)
  const gaps = gap * Math.max(0, items.length - 1)
  const total = intrinsic.reduce((a, b) => a + b, 0) + gaps
  const free = contentWidth - total
  const widths = intrinsic.slice()
  if (free > 0 && growTotal > 0) {
    for (let i = 0; i < widths.length; i++) {
      const g = childStyles[i].flexGrow
      if (g > 0) widths[i] += (free * g) / growTotal
    }
  } else if (free < 0) {
    // Nothing fits: shrink proportionally instead of letting the row spill past the canvas edge.
    // Two `w=full` siblings are both a whole row wide, and CSS flex would shrink them too.
    const available = Math.max(0, contentWidth - gaps)
    const sum = intrinsic.reduce((a, b) => a + b, 0)
    if (sum > 0) for (let i = 0; i < widths.length; i++) widths[i] = (intrinsic[i] * available) / sum
  }

  const boxes = items.map((it, i) => toBox(it, contentWidth, theme, false, rowOverride(childStyles[i], widths[i])))

  const flowHeight = Math.max(0, ...boxes.map((b) => outerHeight(b)))
  // A row inside a box with an explicit height has more cross-axis room than its tallest child, so
  // align=center/end measure against the box instead of the flow. The returned height stays the
  // flow height: the box's own height is stamped on afterwards by applyExplicitHeight.
  const innerH =
    blockH === undefined ? flowHeight : Math.max(flowHeight, blockH - style.padding.top - style.padding.bottom)
  // Main axis (horizontal) distribution: justifyContent decides how the leftover space is used
  const usedWidth =
    boxes.reduce((a, b) => a + b.width + b.style.margin.left + b.style.margin.right, 0) +
    gap * Math.max(0, boxes.length - 1)
  const freeW = Math.max(0, contentWidth - usedWidth)
  let startX = style.padding.left
  let step = gap
  if (style.justifyContent === 'center') startX = style.padding.left + freeW / 2
  else if (style.justifyContent === 'end') startX = style.padding.left + freeW
  else if (style.justifyContent === 'between' && boxes.length > 1) step = gap + freeW / (boxes.length - 1)
  else if (style.justifyContent === 'around' && boxes.length > 0) {
    startX = style.padding.left + freeW / boxes.length / 2
    step = gap + freeW / boxes.length
  }

  let x = startX
  for (const b of boxes) {
    b.x = x + b.style.margin.left
    b.y = style.padding.top + b.style.margin.top + crossOffset(b, innerH - b.style.margin.top - b.style.margin.bottom, style.alignItems, style.alignSelf)
    x += b.width + b.style.margin.left + b.style.margin.right + step
  }
  return { boxes, height: flowHeight + style.padding.top + style.padding.bottom }
}

/**
 * wrap=true: break the row into lines. Each line is laid out and justified on its own,
 * and the container height is the sum of the line heights - not the height of the tallest child.
 */
function arrangeRowWrapped(items: Item[], contentWidth: number, theme: Theme, style: Style) {
  const gap = style.gap
  const childStyles = items.map((it) => styleOf(it, theme))
  const widths = items.map((it, i) => rowItemWidth(it, childStyles[i], contentWidth, theme))

  // Greedy line breaking: an item that does not fit in what is left starts a new line
  const lines: number[][] = []
  let cur: number[] = []
  let curW = 0
  for (let i = 0; i < items.length; i++) {
    if (cur.length > 0 && curW + gap + widths[i] > contentWidth) {
      lines.push(cur)
      cur = []
      curW = 0
    }
    cur.push(i)
    curW += (cur.length > 1 ? gap : 0) + widths[i]
  }
  if (cur.length > 0) lines.push(cur)

  const boxes: LayoutBox[] = []
  let y = style.padding.top
  for (const line of lines) {
    // flex growers share the leftover space of their own line, not of the whole container
    const lineWidths = line.map((i) => widths[i])
    const used = lineWidths.reduce((a, b) => a + b, 0) + gap * Math.max(0, line.length - 1)
    const free = contentWidth - used
    const growTotal = line.reduce((a, i) => a + childStyles[i].flexGrow, 0)
    if (free > 0 && growTotal > 0) {
      for (let k = 0; k < line.length; k++) {
        const g = childStyles[line[k]].flexGrow
        if (g > 0) lineWidths[k] += (free * g) / growTotal
      }
    }
    const lineBoxes = line.map((i, k) =>
      toBox(items[i], contentWidth, theme, false, rowOverride(childStyles[i], lineWidths[k])),
    )

    const rowHeight = Math.max(0, ...lineBoxes.map((b) => outerHeight(b)))
    const usedW =
      lineBoxes.reduce((a, b) => a + b.width + b.style.margin.left + b.style.margin.right, 0) +
      gap * Math.max(0, lineBoxes.length - 1)
    const freeW = Math.max(0, contentWidth - usedW)
    let startX = style.padding.left
    let step = gap
    if (style.justifyContent === 'center') startX = style.padding.left + freeW / 2
    else if (style.justifyContent === 'end') startX = style.padding.left + freeW
    else if (style.justifyContent === 'between' && lineBoxes.length > 1) step = gap + freeW / (lineBoxes.length - 1)
    else if (style.justifyContent === 'around' && lineBoxes.length > 0) {
      startX = style.padding.left + freeW / lineBoxes.length / 2
      step = gap + freeW / lineBoxes.length
    }

    let x = startX
    for (const b of lineBoxes) {
      b.x = x + b.style.margin.left
      b.y = y + b.style.margin.top + crossOffset(b, rowHeight - b.style.margin.top - b.style.margin.bottom, style.alignItems, style.alignSelf)
      x += b.width + b.style.margin.left + b.style.margin.right + step
      boxes.push(b)
    }
    y += rowHeight + gap
  }
  return { boxes, height: Math.max(0, y - gap) + style.padding.bottom }
}

function arrangeGrid(items: Item[], contentWidth: number, theme: Theme, style: Style) {
  const cols = Math.max(1, maybeNum(style.extra.cols as AttrValue) ?? 2)
  const gap = style.gap
  const cellWidth = (contentWidth - gap * (cols - 1)) / cols
  const { flow, abs } = splitAbs(sortByOrder(items, theme), theme)

  // col=span N lets a child occupy N consecutive cells
  const cells = flow.map((it) => {
    const cs = styleOf(it, theme)
    const span = Math.max(1, Math.min(cols, Math.floor(maybeNum(cs.extra.span as AttrValue) ?? 1)))
    const w = cellWidth * span + gap * (span - 1)
    return { box: toBox(it, w, theme, false), span }
  })

  // Cursor placement: a span that does not fit in the remaining cells wraps to the next row
  const rows: { box: LayoutBox; span: number }[][] = [[]]
  let col = 0
  for (const cell of cells) {
    if (col + cell.span > cols) {
      rows.push([])
      col = 0
    }
    rows[rows.length - 1].push(cell)
    col += cell.span
    if (col >= cols) {
      rows.push([])
      col = 0
    }
  }
  if (rows.length > 1 && rows[rows.length - 1].length === 0) rows.pop()

  let rowY = style.padding.top
  for (const row of rows) {
    const rowHeight = Math.max(0, ...row.map((c) => outerHeight(c.box)))
    let c2 = 0
    for (const cell of row) {
      cell.box.x = style.padding.left + c2 * (cellWidth + gap) + cell.box.style.margin.left
      cell.box.y = rowY + cell.box.style.margin.top
      c2 += cell.span
    }
    rowY += rowHeight + gap
  }
  const height = Math.max(0, rowY - gap) + style.padding.bottom
  return { boxes: [...cells.map((c) => c.box), ...placeAbs(abs, contentWidth, theme, style)], height }
}

/** @stack: every child covers the same content area; later children paint on top */
function arrangeStack(items: Item[], contentWidth: number, theme: Theme, style: Style) {
  const boxes = sortByOrder(items, theme).map((it) => toBox(it, contentWidth, theme, false))
  for (const b of boxes) {
    // A child that set its own x/y keeps it: stacking everything at the origin is the default, but
    // an offset child is how a stack shows its layers instead of hiding all but the top one
    b.x = b.style.x ?? style.padding.left + b.style.margin.left
    b.y = b.style.y ?? style.padding.top + b.style.margin.top
  }
  const inner = Math.max(0, ...boxes.map((b) => b.height + b.style.margin.top + b.style.margin.bottom))
  return { boxes, height: inner + style.padding.top + style.padding.bottom }
}

/** Height reserved above a labelled @form field for its caption */
const FORM_LABEL_H = 19

/** @form: a column of fields; a child carrying label= gets a caption line above it */
function arrangeForm(items: Item[], contentWidth: number, theme: Theme, style: Style) {
  const gap = style.gap
  const boxes: LayoutBox[] = []
  let y = style.padding.top
  for (const it of sortByOrder(items, theme)) {
    const cs = styleOf(it, theme)
    const labelH = cs.extra.label !== undefined ? FORM_LABEL_H : 0
    const b = toBox(it, contentWidth, theme, false)
    if (labelH > 0) b.style.extra.labelH = labelH
    b.x = style.padding.left + b.style.margin.left
    b.y = y + b.style.margin.top + labelH
    y += labelH + outerHeight(b) + gap
    boxes.push(b)
  }
  return { boxes, height: Math.max(0, y - gap) + style.padding.bottom }
}

/**
 * @sidebar: a fixed-width panel on the left plus a main area.
 * Children flow inside the panel; children sent with slot=main fill the rest of the width.
 */
function arrangeSidebar(items: Item[], mainNodes: DocNode[], contentWidth: number, theme: Theme, style: Style) {
  // panel= is the side panel's width; w stays the box's own width like everywhere else
  const panel = Math.max(0, Math.min(contentWidth, maybeNum(style.extra.panel as AttrValue) ?? 240))
  const sideContentW = Math.max(0, panel - style.padding.left - style.padding.right)
  const mainContentW = Math.max(0, contentWidth - panel - style.padding.right)

  const r1 = arrangeColumn(items, sideContentW, Infinity, theme, style)
  // The main area starts at the panel's right edge, so its left padding must not be counted twice
  const mainStyle: Style = { ...style, padding: { ...style.padding, left: 0 } }
  const r2 = arrangeColumn(mainNodes, mainContentW, Infinity, theme, mainStyle)
  for (const b of r2.boxes) b.x += panel

  return { boxes: [...r1.boxes, ...r2.boxes], height: Math.max(r1.height, r2.height) }
}

/** Page entry point */
export function layoutPage(page: AnyNode, theme: Theme, canvas: { width: number; height: number }): LayoutBox {
  const root = layoutNode(page, 0, 0, canvas.width, canvas.height, false, theme)
  root.x = 0
  root.y = 0
  root.width = canvas.width
  root.height = canvas.height
  return root
}
