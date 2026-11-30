/**
 * Container components: tabs, accordion.
 *
 * Both are "items= driven": the item list is a single `|`-separated attribute so a whole
 * tab bar fits on one line, which is the point of a line-oriented language.
 */

import type { ComponentDef } from './types.ts'
import { contentOrigin, drawChrome, line, rect, textEl } from '../render/primitives.ts'
import { measureText } from '../layout/measure.ts'
import { numAttr } from '../layout/units.ts'
import { iconSvg } from './icons.ts'

function splitList(v: unknown, fallback: string[]): string[] {
  if (v === undefined || v === true) return fallback
  return String(v).split('|').map((s) => s.trim()).filter(Boolean)
}

const TAB_GAP = 24

/**
 * @tabs: a tab bar with an underline on the active item.
 * Labels keep their natural width and the leftover space is folded into the gaps, so the
 * intrinsic width and the rendered width always agree.
 */
const tabs: ComponentDef = {
  name: 'tabs',
  defaults: { h: 40, items: 'Tab one|Tab two|Tab three', active: 0 },
  intrinsic: (attrs, style) => {
    const items = splitList(attrs.items, ['Tab'])
    const w = items.reduce((a, s) => a + measureText(s, style.fontSize), 0) + TAB_GAP * Math.max(0, items.length - 1)
    return { width: w, height: numAttr(attrs.h, 40) }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const items = splitList(b.style.extra.items, ['Tab'])
    const active = Number(b.style.extra.active ?? 0)
    const out: string[] = []
    const textWs = items.map((s, i) => measureText(s, b.style.fontSize, i === active ? 600 : 400))
    const contentW = textWs.reduce((a, x) => a + x, 0)
    const free = Math.max(0, b.width - contentW)
    const gap = items.length > 1 ? TAB_GAP + free / (items.length - 1) : 0

    let x = b.x
    items.forEach((label, i) => {
      const on = i === active
      out.push(
        textEl(x, b.y + b.height / 2 + b.style.fontSize * 0.36, label, {
          size: b.style.fontSize,
          weight: on ? 600 : 400,
          color: on ? t.text : t.text2,
        }),
      )
      if (on) {
        out.push(rect(x, b.y + b.height - 2, textWs[i], 2, { rx: 1, fill: t.brand }))
      }
      x += textWs[i] + gap
    })
    out.push(line(b.x, b.y + b.height - 1, b.x + b.width, b.y + b.height - 1, { stroke: t.border, sw: 1 }))
    return out.join('')
  },
}

const ACCORDION_COLLAPSED_H = 44
const ACCORDION_EXPANDED_H = 76

/**
 * @accordion: a list of collapsible sections. The open item is taller and shows a body
 * placeholder; the row heights are shared with the intrinsic size so the box never has to
 * guess how tall it is.
 */
const accordion: ComponentDef = {
  name: 'accordion',
  defaults: { items: 'Section one|Section two|Section three', open: 0, p: 12, bg: 'bg', rounded: 'md' },
  // Intrinsic size is the border box: the rows are the content, so the padding is added here
  // (the engine no longer pads a component that sizes itself).
  intrinsic: (attrs, style) => {
    const n = splitList(attrs.items, ['Section']).length
    const open = numAttr(attrs.open, 0)
    const h = n * ACCORDION_COLLAPSED_H + (open >= 0 && open < n ? ACCORDION_EXPANDED_H - ACCORDION_COLLAPSED_H : 0)
    return { width: 320, height: h + style.padding.top + style.padding.bottom }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const items = splitList(b.style.extra.items, ['Section'])
    const open = Number(b.style.extra.open ?? 0)
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const rowHs = items.map((_, i) => (i === open ? ACCORDION_EXPANDED_H : ACCORDION_COLLAPSED_H))

    let y = c.y
    items.forEach((label, i) => {
      const rowH = rowHs[i]
      const on = i === open
      if (i > 0) out.push(line(c.x, y, c.x + c.w, y, { stroke: t.border, sw: 1 }))
      out.push(
        textEl(c.x + 4, y + 20, label, {
          size: b.style.fontSize,
          weight: on ? 600 : 400,
          color: on ? t.text : t.text2,
        }),
      )
      const isz = 14
      out.push(
        `<g transform="translate(${c.x + c.w - isz - 4},${y + 14})">${iconSvg(on ? 'chevron-up' : 'chevron-down', isz, t.text3) ?? ''}</g>`,
      )
      if (on) {
        // Body placeholder: two rules standing in for the expanded content
        out.push(rect(c.x + 4, y + 34, c.w - 8, 6, { rx: 3, fill: t['surface-2'] }))
        out.push(rect(c.x + 4, y + 48, (c.w - 8) * 0.6, 6, { rx: 3, fill: t['surface-2'] }))
      }
      y += rowH
    })
    return out.join('')
  },
}

export const CONTAINER_COMPONENTS: ComponentDef[] = [tabs, accordion]
