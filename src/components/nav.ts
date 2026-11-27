/**
 * Navigation components: navbar, tab bar, breadcrumb, pagination, menu, drawer, stepper.
 */

import type { ComponentDef } from './types.ts'
import { circle, contentOrigin, drawChrome, esc, line, rect, textEl } from '../render/primitives.ts'
import { measureText } from '../layout/measure.ts'
import { hasIcon, iconSvg } from './icons.ts'

function splitList(v: unknown, fallback: string[]): string[] {
  if (v === undefined || v === true) return fallback
  return String(v).split('|').map((s) => s.trim()).filter(Boolean)
}

const navbar: ComponentDef = {
  name: 'navbar',
  defaults: { h: 44, p: '0 12', bg: 'bg', border: 'border' },
  intrinsic: (attrs) => ({ width: 320, height: Number(attrs.h ?? 44) }),
  handlesChildren: true,
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const title = b.text ?? ''
    if (title) {
      out.push(
        textEl(b.x + b.width / 2, b.y + b.height / 2 + b.style.fontSize * 0.36, title, {
          size: b.style.fontSize,
          weight: 600,
          color: t.text,
          anchor: 'middle',
        }),
      )
    }
    // Left slot hugs the left, right slot hugs the right, both vertically centered
    const place = (list: typeof b.children, from: 'left' | 'right') => {
      let x = from === 'left' ? c.x : c.x + c.w
      for (const item of list) {
        if (from === 'right') x -= item.width
        item.x = x
        item.y = c.y + (c.h - item.height) / 2
        if (from === 'left') x += item.width + 8
      }
    }
    place(b.slots.left ?? [], 'left')
    place([...(b.slots.right ?? [])].reverse(), 'right')
    return out.join('')
  },
}

const tabbar: ComponentDef = {
  name: 'tabbar',
  defaults: { h: 56, bg: 'bg', border: 'border', items: 'Home|Messages|Me', icons: 'house|bell|person', active: 0 },
  intrinsic: (attrs) => ({ width: 320, height: Number(attrs.h ?? 56) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const items = splitList(b.style.extra.items, ['Home', 'Messages', 'Me'])
    const icons = splitList(b.style.extra.icons, [])
    const active = Number(b.style.extra.active ?? 0)
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const n = items.length
    const cellW = c.w / n
    items.forEach((label, i) => {
      const cx = c.x + cellW * (i + 0.5)
      const on = i === active
      const color = on ? t.brand : t.text3
      const iconName = icons[i]
      if (iconName && hasIcon(iconName)) {
        const isz = 22
        out.push(
          `<g transform="translate(${cx - isz / 2},${c.y + 6})">${iconSvg(iconName, isz, color) ?? ""}</g>`,
        )
      }
      out.push(
        textEl(cx, c.y + c.h - 8, label, { size: 10, weight: on ? 600 : 400, color, anchor: 'middle' }),
      )
    })
    void ctx
    return out.join('')
  },
}

const breadcrumb: ComponentDef = {
  name: 'breadcrumb',
  defaults: { h: 20, size: 'sm', color: 'text2', items: 'Home|Category|Detail' },
  intrinsic: (attrs, style, _theme, content) => {
    const items = splitList(attrs.items, content ? [content] : ['Home'])
    const w = items.reduce((a, s) => a + measureText(s, style.fontSize), 0) + (items.length - 1) * 18
    return { width: w, height: style.lineHeight }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const items = splitList(b.style.extra.items, b.text ? [b.text] : ['Home'])
    const out: string[] = []
    let x = b.x
    items.forEach((label, i) => {
      const last = i === items.length - 1
      out.push(
        textEl(x, b.y + b.height / 2 + b.style.fontSize * 0.36, label, {
          size: b.style.fontSize,
          color: last ? t.text : t.text3,
        }),
      )
      x += measureText(label, b.style.fontSize)
      if (!last) {
        const isz = 12
        out.push(
          `<g transform="translate(${x + 3},${b.y + (b.height - isz) / 2})">${iconSvg('chevron-right', isz, t.text3) ?? ""}</g>`,
        )
        x += 18
      }
    })
    void ctx
    return out.join('')
  },
}

const pagination: ComponentDef = {
  name: 'pagination',
  defaults: { h: 32, size: 'sm', total: 5, current: 1 },
  intrinsic: (attrs) => ({ width: 240, height: Number(attrs.h ?? 32) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const total = Math.max(1, Number(b.style.extra.total ?? 5))
    const current = Math.min(total, Math.max(1, Number(b.style.extra.current ?? 1)))
    const out: string[] = []
    const cell = Math.min(32, b.height)
    let x = b.x
    const drawCell = (label: string, on: boolean) => {
      out.push(
        rect(x, b.y + (b.height - cell) / 2, cell, cell, {
          rx: 6,
          fill: on ? t.brand : t.surface,
          stroke: on ? undefined : t.border,
          sw: on ? 0 : 1,
        }),
      )
      out.push(
        textEl(x + cell / 2, b.y + b.height / 2 + b.style.fontSize * 0.36, label, {
          size: b.style.fontSize,
          weight: on ? 600 : 400,
          color: on ? t.white : t.text2,
          anchor: 'middle',
        }),
      )
      x += cell + 6
    }
    for (let i = 1; i <= total; i++) drawCell(String(i), i === current)
    void ctx
    return out.join('')
  },
}

const menu: ComponentDef = {
  name: 'menu',
  defaults: { p: 4, bg: 'bg', rounded: 'md', border: 'border', items: 'Option one|Option two|Option three', active: -1 },
  intrinsic: (attrs) => ({ width: 200, height: 40 * splitList(attrs.items, ['Option']).length + 8 }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const items = splitList(b.style.extra.items, ['Option'])
    // Without a selected state a menu reads as a plain list: active is the only thing that tells the
    // eye where you are, and an out-of-range value simply means "nothing selected".
    const active = Number(b.style.extra.active ?? -1)
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const rowH = c.h / items.length
    items.forEach((label, i) => {
      const y = c.y + i * rowH
      const on = i === active
      if (on) {
        out.push(rect(c.x, y + 2, c.w, rowH - 4, { rx: Math.min(8, rowH / 3), fill: t['brand-soft'] }))
      } else if (i > 0) {
        out.push(line(c.x, y, c.x + c.w, y, { stroke: t.border, sw: 1 }))
      }
      out.push(
        textEl(c.x + 12, y + rowH / 2 + b.style.fontSize * 0.36, label, {
          size: b.style.fontSize,
          weight: on ? 600 : 400,
          color: on ? t.brand : t.text,
        }),
      )
    })
    void ctx
    return out.join('')
  },
}

const drawer: ComponentDef = {
  name: 'drawer',
  defaults: { w: 280, h: 400, p: 16, bg: 'bg', shadow: 'lg' },
  intrinsic: (attrs) => ({ width: Number(attrs.w ?? 280), height: Number(attrs.h ?? 400) }),
  render: (b) => drawChrome(b),
}

const steps: ComponentDef = {
  name: 'steps',
  defaults: { h: 48, size: 'sm', items: 'Step one|Step two|Step three', current: 1 },
  intrinsic: (attrs) => ({ width: 320, height: Number(attrs.h ?? 48) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const items = splitList(b.style.extra.items, ['Step one', 'Step two'])
    const current = Number(b.style.extra.current ?? 1)
    const out: string[] = []
    const n = items.length
    const cellW = b.width / n
    const dotR = 11
    items.forEach((label, i) => {
      const cx = b.x + cellW * i + cellW / 2
      const done = i < current
      const on = i === current
      const color = done || on ? t.brand : t['border-2']
      out.push(circle(cx, b.y + dotR, dotR, { fill: done ? t.brand : on ? t.bg : t.surface, stroke: color, sw: done ? 0 : 2 }))
      if (done) {
        const isz = 12
        out.push(
          `<g transform="translate(${cx - isz / 2},${b.y + dotR - isz / 2})">${iconSvg('check-lg', isz, t.white) ?? ''}</g>`,
        )
      } else if (on) {
        out.push(circle(cx, b.y + dotR, 4, { fill: t.brand }))
      }
      out.push(
        textEl(cx, b.y + dotR * 2 + 16, label, {
          size: b.style.fontSize,
          weight: on ? 600 : 400,
          color: on ? t.text : t.text3,
          anchor: 'middle',
        }),
      )
      if (i < n - 1) {
        out.push(line(cx + dotR + 6, b.y + dotR, cx + cellW - dotR - 6, b.y + dotR, { stroke: i < current ? t.brand : t.border, sw: 2 }))
      }
    })
    void ctx
    return out.join('')
  },
}

export const NAV_COMPONENTS: ComponentDef[] = [navbar, tabbar, breadcrumb, pagination, menu, drawer, steps]

export { esc }
