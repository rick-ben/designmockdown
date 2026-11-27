/**
 * IR export: the layout tree as plain JSON.
 *
 * `irVersion` has been part of ResolveResult since the beginning, but nothing could consume it -
 * the tree only existed in memory, and every backend is compiled into this package. Serialising it
 * turns the claim "the IR is the source of truth" into something an external tool (a Figma plugin,
 * a Flutter emitter, a test that diffs two revisions) can actually read.
 *
 * `node` is deliberately dropped: it holds the AST, whose attributes and children would duplicate
 * every number below, and whose ids are only meaningful to the workbench's editor.
 */

import type { ComponentNode, PageNode } from '../core/ast.ts'
import type { Dim, EdgeInsets, LayoutBox, Style } from '../layout/types.ts'
import { layoutPage } from '../layout/engine.ts'
import type { Theme } from '../core/tokens.ts'
import { IR_VERSION } from '../core/resolver.ts'
import type { ChartData } from '../core/chart-source.ts'
import type { AttrValue } from '../core/ast.ts'

export interface IrStyle {
  direction: 'row' | 'column'
  wrap: boolean
  justifyContent: string
  alignItems: string
  alignSelf?: string
  gap: number
  padding: EdgeInsets
  margin: EdgeInsets
  width: Dim
  height: Dim
  flexGrow: number
  flexShrink: number
  order?: number
  bg?: string
  radius?: number
  borderWidth: number
  borderColor?: string
  color?: string
  fontSize: number
  fontWeight: number
  lineHeight: number
  textAlign: 'left' | 'center' | 'right'
  letterSpacing: number
  opacity: number
  position: 'static' | 'abs'
  x?: number
  y?: number
  z?: number
  pin?: string
  pinOffset?: number
  shadow?: string
  overflow: 'visible' | 'hidden'
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
}

export interface IrBox {
  id: string
  /** page / section / text / divider / annotation / component name */
  kind: string
  /** The component this box came from, when it is a component box */
  tag?: string
  /** Position relative to the parent's content origin, same convention as LayoutBox */
  rect: { x: number; y: number; w: number; h: number }
  style: IrStyle
  text?: string
  /** Wrapped line count; the tokens themselves are a rendering detail */
  lineCount?: number
  attrs?: Record<string, AttrValue>
  /** Table rows, which live on style.extra rather than on the node */
  rows?: string[][]
  /** Chart data derived from a referenced table */
  chart?: ChartData
  children: IrBox[]
  slots?: Record<string, IrBox[]>
}

export interface IrPage {
  key: string
  title: string
  canvas: { width: number; height: number }
  theme: { name: string; tokens: Record<string, string> }
  box: IrBox
}

export interface IrDocument {
  irVersion: number
  file: string
  pages: IrPage[]
}

function styleToIr(s: Style): IrStyle {
  return {
    direction: s.direction,
    wrap: s.wrap,
    justifyContent: s.justifyContent,
    alignItems: s.alignItems,
    alignSelf: s.alignSelf,
    gap: s.gap,
    padding: s.padding,
    margin: s.margin,
    width: s.widthDim,
    height: s.heightDim,
    flexGrow: s.flexGrow,
    flexShrink: s.flexShrink,
    order: s.order,
    bg: s.bg,
    radius: s.radius,
    borderWidth: s.borderWidth,
    borderColor: s.borderColor,
    color: s.color,
    fontSize: s.fontSize,
    fontWeight: s.fontWeight,
    lineHeight: s.lineHeight,
    textAlign: s.textAlign,
    letterSpacing: s.letterSpacing,
    opacity: s.opacity,
    position: s.position,
    x: s.x,
    y: s.y,
    z: s.z,
    pin: s.pin,
    pinOffset: s.pinOffset,
    shadow: s.shadow,
    overflow: s.overflow,
    minWidth: s.minWidth,
    maxWidth: s.maxWidth,
    minHeight: s.minHeight,
    maxHeight: s.maxHeight,
  }
}

export function boxToIr(box: LayoutBox): IrBox {
  const node = box.node as ComponentNode | undefined
  const rows = Array.isArray(box.style.extra?.rows) ? (box.style.extra.rows as string[][]) : undefined
  const out: IrBox = {
    id: box.id,
    kind: box.kind,
    tag: node?.type === 'component' ? node.name : undefined,
    rect: { x: box.x, y: box.y, w: box.width, h: box.height },
    style: styleToIr(box.style),
    text: box.text,
    lineCount: box.lines ? box.lines.length : undefined,
    attrs: node?.type === 'component' ? { ...node.attrs } : undefined,
    rows,
    chart: node?.type === 'component' ? node.chart : undefined,
    children: box.children.map(boxToIr),
  }
  const slots = Object.entries(box.slots ?? {})
  if (slots.length > 0) out.slots = Object.fromEntries(slots.map(([k, list]) => [k, list.map(boxToIr)]))
  return out
}

/** Lay out one resolved page and return its serialisable form */
export function pageToIr(page: PageNode, theme: Theme, canvas: { width: number; height: number }, key?: string): IrPage {
  const root = layoutPage(page, theme, canvas)
  return {
    key: key ?? page.key ?? page.title,
    title: page.title,
    canvas: { width: canvas.width, height: canvas.height },
    theme: { name: theme.name, tokens: { ...theme.tokens } },
    box: boxToIr(root),
  }
}

export function documentToIr(file: string, pages: IrPage[]): IrDocument {
  return { irVersion: IR_VERSION, file, pages }
}
