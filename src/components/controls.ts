/**
 * Control components: button, input, select, switch and friends.
 */

import type { ComponentDef } from './types.ts'
import type { Theme } from '../core/tokens.ts'
import type { Style } from '../layout/types.ts'
import { contentOrigin, circle, drawChrome, drawLines, drawSingle, ellipse, esc, line, rect, textEl } from '../render/primitives.ts'
import { measureText } from '../layout/measure.ts'
import { hasIcon, iconSvg } from './icons.ts'
import { numAttr } from '../layout/units.ts'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link'

function buttonPalette(variant: string, theme: Theme) {
  const t = theme.tokens
  switch (variant as Variant) {
    case 'secondary':
      return { bg: t['brand-soft'], fg: t.brand, border: undefined }
    case 'ghost':
      return { bg: undefined, fg: t.text, border: t.border }
    case 'danger':
      return { bg: t.danger, fg: t.white, border: undefined }
    case 'link':
      return { bg: undefined, fg: t.brand, border: undefined }
    default:
      return { bg: t.brand, fg: t.white, border: undefined }
  }
}

/**
 * Stroke for a component whose look comes from its variant palette.
 *
 * `ghost` paints a hairline, the other variants paint none. An explicit `border=` / `bw=` in the
 * source has to win over that default - the attribute table promises they are universal - and
 * `border=none` has to be able to cancel the hairline, which only the "was it written" flags can
 * express (a resolved colour of undefined means both "none" and "unset").
 */
function variantStroke(s: Style, pal: { border?: string }): { stroke?: string; sw?: number } {
  const color = s.borderColorSet ? s.borderColor : pal.border
  if (color === undefined) return {}
  const width = s.borderWidthSet ? s.borderWidth : 1
  return width > 0 ? { stroke: color, sw: width } : {}
}

const BUTTON_SIZES: Record<string, { h: number; font: number; px: number }> = {
  sm: { h: 32, font: 12, px: 12 },
  md: { h: 40, font: 14, px: 16 },
  lg: { h: 48, font: 16, px: 20 },
}

const button: ComponentDef = {
  name: 'button',
  defaults: { h: 40, p: '0 16', rounded: 'md', size: 'md', variant: 'primary' },
  intrinsic: (attrs, style, _theme, content) => {
    const size = String(attrs.size ?? 'md')
    const cfg = BUTTON_SIZES[size] ?? BUTTON_SIZES.md
    const h = numAttr(attrs.h, cfg.h)
    const font = style.fontSize
    const iconName = attrs.icon ? String(attrs.icon) : undefined
    const iconW = iconName ? font + 6 : 0
    const textW = content ? measureText(content, font, 500) : 0
    const w = textW + iconW + cfg.px * 2
    return { width: Math.max(w, h), height: h }
  },
  render: (b, ctx) => {
    const s = b.style
    const variant = String(s.extra.variant ?? 'primary')
    const pal = buttonPalette(variant, ctx.theme)
    const disabled = s.extra.disabled === true
    const loading = s.extra.loading === true
    const circle_ = s.extra.circle === true
    const out: string[] = []

    const radius = circle_ ? Math.min(b.width, b.height) / 2 : (s.radius ?? 8)
    const opacity = disabled ? 0.45 : s.opacity
    out.push(
      rect(b.x, b.y, b.width, b.height, {
        rx: radius,
        fill: pal.bg ?? 'none',
        ...variantStroke(s, pal),
        opacity,
      }),
    )

    const font = s.fontSize
    const iconName = s.extra.icon ? String(s.extra.icon) : undefined
    const iconW = iconName ? font + 6 : 0
    const textW = b.text ? measureText(b.text, font, 500) : 0
    let cx = (b.width - textW - iconW) / 2

    if (loading) {
      const cy = b.y + b.height / 2
      const rad = font * 0.42
      out.push(
        `<circle cx="${b.x + cx + rad}" cy="${cy}" r="${rad}" fill="none" stroke="${pal.fg}" stroke-width="2" stroke-linecap="round" stroke-dasharray="${rad * 1.8} ${rad * 1.2}"><animateTransform attributeName="transform" type="rotate" from="0 ${b.x + cx + rad} ${cy}" to="360 ${b.x + cx + rad} ${cy}" dur="0.9s" repeatCount="indefinite"/></circle>`,
      )
      cx += rad * 2 + 6
    } else if (iconName && hasIcon(iconName)) {
      out.push(
        `<g transform="translate(${b.x + cx},${b.y + (b.height - font) / 2})">${iconSvg(iconName, font, pal.fg) ?? ""}</g>`,
      )
      cx += iconW
    }

    if (b.text) {
      out.push(
        textEl(b.x + cx, b.y + b.height / 2 + font * 0.36, b.text, {
          size: font,
          weight: 500,
          color: pal.fg,
          anchor: 'start',
        }),
      )
    }
    return out.join('')
  },
}

const iconButton: ComponentDef = {
  name: 'icon-button',
  defaults: { w: 40, h: 40, rounded: 'md', variant: 'ghost', icon: 'three-dots' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 40), height: numAttr(attrs.h, 40) }),
  render: (b, ctx) => {
    const variant = String(b.style.extra.variant ?? 'ghost')
    const pal = buttonPalette(variant, ctx.theme)
    const name = String(b.style.extra.icon ?? 'more')
    const size = Math.min(b.width, b.height) * 0.5
    const out: string[] = [
      rect(b.x, b.y, b.width, b.height, {
        rx: b.style.radius ?? 8,
        fill: pal.bg ?? 'none',
        ...variantStroke(b.style, pal),
      }),
    ]
    if (hasIcon(name)) {
      out.push(
        `<g transform="translate(${b.x + (b.width - size) / 2},${b.y + (b.height - size) / 2})">${iconSvg(name, size, pal.fg) ?? ""}</g>`,
      )
    }
    return out.join('')
  },
}

const fab: ComponentDef = {
  name: 'fab',
  defaults: { w: 56, h: 56, rounded: 'full', variant: 'primary', icon: 'plus' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 56), height: numAttr(attrs.h, 56) }),
  render: (b, ctx) => {
    const pal = buttonPalette(String(b.style.extra.variant ?? 'primary'), ctx.theme)
    const name = String(b.style.extra.icon ?? 'plus')
    const size = Math.min(b.width, b.height) * 0.42
    const out: string[] = [
      rect(b.x, b.y, b.width, b.height, { rx: Math.min(b.width, b.height) / 2, fill: pal.bg, extra: 'filter="url(#fab-shadow)"' }),
    ]
    if (hasIcon(name)) {
      out.push(
        `<g transform="translate(${b.x + (b.width - size) / 2},${b.y + (b.height - size) / 2})">${iconSvg(name, size, pal.fg) ?? ""}</g>`,
      )
    }
    return out.join('')
  },
}

const input: ComponentDef = {
  name: 'input',
  // overflow:hidden so append slots wider than the box are cut off at the edge instead of painting
  // outside the input's rounded chrome
  defaults: { h: 44, p: '0 12', rounded: 'md', bg: 'surface', size: 'md', overflow: 'hidden' },
  intrinsic: (attrs) => ({ width: 240, height: numAttr(attrs.h, 44) }),
  handlesChildren: true,
  render: (b, ctx) => {
    const s = b.style
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const iconName = s.extra.icon ? String(s.extra.icon) : undefined
    const iconSize = s.fontSize + 4
    let textX = c.x

    if (iconName && hasIcon(iconName)) {
      out.push(
        `<g transform="translate(${c.x},${c.y + (c.h - iconSize) / 2})">${iconSvg(iconName, iconSize, t.text3) ?? ""}</g>`,
      )
      textX += iconSize + 8
    }

    const append = b.slots.append ?? []
    const appendW = append.reduce((a, x) => a + x.width, 0) + (append.length > 1 ? 8 * (append.length - 1) : 0)

    const value = b.text ?? ''
    const placeholder = s.extra.ph ? String(s.extra.ph) : ''
    if (value) {
      out.push(textEl(textX, c.y + c.h / 2 + s.fontSize * 0.36, value, { size: s.fontSize, color: t.text }))
    } else if (placeholder) {
      out.push(textEl(textX, c.y + c.h / 2 + s.fontSize * 0.36, placeholder, { size: s.fontSize, color: t.placeholder ?? t.text3 }))
    }

    // Slot content (such as a "Get code" button) hugs the right edge, vertically centered.
    // When the slots are wider than the content box the start goes negative; that is fine because
    // the input clips its overflow, so the leftmost slots are cut off at the edge rather than
    // painting outside the chrome. Clamping to c.x instead would push the first slot on top of the
    // placeholder text.
    let ax = c.x + c.w - appendW
    for (const slot of append) {
      slot.x = ax
      slot.y = c.y + (c.h - slot.height) / 2
      ax += slot.width + 8
    }
    return out.join('')
  },
}

const textarea: ComponentDef = {
  name: 'textarea',
  defaults: { h: 96, p: 12, rounded: 'md', bg: 'surface', size: 'md' },
  intrinsic: (attrs) => ({ width: 280, height: numAttr(attrs.h, 96) }),
  render: (b, ctx) => {
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const value = b.text ?? ''
    const placeholder = b.style.extra.ph ? String(b.style.extra.ph) : ''
    if (value) {
      out.push(drawLines({ ...b, x: c.x, y: c.y, width: c.w, height: c.h }, {}))
    } else if (placeholder) {
      out.push(textEl(c.x, c.y + b.style.fontSize * 0.9, placeholder, { size: b.style.fontSize, color: ctx.theme.tokens.placeholder ?? ctx.theme.tokens.text3 }))
    }
    return out.join('')
  },
}

const select: ComponentDef = {
  name: 'select',
  defaults: { h: 44, p: '0 12', rounded: 'md', bg: 'surface', size: 'md' },
  intrinsic: (attrs) => ({ width: 200, height: numAttr(attrs.h, 44) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const value = b.text || String(b.style.extra.ph ?? 'Select')
    out.push(textEl(c.x, c.y + c.h / 2 + b.style.fontSize * 0.36, value, { size: b.style.fontSize, color: b.text ? t.text : t.text3 }))
    const isz = 16
    out.push(
      `<g transform="translate(${c.x + c.w - isz},${c.y + (c.h - isz) / 2})">${iconSvg('chevron-down', isz, t.text3) ?? ""}</g>`,
    )
    return out.join('')
  },
}

const checkbox: ComponentDef = {
  name: 'checkbox',
  defaults: { box: 18, gap: 8 },
  intrinsic: (attrs, style, _theme, content) => {
    const box = numAttr(attrs.box, 18)
    const w = content ? box + 8 + measureText(content, style.fontSize) : box
    return { width: w, height: Math.max(box, style.lineHeight) }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const size = Number(b.style.extra.box ?? 18)
    const checked = b.style.extra.checked === true
    const y = (b.height - size) / 2
    const out: string[] = [
      rect(b.x, y, size, size, {
        rx: 4,
        fill: checked ? t.brand : 'none',
        stroke: checked ? t.brand : t['border-2'],
        sw: checked ? 0 : 1.5,
      }),
    ]
    if (checked) {
      out.push(
        `<g transform="translate(${b.x + size * 0.22},${y + size * 0.26})">${iconSvg('check', size * 0.56, t.white) ?? ''}</g>`,
      )
    }
    if (b.text) {
      out.push(
        textEl(b.x + size + 8, b.height / 2 + b.style.fontSize * 0.36, b.text, { size: b.style.fontSize, color: t.text }),
      )
    }
    void ctx
    return out.join('')
  },
}

const radio: ComponentDef = {
  name: 'radio',
  defaults: { box: 18, gap: 8 },
  intrinsic: (attrs, style, _theme, content) => {
    const box = numAttr(attrs.box, 18)
    const w = content ? box + 8 + measureText(content, style.fontSize) : box
    return { width: w, height: Math.max(box, style.lineHeight) }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const size = Number(b.style.extra.box ?? 18)
    const checked = b.style.extra.checked === true
    const cy = b.height / 2
    const out: string[] = [
      circle(b.x + size / 2, cy, size / 2, { fill: checked ? t.brand : 'none', stroke: checked ? t.brand : t['border-2'], sw: checked ? 0 : 1.5 }),
    ]
    if (checked) out.push(circle(b.x + size / 2, cy, size / 4, { fill: t.white }))
    if (b.text) {
      out.push(textEl(b.x + size + 8, cy + b.style.fontSize * 0.36, b.text, { size: b.style.fontSize, color: t.text }))
    }
    void ctx
    return out.join('')
  },
}

const switchDef: ComponentDef = {
  name: 'switch',
  defaults: { w: 48, h: 28 },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 48), height: numAttr(attrs.h, 28) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const on = b.style.extra.on === true || b.style.extra.checked === true
    const rad = b.height / 2
    const knob = b.height - 8
    const out: string[] = [
      rect(b.x, b.y, b.width, b.height, { rx: rad, fill: on ? t.brand : t['border-2'] }),
      circle(b.x + (on ? b.width - rad : rad), b.y + rad, knob / 2, { fill: t.white }),
    ]
    void ctx
    return out.join('')
  },
}

const slider: ComponentDef = {
  name: 'slider',
  defaults: { w: 200, h: 24 },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 200), height: numAttr(attrs.h, 24) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const value = Number(b.style.extra.value ?? 50)
    const pct = Math.max(0, Math.min(100, value)) / 100
    const cy = b.y + b.height / 2
    const out: string[] = [
      rect(b.x, cy - 2, b.width, 4, { rx: 2, fill: t['surface-2'] }),
      rect(b.x, cy - 2, b.width * pct, 4, { rx: 2, fill: t.brand }),
      circle(b.x + b.width * pct, cy, 8, { fill: t.white, stroke: t.brand, sw: 2 }),
    ]
    void ctx
    return out.join('')
  },
}

const stepper: ComponentDef = {
  name: 'stepper',
  defaults: { h: 32, value: 1 },
  intrinsic: (attrs) => ({ width: 120, height: numAttr(attrs.h, 32) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const value = String(b.style.extra.value ?? 1)
    const out: string[] = [
      rect(b.x, b.y, b.width, b.height, { rx: 6, fill: t.surface, stroke: t.border, sw: 1 }),
      textEl(b.x + b.width / 2, b.y + b.height / 2 + b.style.fontSize * 0.36, value, { size: b.style.fontSize, color: t.text, anchor: 'middle' }),
    ]
    const isz = 14
    out.push(
      `<g transform="translate(${b.x + 9},${b.y + (b.height - isz) / 2})">${iconSvg('dash', isz, t.text2) ?? ''}</g>`,
      `<g transform="translate(${b.x + b.width - 9 - isz},${b.y + (b.height - isz) / 2})">${iconSvg('plus-lg', isz, t.text2) ?? ''}</g>`,
    )
    void ctx
    return out.join('')
  },
}

const search: ComponentDef = {
  name: 'search',
  defaults: { h: 36, p: '0 12', rounded: 'full', bg: 'surface', size: 'sm', ph: 'Search' },
  intrinsic: (attrs) => ({ width: 260, height: numAttr(attrs.h, 36) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const isz = b.style.fontSize + 2
    out.push(
      `<g transform="translate(${c.x},${c.y + (c.h - isz) / 2})">${iconSvg('search', isz, t.text3) ?? ''}</g>`,
    )
    const ph = b.style.extra.ph ? String(b.style.extra.ph) : ''
    // A search field sits on a tinted pill, so the `placeholder` token (one shade lighter than text3)
    // drops under 2:1 contrast there and the hint disappears. Treat the hint as a label instead.
    if (!b.text && ph) {
      out.push(textEl(c.x + isz + 8, c.y + c.h / 2 + b.style.fontSize * 0.36, ph, { size: b.style.fontSize, color: t.text3 }))
    } else if (b.text) {
      out.push(textEl(c.x + isz + 8, c.y + c.h / 2 + b.style.fontSize * 0.36, b.text, { size: b.style.fontSize, color: t.text }))
    }
    return out.join('')
  },
}

const segmented: ComponentDef = {
  name: 'segmented',
  defaults: { h: 32, rounded: 'md', bg: 'surface-2', p: 2, options: 'A|B' },
  intrinsic: (attrs) => ({ width: 200, height: numAttr(attrs.h, 32) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const options = String(b.style.extra.options ?? 'A|B').split('|')
    const active = Number(b.style.extra.active ?? 0)
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const n = options.length
    const segW = c.w / n
    const pad = 2
    out.push(
      rect(c.x + active * segW + pad, c.y + pad, segW - pad * 2, c.h - pad * 2, {
        rx: (b.style.radius ?? 6) - 1,
        fill: t.bg,
        extra: 'filter="url(#seg-shadow)"',
      }),
    )
    options.forEach((opt, i) => {
      out.push(
        textEl(c.x + segW * (i + 0.5), c.y + c.h / 2 + b.style.fontSize * 0.36, opt, {
          size: b.style.fontSize,
          weight: i === active ? 600 : 400,
          color: i === active ? t.text : t.text2,
          anchor: 'middle',
        }),
      )
    })
    void ctx
    return out.join('')
  },
}

export const CONTROL_COMPONENTS: ComponentDef[] = [
  button,
  iconButton,
  fab,
  input,
  textarea,
  select,
  checkbox,
  radio,
  switchDef,
  slider,
  stepper,
  search,
  segmented,
]

export { esc, line, ellipse, drawSingle }
