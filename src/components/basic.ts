/**
 * Basic components: containers, text, image, icon, code, quote.
 */

import type { ComponentDef } from './types.ts'
import { contentOrigin, drawChrome, drawImage, drawLines, esc, rect, textEl } from '../render/primitives.ts'
import { iconFallback, iconSvg } from './icons.ts'
import { loadAsset, parseSvg, viewBoxHeight, viewBoxWidth } from '../render/assets.ts'
import { r } from '../render/primitives.ts'
import { numAttr } from '../layout/units.ts'

const box: ComponentDef = {
  name: 'box',
  defaults: { p: 0 },
  textAsChild: true,
  render: (b) => drawChrome(b),
}

const text: ComponentDef = {
  name: 'text',
  render: (b) => drawLines(b),
}

const row: ComponentDef = {
  name: 'row',
  defaults: { dir: 'row', align: 'center', gap: 8 },
  textAsChild: true,
  render: (b) => drawChrome(b),
}

const col: ComponentDef = {
  name: 'col',
  defaults: { dir: 'column', gap: 8 },
  textAsChild: true,
  render: (b) => drawChrome(b),
}

const grid: ComponentDef = {
  name: 'grid',
  defaults: { cols: 2, gap: 12 },
  textAsChild: true,
  render: (b) => drawChrome(b),
}

/** Divider: `@divider label` draws a labelled divider, `---` is a plain one */
const divider: ComponentDef = {
  name: 'divider',
  defaults: { m: '16 0' },
  intrinsic: () => ({ height: 1 }),
  // Drawing is done by the built-in divider branch of render/svg.ts (it supports a centred label)
  render: () => '',
}

const spacer: ComponentDef = {
  name: 'spacer',
  defaults: { h: 16 },
  intrinsic: (attrs) => ({ height: numAttr(attrs.h, 16) }),
  render: () => '',
}

const image: ComponentDef = {
  name: 'image',
  defaults: { w: 120, h: 120, rounded: 'md', bg: 'surface-2' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 120), height: numAttr(attrs.h, 120) }),
  render: (b, ctx) => {
    const out: string[] = [drawChrome(b)]
    const src = b.style.extra.src
    if (src !== undefined) {
      const asset = loadAsset(String(src), ctx.baseDir)
      if (asset) {
        out.push(drawImage(b, asset.href))
        return out.join('')
      }
      // A missing file must be drawn explicitly, never silently turned into blank space
      out.push(
        textEl(b.width / 2, b.height / 2 + 4, 'image missing', {
          size: 11,
          color: ctx.theme.tokens.text3 ?? '#9CA3AF',
          anchor: 'middle',
        }),
      )
      return out.join('')
    }
    // No src: draw a placeholder icon plus a caption so structure can be built before the art arrives
    const iconSize = Math.max(16, Math.min(40, Math.min(b.width, b.height) * 0.3))
    out.push(
      `<g transform="translate(${b.width / 2 - iconSize / 2},${b.height / 2 - iconSize / 2})">` +
        (iconSvg('image', iconSize, ctx.theme.tokens.text3 ?? '#9CA3AF') ?? '') +
        '</g>',
    )
    const label = b.text ?? ''
    if (label && b.height > 48) {
      out.push(
        textEl(b.width / 2, b.height - 10, label, {
          size: 11,
          color: ctx.theme.tokens.text3 ?? '#9CA3AF',
          anchor: 'middle',
        }),
      )
    }
    return out.join('')
  },
}

const icon: ComponentDef = {
  name: 'icon',
  defaults: { size: 20, color: 'text' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.size, 20), height: numAttr(attrs.size, 20) }),
  render: (b, ctx) => {
    // size is the global font-size attribute, already folded into fontSize by resolveStyle, so read it directly
    const size = b.style.fontSize
    const color = b.style.color ?? ctx.theme.tokens.text ?? '#000'
    // A column stretches its children to the content width, so an icon often lives in a box wider (or
    // taller) than itself. Draw from the box origin and the glyph hugs the left edge: centre it in the
    // box it was given instead, which is also what align=center promises.
    const dx = (b.width - size) / 2
    const dy = (b.height - size) / 2
    const art = ((): string => {
      const src = b.style.extra.src
      if (src !== undefined) {
        const asset = loadAsset(String(src), ctx.baseDir)
        if (asset?.kind === 'svg' && asset.body) {
          // Inline the SVG so it can follow color
          const scale = size / viewBoxWidth(asset.viewBox ?? '0 0 16 16')
          return `<g transform="scale(${scale})" fill="${color}">${asset.body.replaceAll('currentColor', color)}</g>`
        }
        if (asset) return drawImage({ ...b, x: b.x + dx, y: b.y + dy, width: size, height: size }, asset.href)
        return iconFallback(size, color)
      }
      const name = String(b.style.extra.name ?? b.text ?? '')
      return iconSvg(name, size, color) ?? iconFallback(size, color)
    })()
    if (dx === 0 && dy === 0) return art
    return `<g transform="translate(${r(dx)},${r(dy)})">${art}</g>`
  },
}

/**
 * @svg: the ultimate escape hatch - raw vector markup inlined into the output.
 *
 * The content is either a full `<svg>...</svg>` (its viewBox drives the natural size) or a bare
 * fragment such as `<path d="..."/>` (assumed to live in a 16x16 box). w/h override the natural size;
 * the artwork is then scaled uniformly and centred so it never distorts.
 */
const svg: ComponentDef = {
  name: 'svg',
  intrinsic: (_attrs, _style, _theme, content) => {
    const parsed = parseSvg(content)
    return {
      width: parsed ? viewBoxWidth(parsed.viewBox) : 16,
      height: parsed ? viewBoxHeight(parsed.viewBox) : 16,
    }
  },
  render: (b, ctx) => {
    const raw = (b.text ?? '').trim()
    if (raw === '') return ''
    const color = b.style.color ?? ctx.theme.tokens.text ?? '#000'
    const parsed = parseSvg(raw)
    const body = parsed?.body ?? raw
    const viewBox = parsed?.viewBox ?? '0 0 16 16'
    const vbW = viewBoxWidth(viewBox)
    const vbH = viewBoxHeight(viewBox)
    const s = Math.min(b.width / vbW, b.height / vbH)
    const ox = (b.width - vbW * s) / 2
    const oy = (b.height - vbH * s) / 2
    return `<g transform="translate(${r(ox)},${r(oy)}) scale(${r(s)})" fill="${color}">${body.replaceAll('currentColor', color)}</g>`
  },
}

const code: ComponentDef = {
  name: 'code',
  defaults: { bg: 'surface-2', p: 12, rounded: 'sm', size: 'sm', color: 'text' },
  render: (b, ctx) => {
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const lines = (b.text ?? '').split('\n')
    const lh = b.style.lineHeight
    lines.forEach((ln, i) => {
      out.push(textEl(c.x, c.y + i * lh + lh * 0.76, ln, { size: b.style.fontSize, color: b.style.color, family: 'monospace' }))
    })
    void ctx
    return out.join('')
  },
}

const quote: ComponentDef = {
  name: 'quote',
  defaults: { p: 16, bg: 'surface', rounded: 'md', color: 'text2' },
  render: (b, ctx) => {
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    out.push(rect(c.x, c.y, 3, c.h, { fill: ctx.theme.tokens.brand }))
    out.push(drawLines({ ...b, x: c.x + 12, width: c.w - 12 }, { color: b.style.color }))
    return out.join('')
  },
}

export const BASIC_COMPONENTS: ComponentDef[] = [box, text, row, col, grid, divider, spacer, image, icon, svg, code, quote]

export { esc }
