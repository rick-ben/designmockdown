/**
 * Feedback components: toast, dialog, skeleton, empty state.
 */

import type { ComponentDef } from './types.ts'
import { contentOrigin, drawChrome, esc, rect, textEl } from '../render/primitives.ts'
import { measureText } from '../layout/measure.ts'
import { iconSvg } from './icons.ts'
import { numAttr } from '../layout/units.ts'

const toast: ComponentDef = {
  name: 'toast',
  defaults: { h: 36, p: '0 14', rounded: 'full', bg: 'text', color: 'bg', size: 'sm' },
  intrinsic: (attrs, style, _theme, content) => ({
    width: measureText(content, style.fontSize, 400) + 28,
    height: numAttr(attrs.h, 36),
  }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    // tone used to be accepted and ignored: a danger toast looked exactly like a success one, so a
    // failing action and a saved draft were the same pill.
    const tone = String(b.style.extra.tone ?? '')
    const tinted = TOAST_TONES[tone]
    const fill = tinted ? tinted(t) : b.style.bg ?? t.text
    const ink = b.style.color ?? (tinted ? t.white : t.bg)
    const out: string[] = [rect(b.x, b.y, b.width, b.height, { rx: b.height / 2, fill, opacity: 0.92 })]
    out.push(
      textEl(b.x + b.width / 2, b.y + b.height / 2 + b.style.fontSize * 0.36, b.text ?? '', {
        size: b.style.fontSize,
        color: ink,
        anchor: 'middle',
      }),
    )
    void ctx
    return out.join('')
  },
}

const modal: ComponentDef = {
  name: 'modal',
  defaults: { w: 280, p: 20, bg: 'bg', rounded: 'lg', shadow: 'lg', gap: 12 },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 280), height: 180 }),
  handlesChildren: true,
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const title = String(b.style.extra.title ?? '')
    let y = c.y
    if (title) {
      out.push(textEl(c.x + c.w / 2, y + b.style.fontSize * 0.9, title, { size: b.style.fontSize, weight: 600, color: t.text, anchor: 'middle' }))
      y += b.style.fontSize * 1.6
    }
    // Shift all children down to clear the title
    for (const child of b.children) child.y += y - c.y
    void ctx
    return out.join('')
  },
}

const skeleton: ComponentDef = {
  name: 'skeleton',
  defaults: { w: 200, h: 14, rounded: 'sm', bg: 'surface-2' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 200), height: numAttr(attrs.h, 14) }),
  render: (b) => {
    const out: string[] = [rect(b.x, b.y, b.width, b.height, { rx: b.style.radius ?? 4, fill: b.style.bg })]
    out.push(
      `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="${b.style.radius ?? 4}" fill="url(#sk-${b.id})"><animate attributeName="opacity" values="0.35;1;0.35" dur="1.6s" repeatCount="indefinite"/></rect>`,
    )
    return out.join('')
  },
}

const empty: ComponentDef = {
  name: 'empty',
  defaults: { w: 200, h: 140, gap: 8, color: 'text3' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 200), height: numAttr(attrs.h, 140) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = []
    const isz = 40
    out.push(
      `<g transform="translate(${b.x + (b.width - isz) / 2},${b.y + 16})" opacity="0.5">${iconSvg('folder', isz, t.text3) ?? ''}</g>`,
    )
    const label = b.text ?? 'No data'
    out.push(
      textEl(b.x + b.width / 2, b.y + 16 + isz + 22, label, { size: b.style.fontSize, color: t.text3, anchor: 'middle' }),
    )
    void ctx
    return out.join('')
  },
}

const TOAST_TONES: Record<string, ((t: Record<string, string>) => string) | undefined> = {
  brand: (t) => t.brand,
  success: (t) => t.success,
  warning: (t) => t.warning,
  danger: (t) => t.danger,
}

const ALERT_TONES: Record<string, (t: Record<string, string>) => { bg: string; fg: string; icon: string }> = {
  brand: (t) => ({ bg: t['brand-soft'], fg: t.brand, icon: 'info-circle' }),
  success: (t) => ({ bg: t['success-soft'], fg: t.success, icon: 'check-circle' }),
  warning: (t) => ({ bg: t['warning-soft'], fg: t.warning, icon: 'exclamation-triangle' }),
  danger: (t) => ({ bg: t['danger-soft'], fg: t.danger, icon: 'x-circle' }),
  info: (t) => ({ bg: t['surface-2'], fg: t.info, icon: 'info-circle' }),
}

/** @alert: a tone-coloured banner with a leading icon; slot=close hugs the right edge */
const alert: ComponentDef = {
  name: 'alert',
  // min-h keeps an empty banner at 44px; the height itself is measured by the engine from the
  // wrapped lines, because a component cannot know the width its parent will give it.
  defaults: { p: '12 14', rounded: 'md', gap: 10, tone: 'info', size: 'sm', 'min-h': 44 },
  intrinsic: () => ({ width: 320 }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const tone = ALERT_TONES[String(b.style.extra.tone ?? 'info')] ?? ALERT_TONES.info
    const { bg, fg, icon } = tone(t)
    const out: string[] = [rect(b.x, b.y, b.width, b.height, { rx: b.style.radius ?? 8, fill: bg })]
    const c = contentOrigin(b)
    const isz = b.style.fontSize + 4
    out.push(`<g transform="translate(${c.x},${c.y + (c.h - isz) / 2})">${iconSvg(icon, isz, fg) ?? ''}</g>`)
    // gap= decides the icon-to-text distance (it used to be hard-coded at 10)
    const textX = c.x + isz + b.style.gap
    const lh = b.style.lineHeight
    const lines = b.lines ?? []
    if (lines.length === 0) {
      out.push(textEl(textX, c.y + c.h / 2 + b.style.fontSize * 0.36, b.text ?? '', { size: b.style.fontSize, color: fg }))
    } else {
      // Wrap like every other text box: a long message used to run past the right edge
      const blockTop = c.y + Math.max(0, (c.h - lines.length * lh) / 2)
      lines.forEach((tokens, i) => {
        out.push(
          textEl(textX, blockTop + i * lh + lh / 2 + b.style.fontSize * 0.36, tokens.map((tk) => tk.text).join(''), {
            size: b.style.fontSize,
            color: fg,
          }),
        )
      })
    }
    // Slot content (typically a close button) hugs the right edge, vertically centred
    let cx = c.x + c.w
    for (const slot of [...(b.slots.close ?? [])].reverse()) {
      cx -= slot.width
      slot.x = cx
      slot.y = c.y + (c.h - slot.height) / 2
      cx -= 8
    }
    return out.join('')
  },
}

/** @loading: a spinner plus optional caption; the spin is a real SVG animation */
const loading: ComponentDef = {
  name: 'loading',
  defaults: { h: 40, gap: 10, size: 'sm', color: 'text2' },
  intrinsic: (attrs, style, _theme, content) => ({
    width: content ? style.fontSize * 1.2 + 10 + measureText(content, style.fontSize) : style.fontSize * 1.2 + 10,
    height: numAttr(attrs.h, 40),
  }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const rad = b.style.fontSize * 0.6
    const cy = b.y + b.height / 2
    const cx = b.x + rad
    const out: string[] = [
      `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="none" stroke="${t['border-2']}" stroke-width="2"/>`,
      `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="none" stroke="${t.brand}" stroke-width="2" stroke-linecap="round" stroke-dasharray="${rad * 1.6} ${rad * 1.2}"><animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="0.9s" repeatCount="indefinite"/></circle>`,
    ]
    if (b.text) {
      out.push(
        textEl(b.x + rad * 2 + 10, cy + b.style.fontSize * 0.36, b.text, {
          size: b.style.fontSize,
          color: b.style.color ?? t.text2,
        }),
      )
    }
    return out.join('')
  },
}

export const FEEDBACK_COMPONENTS: ComponentDef[] = [toast, modal, skeleton, empty, alert, loading]

export { esc, contentOrigin }
