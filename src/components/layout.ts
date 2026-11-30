/**
 * Layout components: scroll, stack, sidebar, form.
 *
 * These four need engine support (they are not plain flow containers), which lives in
 * layout/engine.ts as arrangeStack / arrangeForm / arrangeSidebar. Keeping the render side
 * here and the measuring side there is what lets them behave like any other component.
 */

import type { ComponentDef } from './types.ts'
import { contentOrigin, drawChrome, line, rect, textEl } from '../render/primitives.ts'
import { numAttr } from '../layout/units.ts'

/**
 * @scroll: a fixed-height viewport that clips its content and hints at a scrollbar.
 * The clipping itself comes from overflow=hidden in the defaults - the renderer applies it
 * on the box's own <g>, so children are cut off at the edge instead of spilling out.
 */
const scroll: ComponentDef = {
  name: 'scroll',
  defaults: { h: 240, p: 12, gap: 8, bg: 'surface', rounded: 'md', overflow: 'hidden' },
  textAsChild: true,
  intrinsic: (attrs) => ({ width: 280, height: numAttr(attrs.h, 240) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    // A static mock cannot scroll, so the thumb is a hint: it says "there is more below"
    const thumbH = Math.max(24, c.h * 0.35)
    out.push(rect(b.x + b.width - 9, c.y, 4, c.h, { rx: 2, fill: t['surface-2'] }))
    out.push(rect(b.x + b.width - 9, c.y, 4, thumbH, { rx: 2, fill: t['border-2'] }))
    return out.join('')
  },
}

/** @stack: every child covers the same area; later children paint on top (z order = source order) */
const stack: ComponentDef = {
  name: 'stack',
  defaults: { w: 280, h: 180, rounded: 'md' },
  textAsChild: true,
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 280), height: numAttr(attrs.h, 180) }),
  render: (b) => drawChrome(b),
}

/**
 * @sidebar: a fixed-width panel plus a main area.
 * Children flow inside the panel; children sent with slot=main fill the remaining width.
 * The panel background is drawn only across the panel, so the main area stays transparent.
 */
const sidebar: ComponentDef = {
  name: 'sidebar',
  defaults: { panel: 240, p: 12, gap: 4, bg: 'surface' },
  textAsChild: true,
  intrinsic: () => ({ width: 480, height: 320 }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const panel = Math.min(b.width, Number(b.style.extra.panel ?? 240))
    const out: string[] = [
      rect(b.x, b.y, panel, b.height, { fill: b.style.bg ?? t.surface }),
      line(b.x + panel, b.y, b.x + panel, b.y + b.height, { stroke: t.border, sw: 1 }),
    ]
    return out.join('')
  },
}

/**
 * @form: a column of fields. A child carrying label= gets a caption line above it -
 * the engine reserves the space (arrangeForm) and this render function draws the caption,
 * so the two can never disagree about where the label sits.
 */
const form: ComponentDef = {
  name: 'form',
  defaults: { gap: 16 },
  textAsChild: true,
  render: (b, ctx) => {
    const out: string[] = [drawChrome(b)]
    for (const child of b.children) {
      const labelH = Number(child.style.extra.labelH ?? 0)
      if (labelH <= 0) continue
      out.push(
        textEl(child.x, child.y - labelH + 10, String(child.style.extra.label ?? ''), {
          size: 12,
          color: ctx.theme.tokens.text2,
        }),
      )
    }
    return out.join('')
  },
}

export const LAYOUT_COMPONENTS: ComponentDef[] = [scroll, stack, sidebar, form]
