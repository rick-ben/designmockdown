/**
 * SVG renderer: turns a LayoutBox tree into an SVG string.
 *
 * Coordinate convention: LayoutBox x/y are relative to the parent's content origin,
 * so every box is wrapped in <g transform="translate(x,y)"> and components always
 * work in local coordinates (their own origin is 0,0).
 */

import type { PageNode } from '../core/ast.ts'
import type { Theme } from '../core/tokens.ts'
import { layoutPage } from '../layout/engine.ts'
import type { LayoutBox } from '../layout/types.ts'
import { callPlugin, getComponent } from '../components/registry.ts'
import { DesignMockdownError } from '../core/errors.ts'
import type { RenderContext } from '../components/types.ts'
import { drawChrome, drawImage, drawLines, line, overflowClip, rect, r, textEl } from './primitives.ts'
import { looksLikeAsset, loadAsset } from './assets.ts'
import { interactionAttrs } from '../runtime/proto.ts'
import { collectAnims, firstAnimation, keyframesCss } from '../core/anim.ts'

export interface RenderOptions {
  /** Prototype mode: interaction attributes take effect */
  interactive?: boolean
  /** Page padding */
  padding?: number
  /** Whether to emit <title> */
  withTitle?: boolean
  /** The .dm file's directory, used to resolve image paths in bg / src */
  baseDir?: string
  /**
   * Edit mode: every box's <g> carries data-mk-node with its AST node id.
   *
   * The workbench needs this to turn a canvas click back into a source location. Static exports stay
   * clean - a design draft delivered as SVG should not carry editing hooks - so it defaults to off.
   */
  editMode?: boolean
  /**
   * Overrides the page background colour.
   *
   * Only the palette uses this: a component whose own background is `surface` is invisible on the
   * theme's white page, which is exactly why a real page puts a tint behind cards.
   */
  pageBg?: string
  /**
   * Receives the laid-out box tree. The workbench uses it to know where each node really is: a
   * container without a background paints nothing, so its SVG bbox only covers its children and
   * would report the wrong rectangle for the selection handles.
   */
  onLayout?: (root: LayoutBox) => void
  /**
   * Play `@anim` entrance animations.
   *
   * Off by default: a still design draft must stay byte-identical to what the golden hashes pin,
   * and a preview that replayed every animation on each keystroke would be unusable. On, the same
   * keyframes are attached as CSS to the same geometry - an inner <g> per animated box, so the
   * layout translate() is never overwritten by a CSS transform.
   */
  animate?: boolean
}

// Single quotes inside the stack: the value is emitted inside a double-quoted XML attribute,
// and unescaped double quotes there make the whole document not well-formed
const FONT_STACK =
  "-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif"

/**
 * How deep component renders may nest inside one another.
 *
 * Ordinary rendering is flat: a component's render() returns before its children are drawn, so the
 * counter sits at 1. Only a render() that re-enters the renderer - typically a plugin rendering a
 * document of its own - drives it up, and that is the loop this catches.
 */
const MAX_RENDER_DEPTH = 64
let renderDepth = 0

export function renderSvg(
  page: PageNode,
  theme: Theme,
  canvas: { width: number; height: number },
  opts: RenderOptions = {},
): string {
  const root = layoutPage(page, theme, canvas)
  opts.onLayout?.(root)
  const defs: string[] = [
    '<filter id="fab-shadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#0F172A" flood-opacity="0.18"/></filter>',
    '<filter id="seg-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1" stdDeviation="2" flood-color="#0F172A" flood-opacity="0.10"/></filter>',
  ]
  // Animate mode adds one <style> with the @keyframes the page uses; a still render adds nothing
  // at all, which is what keeps the golden hashes meaningful
  const animate = opts.animate === true
  const keyframes = animate ? keyframesCss(collectAnims(page)) : ''
  if (keyframes) defs.push(`<style>${keyframes}</style>`)
  let uidCounter = 0
  const baseDir = opts.baseDir ?? process.cwd()
  const ctx: RenderContext = {
    theme,
    defs,
    uid: (prefix) => `${prefix}-${++uidCounter}`,
    interactive: opts.interactive ?? false,
    baseDir,
    editMode: opts.editMode ?? false,
    animate,
  }

  const body: string[] = []
  renderBox(root, ctx, body)

  const pad = opts.padding ?? 0
  const title = opts.withTitle === false ? '' : `<title>${escapeText(page.title)}</title>`

  // Page background: front-matter bg may be an image path, in which case the image covers the canvas
  const bgSrc = page.meta.bg
  const bgAsset = bgSrc !== undefined && looksLikeAsset(bgSrc) ? loadAsset(bgSrc, baseDir) : undefined
  const bgLayer = bgAsset
    ? drawImage({ ...root, style: { ...root.style, radius: 0 } }, bgAsset.href)
    : `<rect width="${canvas.width}" height="${canvas.height}" fill="${opts.pageBg ?? theme.tokens.bg ?? '#FFFFFF'}"/>`

  // role="img" + <title> is what makes an export readable to a screen reader; without the role the
  // title is announced as stray text instead of naming the image
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" ` +
    `viewBox="0 0 ${canvas.width} ${canvas.height}" font-family="${FONT_STACK}" role="img">` +
    title +
    `<defs>${defs.join('')}</defs>` +
    bgLayer +
    `<g transform="translate(${pad},${pad})">${body.join('')}</g>` +
    `</svg>`
  )
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Escape a value for use inside a double-quoted XML attribute */
function escapeAttr(s: string): string {
  return escapeText(s).replace(/"/g, '&quot;')
}

/** Move a box's origin to (0,0) so components can use local coordinates throughout */
function localize(box: LayoutBox): LayoutBox {
  if (box.x === 0 && box.y === 0) return box
  return { ...box, x: 0, y: 0 }
}

function renderBox(box: LayoutBox, ctx: RenderContext, out: string[]): void {
  let b = localize(box)
  const op = b.style.opacity !== 1 ? ` opacity="${b.style.opacity}"` : ''
  // overflow=hidden clips everything the box paints, children included
  const clip = overflowClip(b)
  if (clip) ctx.defs.push(clip.def)
  // Interactive mode tags clickable boxes so the prototype runtime can find them. Static exports
  // stay clean: a design draft delivered as SVG should not carry dead event hooks.
  const ia = ctx.interactive ? interactionAttrs(b.style.extra.onclick) : ''
  // Edit mode tags every box with its AST node id so the workbench can map a click back to source
  const nodeAttr = ctx.editMode && box.node ? ` data-mk-node="${escapeAttr(box.node.id)}"` : ''
  out.push(`<g transform="translate(${r(box.x)},${r(box.y)})"${op}${clip?.attr ?? ''}${ia}${nodeAttr}>`)

  // Animate mode: the animation goes on an inner group so the CSS transform it interpolates never
  // replaces this box's layout translate(). fill-box makes scale/translate pivot on the box's own
  // bounds, which is where the DOM backend pivots too.
  const anim = ctx.animate && box.node ? firstAnimation(box.node) : undefined
  if (anim) {
    out.push(`<g style="animation:${escapeAttr(anim)};transform-box:fill-box;transform-origin:center">`)
  }

  // An invisible hit area, edit mode only. A container that paints nothing cannot be clicked at
  // all (SVG hit-tests paint, not boxes), so a card's padding used to swallow the click and the
  // selection simply cleared. Children are drawn later, so they still win over this backdrop.
  if (ctx.editMode && box.kind !== 'page' && box.kind !== 'section') {
    out.push(`<rect width="${r(b.width)}" height="${r(b.height)}" fill="none" pointer-events="all"/>`)
  }

  // When bg points at an image: draw the radius-clipped image inside the box's own translate group,
  // then clear bg so the component only draws the border.
  // This must come after <g transform> - it once came before, so the image used the parent
  // coordinate system and only the first box at x=0 looked right; the rest landed in the top-left.
  const bgSrc = b.style.bg
  if (bgSrc !== undefined && looksLikeAsset(bgSrc)) {
    const asset = loadAsset(bgSrc, ctx.baseDir)
    if (asset) {
      out.push(drawImage(b, asset.href))
      b = { ...b, style: { ...b.style, bg: undefined } }
    }
  }

  switch (box.kind) {
    case 'page':
    case 'section':
      for (const c of box.children) renderBox(c, ctx, out)
      break

    case 'text':
      out.push(drawLines(b))
      break

    case 'divider': {
      const s = b.style
      const color = s.borderColor ?? ctx.theme.tokens.border
      const label = box.text ?? ''
      const mid = b.height / 2
      if (label) {
        const labelW = box.lines?.[0]?.reduce((a, t) => a + t.width, 0) ?? 0
        out.push(line(0, mid, (b.width - labelW) / 2 - 8, mid, { stroke: color, sw: 1 }))
        out.push(line((b.width + labelW) / 2 + 8, mid, b.width, mid, { stroke: color, sw: 1 }))
        out.push(
          textEl(b.width / 2, mid + s.fontSize * 0.36, label, {
            size: s.fontSize,
            color: ctx.theme.tokens.text3,
            anchor: 'middle',
          }),
        )
      } else {
        out.push(line(0, mid, b.width, mid, { stroke: color, sw: 1 }))
      }
      break
    }

    case 'annotation': {
      const s = b.style
      const pad = 10
      const h = Math.max(b.height + pad * 2, 34)
      out.push(rect(0, 0, b.width, h, { rx: 6, fill: '#FFFBEB' }))
      out.push(rect(0, 0, 3, h, { fill: '#F0C24B' }))
      out.push(textEl(pad + 4, pad + s.fontSize * 0.85, box.text ?? '', { size: s.fontSize, color: '#92700F' }))
      break
    }

    default: {
      const def = getComponent(box.kind)
      if (def) {
        // A plugin's render() that ends up rendering itself again (directly, or by rendering a
        // document that contains it) would recurse until V8 gives up. Legitimate nesting adds one
        // level per box and never comes near this, so the ceiling only catches real loops.
        if (renderDepth >= MAX_RENDER_DEPTH) {
          throw new DesignMockdownError(
            `@${box.kind} renders itself, ${MAX_RENDER_DEPTH} levels deep`,
            undefined,
            'a render() must not render a document that contains the same component',
          )
        }
        renderDepth++
        try {
          out.push(callPlugin(box.kind, 'render', () => def.render(b, ctx)))
        } finally {
          renderDepth--
        }
        for (const c of box.children) renderBox(c, ctx, out)
        for (const list of Object.values(box.slots)) for (const c of list) renderBox(c, ctx, out)
      } else {
        // Unknown component: draw a placeholder frame so content is never silently dropped
        out.push(drawChrome(b, { bg: ctx.theme.tokens['surface-2'], radius: 6 }))
        out.push(textEl(8, b.height / 2 + 4, `@${box.kind}`, { size: 12, color: ctx.theme.tokens.text3 }))
        for (const c of box.children) renderBox(c, ctx, out)
      }
      break
    }
  }

  if (anim) out.push('</g>')
  out.push('</g>')
}
