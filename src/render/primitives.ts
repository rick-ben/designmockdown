/**
 * SVG drawing primitives. The component library depends only on this layer, never on the registry,
 * which avoids a circular dependency.
 */

import type { LayoutBox, Style } from '../layout/types.ts'
import type { Token } from '../layout/measure.ts'

export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export interface PaintOpts {
  fill?: string
  stroke?: string
  sw?: number
  rx?: number
  opacity?: number
  dash?: string
  extra?: string
}

function paint(o: PaintOpts): string {
  const parts: string[] = []
  if (o.fill !== undefined) parts.push(`fill="${o.fill}"`)
  if (o.stroke !== undefined) parts.push(`stroke="${o.stroke}"`)
  if (o.sw !== undefined && o.sw > 0) parts.push(`stroke-width="${o.sw}"`)
  if (o.opacity !== undefined) parts.push(`opacity="${o.opacity}"`)
  if (o.dash !== undefined) parts.push(`stroke-dasharray="${o.dash}"`)
  if (o.extra) parts.push(o.extra)
  return parts.length > 0 ? ' ' + parts.join(' ') : ''
}

export function rect(x: number, y: number, w: number, h: number, o: PaintOpts = {}): string {
  const rx = o.rx !== undefined && o.rx > 0 ? ` rx="${o.rx}"` : ''
  return `<rect x="${r(x)}" y="${r(y)}" width="${r(Math.max(0, w))}" height="${r(Math.max(0, h))}"${rx}${paint(o)}/>`
}

export function circle(cx: number, cy: number, rad: number, o: PaintOpts = {}): string {
  return `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(rad)}"${paint(o)}/>`
}

export function ellipse(cx: number, cy: number, rx: number, ry: number, o: PaintOpts = {}): string {
  return `<ellipse cx="${r(cx)}" cy="${r(cy)}" rx="${r(rx)}" ry="${r(ry)}"${paint(o)}/>`
}

export function line(x1: number, y1: number, x2: number, y2: number, o: PaintOpts = {}): string {
  return `<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}"${paint(o)}/>`
}

export function path(d: string, o: PaintOpts = {}): string {
  return `<path d="${d}"${paint({ fill: 'none', ...o })}/>`
}

export function polyline(points: [number, number][], o: PaintOpts = {}): string {
  const pts = points.map(([x, y]) => `${r(x)},${r(y)}`).join(' ')
  return `<polyline points="${pts}"${paint({ fill: 'none', ...o })}/>`
}

export interface TextOpts {
  size?: number
  weight?: number
  color?: string
  anchor?: 'start' | 'middle' | 'end'
  ls?: number
  opacity?: number
  family?: string
  italic?: boolean
  decoration?: string
}

export function textEl(x: number, y: number, str: string, o: TextOpts = {}): string {
  const attrs = [
    `x="${r(x)}"`,
    `y="${r(y)}"`,
    `font-size="${o.size ?? 14}"`,
    `font-weight="${o.weight ?? 400}"`,
    `fill="${o.color ?? '#000'}"`,
    `text-anchor="${o.anchor ?? 'start'}"`,
  ]
  if (o.ls) attrs.push(`letter-spacing="${o.ls}"`)
  if (o.opacity !== undefined) attrs.push(`opacity="${o.opacity}"`)
  if (o.italic) attrs.push(`font-style="italic"`)
  if (o.decoration) attrs.push(`text-decoration="${o.decoration}"`)
  return `<text ${attrs.join(' ')}>${esc(str)}</text>`
}

/** Number formatting, to avoid noise like 1.0000000002 */
export function r(n: number): number {
  return Math.round(n * 100) / 100
}

/** Draw a box's text lines, supporting horizontal and vertical alignment */
export function drawLines(
  box: LayoutBox,
  o: {
    color?: string
    size?: number
    weight?: number
    align?: 'left' | 'center' | 'right'
    valign?: 'top' | 'middle'
    ls?: number
  } = {},
): string {
  if (!box.lines || box.lines.length === 0) return ''
  const s = box.style
  const size = o.size ?? s.fontSize
  const weight = o.weight ?? s.fontWeight
  const color = o.color ?? s.color ?? '#000'
  const align = o.align ?? s.textAlign
  const lh = s.lineHeight
  const totalH = box.lines.length * lh
  const startY = o.valign === 'middle' ? (box.height - totalH) / 2 : 0

  const out: string[] = []
  box.lines.forEach((tokens: Token[], i: number) => {
    const lineText = tokens.map((t) => t.text).join('')
    const lineWidth = tokens.reduce((a, t) => a + t.width, 0)
    let x: number
    if (align === 'center') x = (box.width - lineWidth) / 2
    else if (align === 'right') x = box.width - lineWidth
    else x = 0
    const y = startY + i * lh + lh * 0.76
    out.push(textEl(x, y, lineText, { size, weight, color, ls: o.ls ?? s.letterSpacing }))
  })
  return out.join('')
}

/** Single-line text (no wrapping), typically used for labels */
export function drawSingle(
  box: LayoutBox,
  o: { color?: string; size?: number; weight?: number; align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' } = {},
): string {
  const s = box.style
  const size = o.size ?? s.fontSize
  const weight = o.weight ?? s.fontWeight
  const color = o.color ?? s.color ?? '#000'
  const align = o.align ?? s.textAlign
  const str = box.text ?? ''
  const w = box.lines?.[0]?.reduce((a, t) => a + t.width, 0) ?? 0
  let x: number
  if (align === 'center') x = (box.width - w) / 2
  else if (align === 'right') x = box.width - w
  else x = 0
  const y = o.valign === 'middle' ? box.height / 2 + size * 0.36 : size * 0.9
  return textEl(x, y, str, { size, weight, color })
}

/** Draw a box's background, border and shadow; returns an SVG fragment */
export function drawChrome(box: LayoutBox, o: { bg?: string; radius?: number; stroke?: string; sw?: number; shadow?: string } = {}): string {
  const s: Style = box.style
  const out: string[] = []
  const bg = o.bg ?? s.bg
  const radius = o.radius ?? s.radius
  const stroke = o.stroke ?? s.borderColor
  const sw = o.sw ?? s.borderWidth
  const shadow = o.shadow ?? s.shadow

  if (shadow) {
    out.push(
      `<filter id="sh-${box.id}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#0F172A" flood-opacity="0.10"/></filter>`,
    )
    out.push(rect(box.x, box.y, box.width, box.height, { rx: radius, fill: bg ?? 'none', stroke, sw, extra: `filter="url(#sh-${box.id})"` }))
    return out.join('')
  }
  if (bg !== undefined || (stroke !== undefined && sw > 0)) {
    out.push(rect(box.x, box.y, box.width, box.height, { rx: radius, fill: bg ?? 'none', stroke: sw > 0 ? stroke : undefined, sw }))
  }
  return out.join('')
}

/** Draw an image into a box: cover-cropped plus rounded corners, in local coordinates */
export function drawImage(box: LayoutBox, href: string): string {
  const rx = box.style.radius ?? 0
  const clipId = `ic-${box.id}`
  const w = r(box.width)
  const h = r(box.height)
  return (
    `<defs><clipPath id="${clipId}"><rect x="0" y="0" width="${w}" height="${h}" rx="${r(rx)}"/></clipPath></defs>` +
    `<g clip-path="url(#${clipId})"><image href="${esc(href)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/></g>`
  )
}

/**
 * clip-path for overflow=hidden boxes.
 *
 * The clip has to live on the box's own <g transform> group, not inside drawChrome: children are
 * painted by the renderer after the component returns, so a clip inside the component output would
 * only clip the component's own chrome and never the overflowing content.
 */
export function overflowClip(box: LayoutBox): { def: string; attr: string } | undefined {
  if (box.style.overflow !== 'hidden') return undefined
  const id = `cl-${box.id}`
  return {
    def: `<clipPath id="${id}"><rect x="0" y="0" width="${r(box.width)}" height="${r(box.height)}" rx="${r(box.style.radius ?? 0)}"/></clipPath>`,
    attr: ` clip-path="url(#${id})"`
  }
}

/** The content origin (padding removed) */
export function contentOrigin(box: LayoutBox): { x: number; y: number; w: number; h: number } {
  const s = box.style
  return {
    x: box.x + s.padding.left,
    y: box.y + s.padding.top,
    w: Math.max(0, box.width - s.padding.left - s.padding.right),
    h: Math.max(0, box.height - s.padding.top - s.padding.bottom),
  }
}
