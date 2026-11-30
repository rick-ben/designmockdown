/**
 * Layout layer shared types.
 * Kept in its own file to avoid a circular dependency between the engine and the component registry.
 */

import type { Token } from './measure.ts'

export interface EdgeInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export type Justify = 'start' | 'center' | 'end' | 'between' | 'around' | 'evenly'
export type Align = 'start' | 'center' | 'end' | 'stretch'

export type Dim =
  | { kind: 'auto' }
  | { kind: 'full' }
  | { kind: 'px'; value: number }
  | { kind: 'pct'; value: number }

/** The nine anchor points a pinned box can attach to */
export type PinPosition =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'center'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right'

export const PIN_POSITIONS: PinPosition[] = [
  'top-left',
  'top',
  'top-right',
  'left',
  'center',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
]

export interface Style {
  direction: 'row' | 'column'
  wrap: boolean
  justifyContent: Justify
  alignItems: Align
  alignSelf?: Align
  gap: number
  padding: EdgeInsets
  margin: EdgeInsets
  widthDim: Dim
  heightDim: Dim
  flexGrow: number
  flexShrink: number
  /** Visual order inside the flow; undefined keeps source order */
  order?: number
  bg?: string
  radius?: number
  borderWidth: number
  borderColor?: string
  /**
   * The source actually wrote `border` / `bw`.
   *
   * A resolved `borderColor` is undefined both when the author wrote `border=none` and when they
   * wrote nothing, so components that paint their own stroke (button's ghost variant) cannot tell
   * "cancel it" from "leave it alone" without these flags.
   */
  borderColorSet?: boolean
  borderWidthSet?: boolean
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
  /**
   * Relative anchor: the box is taken out of the flow and pinned to one of the parent's nine
   * anchor points. Unlike `x`/`y` this survives the parent being resized, which is what makes it
   * usable for badges, FABs and close buttons.
   */
  pin?: PinPosition
  /** Inset from the pinned edge(s), in px */
  pinOffset?: number
  shadow?: string
  overflow: 'visible' | 'hidden'
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
  /** Component-private style (interpreted by the component itself) */
  extra: Record<string, unknown>
}

export interface LayoutBox {
  id: string
  /** page / section / text / divider / annotation / component name */
  kind: string
  style: Style
  x: number
  y: number
  width: number
  height: number
  children: LayoutBox[]
  /** Boxes for slot children (placed by the component render function) */
  slots: Record<string, LayoutBox[]>
  /** Text node: token lines after wrapping */
  lines?: Token[][]
  /** The raw content of a text node */
  text?: string
  /** The source AST node (undefined for synthesized nodes such as text/section) */
  node?: import('../core/ast.ts').AnyNode
}
