/**
 * Style -> CSS declarations.
 *
 * The single place where the layout layer's Style is translated to CSS. The DOM backend (M2) and
 * the React emitter (M3) both go through here, so the two outputs cannot drift apart.
 *
 * Two deliberate differences from the SVG backend:
 * - Layout is expressed with flexbox, not absolute coordinates. The DOM output is meant to be
 *   inspectable, responsive and copy-pasteable; pixel-exact reproduction is the SVG backend's job.
 * - Only declarations that carry meaning are emitted. A zero margin is omitted rather than written
 *   as `margin:0px`, so the output stays readable.
 */

import type { Dim, EdgeInsets, Style } from '../layout/types.ts'

/** A CSS declaration map, in the order it should be emitted */
export type Decls = Record<string, string>

const JUSTIFY: Record<Style['justifyContent'], string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly',
}

const ALIGN: Record<Style['alignItems'], string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
}

const TEXT_ALIGN: Record<Style['textAlign'], string> = {
  left: 'left',
  center: 'center',
  right: 'right',
}

/** Translate a Style into CSS declarations for a box */
export function styleToCss(style: Style): Decls {
  const d: Decls = {}

  // --- box model ---------------------------------------------------------
  d.display = 'flex'
  d['flex-direction'] = style.direction
  if (style.wrap) d['flex-wrap'] = 'wrap'
  d['justify-content'] = JUSTIFY[style.justifyContent]
  d['align-items'] = ALIGN[style.alignItems]
  if (style.gap > 0) d.gap = `${style.gap}px`

  const pad = inset(style.padding)
  if (pad) d.padding = pad
  const mar = inset(style.margin)
  if (mar) d.margin = mar

  applyDim(d, 'width', style.widthDim)
  applyDim(d, 'height', style.heightDim)
  if (style.flexGrow > 0) d['flex-grow'] = String(style.flexGrow)
  if (style.flexShrink > 0 && style.flexShrink !== 1) d['flex-shrink'] = String(style.flexShrink)
  if (style.order !== undefined) d.order = String(style.order)
  if (style.minWidth !== undefined) d['min-width'] = `${style.minWidth}px`
  if (style.maxWidth !== undefined) d['max-width'] = `${style.maxWidth}px`
  if (style.minHeight !== undefined) d['min-height'] = `${style.minHeight}px`
  if (style.maxHeight !== undefined) d['max-height'] = `${style.maxHeight}px`
  if (style.overflow === 'hidden') d.overflow = 'hidden'

  // --- appearance --------------------------------------------------------
  if (style.bg) d.background = style.bg
  if (style.radius !== undefined && style.radius > 0) d['border-radius'] = `${style.radius}px`
  if (style.borderWidth > 0) {
    d['border-width'] = `${style.borderWidth}px`
    d['border-style'] = 'solid'
    // A border with no color would fall back to currentColor and surprise in dark themes
    d['border-color'] = style.borderColor ?? 'currentColor'
  }
  if (style.opacity < 1) d.opacity = String(style.opacity)
  if (style.shadow) d['box-shadow'] = style.shadow

  // --- typography --------------------------------------------------------
  if (style.color) d.color = style.color
  d['font-size'] = `${style.fontSize}px`
  if (style.fontWeight !== 400) d['font-weight'] = String(style.fontWeight)
  // lineHeight is an absolute pixel value in Style; a unitless CSS line-height is a ratio, so
  // emitting it bare would multiply the font size by 22 instead of adding 22px
  d['line-height'] = `${style.lineHeight}px`
  if (style.textAlign !== 'left') d['text-align'] = TEXT_ALIGN[style.textAlign]
  if (style.letterSpacing !== 0) d['letter-spacing'] = `${style.letterSpacing}px`

  // --- positioning -------------------------------------------------------
  if (style.position === 'abs') {
    d.position = 'absolute'
    if (style.x !== undefined) d.left = `${style.x}px`
    if (style.y !== undefined) d.top = `${style.y}px`
    if (style.z !== undefined) d['z-index'] = String(style.z)
  }

  return d
}

/** Serialize declarations as `a:b;c:d` (no trailing semicolon, no spaces) */
export function cssText(decls: Decls): string {
  return Object.entries(decls)
    .map(([k, v]) => `${k}:${v}`)
    .join(';')
}

/** Serialize declarations as a CSS rule body, indented for readability */
export function cssBlock(decls: Decls, indent = '  '): string {
  return Object.entries(decls)
    .map(([k, v]) => `${indent}${k}: ${v};`)
    .join('\n')
}

function applyDim(d: Decls, prop: 'width' | 'height', dim: Dim): void {
  if (dim.kind === 'auto') return
  if (dim.kind === 'full') {
    d[prop] = '100%'
    return
  }
  if (dim.kind === 'pct') {
    d[prop] = `${dim.value}%`
    return
  }
  d[prop] = `${dim.value}px`
}

/** CSS 1-to-4 value shorthand; returns undefined when every side is zero */
function inset(e: EdgeInsets): string | undefined {
  const { top, right, bottom, left } = e
  if (top === 0 && right === 0 && bottom === 0 && left === 0) return undefined
  if (top === right && right === bottom && bottom === left) return `${top}px`
  if (top === bottom && left === right) return `${top}px ${left}px`
  if (left === right) return `${top}px ${left}px ${bottom}px`
  return `${top}px ${right}px ${bottom}px ${left}px`
}

/** The font stack shared by every backend, so SVG and DOM pick the same faces */
export const FONT_STACK_CSS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif"
