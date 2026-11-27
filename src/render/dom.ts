/**
 * DOM backend: LayoutBox -> semantic HTML + flexbox CSS.
 *
 * Deliberately NOT a pixel reproduction of the SVG backend. The DOM output exists to be
 * inspectable, responsive and copy-pasteable into a real codebase; pixel-exact static design
 * drafts stay the SVG backend's job. Font metrics and line-breaking rules differ between the two,
 * so the two outputs are not expected to match pixel for pixel - this is a documented trade-off,
 * not a bug.
 *
 * Layout is expressed with flexbox (never absolute coordinates), which is what makes the output
 * reviewable in devtools and responsive by default.
 */

import type { LayoutBox } from '../layout/types.ts'
import type { PageNode, ComponentNode } from '../core/ast.ts'
import { layoutPage } from '../layout/engine.ts'
import type { Theme } from '../core/tokens.ts'
import type { Token } from '../layout/measure.ts'
import { cssBlock, cssText, styleToCss, FONT_STACK_CSS, type Decls } from './css.ts'
import { animationDecl, collectAnims, keyframesCss } from '../core/anim.ts'
import { loadAsset } from './assets.ts'
import { callPlugin, getComponent } from '../components/registry.ts'
import type { SemanticContext } from '../components/types.ts'

export interface DomOptions {
  /** Page padding around the canvas */
  padding?: number
  /** Extra class put on the root element */
  rootClass?: string
  /** The .dm file's directory, used to resolve image paths */
  baseDir?: string
}

/** Components whose inline content is a label the component itself draws */
const SELF_LABELLED = new Set(['button', 'icon-button', 'stat', 'navbar', 'badge', 'link', 'tab', 'chip'])

/** Render a page to a standalone HTML document */
export function renderDomPage(
  page: PageNode,
  theme: Theme,
  canvas: { width: number; height: number },
  opts: DomOptions = {},
): string {
  const root = layoutPage(page, theme, canvas)
  const baseDir = opts.baseDir ?? process.cwd()
  const body = renderBox(root, theme, baseDir)
  const pad = opts.padding ?? 0

  const bgSrc = page.meta.bg
  const bgAsset = bgSrc !== undefined ? loadAsset(bgSrc, baseDir) : undefined
  const rootStyle: Record<string, string> = {
    position: 'relative',
    width: `${canvas.width}px`,
    'min-height': `${canvas.height}px`,
    margin: '0 auto',
    'font-family': FONT_STACK_CSS,
    color: theme.tokens.text ?? '#1A1D29',
    'font-size': '14px',
    'line-height': '22px',
    'box-sizing': 'border-box',
    ...(pad > 0 ? { padding: `${pad}px` } : {}),
  }
  if (bgAsset) {
    rootStyle['background-image'] = `url(${bgAsset.href})`
    rootStyle['background-size'] = 'cover'
    rootStyle['background-position'] = 'center'
  } else {
    rootStyle.background = theme.tokens.bg ?? '#FFFFFF'
  }

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)}</title>
<style>
*{box-sizing:border-box}
.mk-page{${cssText(rootStyle)}}
.mk-box{display:flex;position:relative}
.mk-text{display:block;white-space:pre-wrap;word-break:break-word}
.mk-img{display:block;object-fit:cover}
.mk-svg{display:block}
${keyframesCss(collectAnims(page)) ? `${keyframesCss(collectAnims(page))}\n` : ''}</style>
</head>
<body style="margin:0">
<div class="mk-page${opts.rootClass ? ` ${opts.rootClass}` : ''}" data-mk-page="${escapeHtml(page.title)}">
${body}
</div>
</body>
</html>`
}

/**
 * Add the `animation` declaration for a component's first declared @anim.
 *
 * Only the first animation is applied: CSS runs one `animation` shorthand per element, and a design
 * draft that stacks three entrance animations on one box is a mistake worth surfacing rather than
 * silently picking the last one.
 */
function applyAnim(decls: Decls, node: ComponentNode): void {
  const anims = node.anims
  if (!anims) return
  const name = Object.keys(anims)[0]
  if (!name) return
  const decl = animationDecl(name, anims[name])
  // An unknown name is a typo; emitting nothing is better than emitting a broken animation
  if (decl) decls.animation = decl
}

/** Render one box and its subtree */
function renderBox(box: LayoutBox, theme: Theme, baseDir: string): string {
  const node = box.node

  // Component-specific content first: a divider or a table also carries text, and taking the text
  // path first would silently drop the element that actually expresses the component
  if (node && node.type === 'component') {
    // A plugin's own HTML comes first: it registered the component, so it decides how the
    // component looks. Built-in components have no hook and fall through to the switch below.
    const def = getComponent(node.name)
    const hooked = def?.dom ? callPlugin(node.name, 'dom', () => def.dom!(box, semanticContext(theme, baseDir))) : null
    const extra = hooked ?? renderComponentContent(node, box, theme, baseDir)
    if (extra) {
      const decls = styleToCss(box.style)
      applyAnim(decls, node)
      const attrs = [
        `class="${boxClass(box)}"`,
        `data-mk-id="${escapeHtml(box.id)}"`,
        `data-mk-kind="${escapeHtml(box.kind)}"`,
        `style="${escapeHtml(cssText(decls))}"`,
      ]
      const inner: string[] = [extra]
      for (const child of box.children) inner.push(renderBox(child, theme, baseDir))
      for (const list of Object.values(box.slots)) for (const child of list) inner.push(renderBox(child, theme, baseDir))
      return `<div ${attrs.join(' ')}>${inner.join('')}</div>`
    }
  }

  // A text box carries wrapped lines; emit them as one block so wrapping stays natural in HTML
  if (box.kind === 'text' || (box.lines && box.text !== undefined && box.children.length === 0)) {
    return renderText(box)
  }

  const decls = styleToCss(box.style)
  if (node && node.type === 'component') applyAnim(decls, node)
  // The SVG backend positions children absolutely; the DOM backend lets flexbox do it, so the
  // computed x/y are intentionally dropped here
  const cls = boxClass(box)
  const styleAttr = cssText(decls)
  const attrs = [`class="${cls}"`, `data-mk-id="${escapeHtml(box.id)}"`, `data-mk-kind="${escapeHtml(box.kind)}"`]
  if (styleAttr) attrs.push(`style="${escapeHtml(styleAttr)}"`)

  const inner: string[] = []

  // A section title is a grouping marker, but the SVG backend does paint it, so the DOM must too
  // or the two outputs disagree about what text exists on the page
  if (node && node.type === 'section' && node.title) {
    inner.push(
      `<span class="mk-section-title" style="${escapeHtml(
        cssText({ 'font-size': '18px', 'font-weight': '600', color: theme.tokens.text ?? '#1A1D29' }),
      )}">${escapeHtml(node.title)}</span>`,
    )
  }

  // Inline text of a container that opts into painting it
  if (box.text && box.children.length === 0 && !SELF_LABELLED.has(box.kind)) {
    inner.push(renderText(box))
  }

  for (const child of box.children) inner.push(renderBox(child, theme, baseDir))
  for (const list of Object.values(box.slots)) for (const child of list) inner.push(renderBox(child, theme, baseDir))

  return `<div ${attrs.join(' ')}>${inner.join('')}</div>`
}

function renderText(box: LayoutBox): string {
  const decls = styleToCss(box.style)
  // A text box is a component too, so it can carry an @anim
  if (box.node && box.node.type === 'component') applyAnim(decls, box.node)
  decls.display = 'block'
  decls['white-space'] = 'pre-wrap'
  decls['word-break'] = 'break-word'
  const text = box.text ?? linesToText(box.lines)
  return `<span class="mk-text" style="${escapeHtml(cssText(decls))}">${escapeHtml(text)}</span>`
}

function linesToText(lines: Token[][] | undefined): string {
  if (!lines) return ''
  return lines.map((l) => l.map((t) => t.text).join('')).join('\n')
}

function boxClass(box: LayoutBox): string {
  if (box.kind === 'page') return 'mk-page'
  if (box.kind === 'section') return 'mk-section'
  if (box.kind === 'text') return 'mk-text'
  return `mk-${box.kind}`
}

/**
 * The context handed to a plugin's `dom` hook.
 *
 * `style()` returns a ready-to-inline attribute: plugins build fragments, and a fragment that has to
 * remember whether it is HTML or JSX is a fragment that will get it wrong on the other backend.
 */
function semanticContext(theme: Theme, baseDir: string): SemanticContext {
  return {
    theme,
    baseDir,
    style: (style) => `style="${escapeHtml(cssText(styleToCss(style)))}"`,
    text: (box) => box.text ?? linesToText(box.lines),
    escape: escapeHtml,
  }
}

/**
 * Component content that needs real HTML elements rather than a styled div.
 * Everything not listed here falls back to the generic box, which is the right default: most
 * components are a styled rectangle plus text, and flexbox already expresses that.
 */
function renderComponentContent(node: ComponentNode, box: LayoutBox, theme: Theme, baseDir: string): string | null {
  const attrs = node.attrs
  const t = theme.tokens
  // style.extra carries the component defaults merged with the user's attrs, which is what the
  // SVG renderer reads too - reading node.attrs alone would miss the defaults
  const extra = box.style.extra
  const text = (key: string, fallback = ''): string => {
    const v = extra[key] ?? attrs[key] ?? box.text
    return v === undefined || v === null ? fallback : String(v)
  }

  switch (node.name) {
    case 'stat': {
      const label = text('label')
      const value = text('value', '0')
      const delta = text('delta')
      const up = delta.startsWith('+')
      const parts: string[] = []
      if (label) parts.push(`<span style="${escapeHtml(cssText({ 'font-size': '12px', color: t.text2 ?? '#5F6672' }))}">${escapeHtml(label)}</span>`)
      parts.push(`<span style="${escapeHtml(cssText({ 'font-size': `${box.style.fontSize}px`, 'font-weight': '700', color: t.text ?? '#1A1D29' }))}">${escapeHtml(value)}</span>`)
      if (delta) {
        parts.push(
          `<span style="${escapeHtml(cssText({ 'font-size': '12px', 'font-weight': '500', color: up ? t.success ?? '#12A66B' : t.danger ?? '#E5484D' }))}">${escapeHtml(delta)}</span>`,
        )
      }
      return parts.join('')
    }

    case 'badge':
      return `<span style="${escapeHtml(
        cssText({
          display: 'inline-flex',
          'align-items': 'center',
          'justify-content': 'center',
          'min-width': '18px',
          height: '18px',
          padding: '0 6px',
          'border-radius': '999px',
          background: t.danger ?? '#E5484D',
          color: '#FFFFFF',
          'font-size': '11px',
          'font-weight': '600',
        }),
      )}">${escapeHtml(text('', box.text ?? ''))}</span>`

    case 'tag':
    case 'chip': {
      const tone = String(extra.tone ?? attrs.tone ?? 'neutral')
      const bg = toneBg(tone, t)
      const fg = toneFg(tone, t)
      return `<span style="${escapeHtml(
        cssText({
          display: 'inline-flex',
          'align-items': 'center',
          padding: '2px 10px',
          'border-radius': '999px',
          background: bg,
          color: fg,
          'font-size': '12px',
          'font-weight': '500',
        }),
      )}">${escapeHtml(box.text ?? '')}</span>`
    }

    case 'alert': {
      const tone = String(extra.tone ?? attrs.tone ?? 'info')
      return `<div style="${escapeHtml(
        cssText({
          display: 'flex',
          'align-items': 'center',
          gap: '8px',
          padding: '10px 14px',
          'border-radius': '8px',
          background: toneBg(tone, t),
          color: toneFg(tone, t),
          'font-size': '13px',
        }),
      )}"><span>${escapeHtml(box.text ?? '')}</span></div>`
    }

    case 'navbar':
      return `<div style="${escapeHtml(
        cssText({ display: 'flex', 'align-items': 'center', 'justify-content': 'space-between', width: '100%' }),
      )}"><span style="${escapeHtml(cssText({ 'font-size': '17px', 'font-weight': '600', color: t.text ?? '#1A1D29' }))}">${escapeHtml(box.text ?? '')}</span></div>`

    case 'empty':
    case 'loading':
      return `<span style="${escapeHtml(cssText({ color: t.text2 ?? '#5F6672', 'font-size': '13px' }))}">${escapeHtml(box.text ?? '')}</span>`

    case 'timeline': {
      const items = splitLabels(extra.items ?? attrs.items)
      const times = splitLabels(extra.time ?? attrs.time)
      const rows = items
        .map((label, i) => {
          const on = i === 0
          const time = times[i] ?? ''
          return `<div style="${escapeHtml(
            cssText({ display: 'flex', 'align-items': 'flex-start', gap: '12px' }),
          )}"><span style="${escapeHtml(
            cssText({
              'flex-shrink': '0',
              width: on ? '12px' : '8px',
              height: on ? '12px' : '8px',
              'margin-top': '4px',
              'border-radius': '999px',
              background: on ? t.brand ?? '#4F6EF7' : t['border-2'] ?? '#D6D9E0',
            }),
          )}"></span><div style="${escapeHtml(cssText({ display: 'flex', 'flex-direction': 'column', gap: '2px' }))}"><span style="${escapeHtml(
            cssText({ 'font-size': `${box.style.fontSize}px`, 'font-weight': on ? '600' : '400', color: t.text ?? '#1A1D29' }),
          )}">${escapeHtml(label)}</span>${time ? `<span style="${escapeHtml(cssText({ 'font-size': '11px', color: t.text2 ?? '#5F6672' }))}">${escapeHtml(time)}</span>` : ''}</div></div>`
        })
        .join('')
      return `<div style="${escapeHtml(cssText({ display: 'flex', 'flex-direction': 'column', gap: '12px', width: '100%' }))}">${rows}</div>`
    }

    case 'chart-line':
    case 'chart-bar': {
      // The SVG backend draws Y ticks and X labels; without them a reader cannot judge magnitude,
      // so the DOM output carries the same numbers as a compact axis strip
      const data = nums(extra.data ?? attrs.data)
      const xLabels = splitLabels(extra.labels ?? attrs.labels)
      if (data.length === 0) return null
      const max = Math.max(...data, 1)
      const min = Math.min(...data, 0)
      const span = max - min || 1
      // Four ticks, matching the SVG backend's gridline count
      const ticks = [max, max - span / 3, max - (span * 2) / 3, min].map((n) => formatTick(n))
      const tickCol = `<div style="${escapeHtml(
        cssText({ display: 'flex', 'flex-direction': 'column', 'justify-content': 'space-between', 'font-size': '10px', color: t.text2 ?? '#5F6672', 'padding-right': '6px' }),
      )}">${ticks.map((tk) => `<span>${escapeHtml(tk)}</span>`).join('')}</div>`
      const bars = data
        .map((n, i) => {
          const pct = Math.max(0, Math.min(100, (n / max) * 100))
          const label = xLabels[i] ?? ''
          return `<div style="${escapeHtml(
            cssText({ flex: '1', display: 'flex', 'flex-direction': 'column', 'align-items': 'center', gap: '4px' }),
          )}"><div style="${escapeHtml(cssText({ width: '100%', height: '60px', display: 'flex', 'align-items': 'flex-end' }))}"><div style="${escapeHtml(
            cssText({ width: '100%', height: `${pct}%`, background: t.brand ?? '#4F6EF7', 'border-radius': '2px 2px 0 0' }),
          )}"></div></div><span style="${escapeHtml(cssText({ 'font-size': '10px', color: t.text2 ?? '#5F6672' }))}">${escapeHtml(label)}</span></div>`
        })
        .join('')
      return `<div style="${escapeHtml(cssText({ display: 'flex', gap: '8px', width: '100%' }))}">${tickCol}<div style="${escapeHtml(
        cssText({ flex: '1', display: 'flex', gap: '4px', 'align-items': 'flex-end' }),
      )}">${bars}</div></div>`
    }

    case 'search': {
      // @search carries a default placeholder, so the text is never empty even with no content
      const ph = text('ph', 'Search')
      const value = box.text ?? ''
      return `<input class="mk-search" type="search" placeholder="${escapeHtml(ph)}" value="${escapeHtml(value)}" style="${escapeHtml(
        cssText({
          width: '100%',
          height: '100%',
          padding: '0 12px',
          border: 'none',
          'border-radius': '999px',
          background: t.surface ?? '#F7F8FC',
          color: t.text ?? '#1A1D29',
          'font-size': `${box.style.fontSize}px`,
          'font-family': FONT_STACK_CSS,
          outline: 'none',
        }),
      )}">`
    }

    case 'tabs': {
      const items = splitLabels(extra.items ?? attrs.items)
      const active = Number(extra.active ?? attrs.active ?? 0)
      const tabs = items
        .map((label, i) => {
          const on = i === active
          return `<button type="button" style="${escapeHtml(
            cssText({
              padding: '8px 4px',
              border: 'none',
              background: 'none',
              'font-size': `${box.style.fontSize}px`,
              'font-weight': on ? '600' : '400',
              color: on ? t.text ?? '#1A1D29' : t.text2 ?? '#5F6672',
              'border-bottom': on ? `2px solid ${t.brand ?? '#4F6EF7'}` : '2px solid transparent',
              cursor: 'pointer',
              'font-family': FONT_STACK_CSS,
            }),
          )}">${escapeHtml(label)}</button>`
        })
        .join('')
      return `<div role="tablist" style="${escapeHtml(
        cssText({ display: 'flex', gap: '24px', width: '100%', 'border-bottom': `1px solid ${t.border ?? '#E5E7EB'}` }),
      )}">${tabs}</div>`
    }

    case 'accordion': {
      const items = splitLabels(extra.items ?? attrs.items)
      const open = Number(extra.open ?? attrs.open ?? 0)
      const rows = items
        .map((label, i) => {
          const on = i === open
          return `<div style="${escapeHtml(
            cssText({
              display: 'flex',
              'align-items': 'center',
              'justify-content': 'space-between',
              padding: '12px 4px',
              'border-bottom': i > 0 ? `1px solid ${t.border ?? '#E5E7EB'}` : 'none',
            }),
          )}"><span style="${escapeHtml(
            cssText({ 'font-size': `${box.style.fontSize}px`, 'font-weight': on ? '600' : '400', color: t.text ?? '#1A1D29' }),
          )}">${escapeHtml(label)}</span><span style="${escapeHtml(cssText({ color: t.text2 ?? '#5F6672', 'font-size': '12px' }))}">${on ? '−' : '+'}</span></div>`
        })
        .join('')
      return `<div style="${escapeHtml(cssText({ display: 'flex', 'flex-direction': 'column', width: '100%' }))}">${rows}</div>`
    }

    case 'image': {
      const src = attrs.src !== undefined ? String(attrs.src) : ''
      if (!src) return null
      const asset = loadAsset(src, baseDir)
      const href = asset?.href ?? src
      return `<img class="mk-img" src="${escapeHtml(href)}" alt="${escapeHtml(node.content)}" style="${escapeHtml(
        cssText({ width: '100%', height: '100%', 'object-fit': 'cover' }),
      )}">`
    }

    case 'input':
    case 'textarea': {
      const ph = attrs.ph !== undefined ? String(attrs.ph) : ''
      const tag = node.name === 'textarea' ? 'textarea' : 'input'
      // A field label is drawn above the control by @form in the SVG backend; the DOM needs the
      // same caption or the field is anonymous
      const label = text('label')
      const labelSpan = label
        ? `<span style="${escapeHtml(cssText({ 'font-size': '12px', color: t.text2 ?? '#5F6672' }))}">${escapeHtml(label)}</span>`
        : ''
      const style = cssText({
        width: '100%',
        padding: '8px 12px',
        border: `1px solid ${t.border ?? '#E5E7EB'}`,
        'border-radius': '8px',
        background: t.bg ?? '#FFFFFF',
        color: t.text ?? '#1A1D29',
        'font-size': '14px',
        'font-family': FONT_STACK_CSS,
      })
      const control =
        tag === 'input'
          ? `<input class="mk-input" type="text" placeholder="${escapeHtml(ph)}" style="${escapeHtml(style)}">`
          : `<textarea class="mk-input" placeholder="${escapeHtml(ph)}" style="${escapeHtml(style)}"></textarea>`
      return labelSpan
        ? `<label style="${escapeHtml(cssText({ display: 'flex', 'flex-direction': 'column', gap: '6px', width: '100%' }))}">${labelSpan}${control}</label>`
        : control
    }

    case 'button':
    case 'icon-button': {
      const label = node.content
      const style = cssText({
        display: 'inline-flex',
        'align-items': 'center',
        'justify-content': 'center',
        gap: '6px',
        padding: node.name === 'icon-button' ? '8px' : '8px 16px',
        border: 'none',
        'border-radius': '8px',
        background: attrs.variant === 'secondary' ? theme.tokens['surface-2'] ?? '#EEF1F8' : theme.tokens.brand ?? '#4F6EF7',
        color: attrs.variant === 'secondary' ? theme.tokens.text ?? '#1A1D29' : '#FFFFFF',
        'font-size': '14px',
        'font-family': FONT_STACK_CSS,
        cursor: 'pointer',
      })
      return `<button class="mk-button" type="button" style="${escapeHtml(style)}">${escapeHtml(label)}</button>`
    }

    case 'checkbox':
    case 'radio':
    case 'switch': {
      const type = node.name === 'radio' ? 'radio' : 'checkbox'
      const checked = attrs.checked === true || attrs.on === true ? ' checked' : ''
      // The label is the box's inline text; dropping it would lose the only thing naming the control
      const label = box.text ?? ''
      const labelSpan = label
        ? `<span style="${escapeHtml(cssText({ 'font-size': '14px', color: t.text ?? '#1A1D29' }))}">${escapeHtml(label)}</span>`
        : ''
      return `<label style="${escapeHtml(
        cssText({ display: 'inline-flex', 'align-items': 'center', gap: '8px', cursor: 'pointer' }),
      )}"><input class="mk-${node.name}" type="${type}"${checked}>${labelSpan}</label>`
    }

    case 'progress': {
      const value = Number(attrs.value ?? 0)
      const pct = Math.max(0, Math.min(100, value))
      return `<div class="mk-progress" style="${escapeHtml(
        cssText({ width: '100%', height: '8px', 'border-radius': '999px', background: theme.tokens['surface-2'] ?? '#EEF1F8', overflow: 'hidden' }),
      )}"><div style="${escapeHtml(
        cssText({ width: `${pct}%`, height: '100%', background: theme.tokens.brand ?? '#4F6EF7' }),
      )}"></div></div>`
    }

    case 'divider': {
      // The label is part of the divider in the SVG output, so it must survive here too
      const label = box.text ?? ''
      const labelSpan = label
        ? `<span style="${escapeHtml(cssText({ padding: '0 12px', color: t.text2 ?? '#5F6672', 'font-size': '12px' }))}">${escapeHtml(label)}</span>`
        : ''
      return `<div style="${escapeHtml(
        cssText({ display: 'flex', 'align-items': 'center', width: '100%' }),
      )}"><span style="${escapeHtml(cssText({ flex: '1', height: '1px', background: t.border ?? '#E5E7EB' }))}"></span>${labelSpan}<span style="${escapeHtml(cssText({ flex: '1', height: '1px', background: t.border ?? '#E5E7EB' }))}"></span></div>`
    }

    case 'table': {
      const rows = node.rows ?? []
      if (rows.length === 0) return null
      const head = rows[0]
      const body = rows.slice(1)
      const cellStyle = cssText({ padding: '8px 12px', 'text-align': 'left', 'border-bottom': `1px solid ${theme.tokens.border ?? '#E5E7EB'}` })
      const th = head.map((c) => `<th style="${escapeHtml(cellStyle)}">${escapeHtml(c)}</th>`).join('')
      const trs = body
        .map((r) => `<tr>${r.map((c) => `<td style="${escapeHtml(cellStyle)}">${escapeHtml(c)}</td>`).join('')}</tr>`)
        .join('')
      return `<table class="mk-table" style="${escapeHtml(
        cssText({ width: '100%', 'border-collapse': 'collapse', 'font-size': '14px' }),
      )}"><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>`
    }

    default:
      return null
  }
}

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** Split a `a|b|c` attribute value the same way the SVG components do */
function splitLabels(v: unknown): string[] {
  if (v === undefined || v === null) return []
  if (Array.isArray(v)) return v.map((x) => String(x))
  return String(v)
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Parse a numeric series, accepting the same separators as the SVG backend (`,`, `|`, spaces) */
function nums(v: unknown): number[] {
  if (v === undefined || v === null || v === true) return []
  if (Array.isArray(v)) return v.map(Number).filter((n) => Number.isFinite(n))
  return String(v)
    .split(/[,|\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n))
}

/** Axis tick formatting, identical to the SVG backend's so both read the same */
function formatTick(v: number): string {
  if (Number.isInteger(v)) return String(v)
  return Math.abs(v) >= 10 ? String(Math.round(v)) : v.toFixed(1)
}

/** Soft background / readable foreground for a semantic tone, taken from the theme tokens */
function toneBg(tone: string, t: Record<string, string>): string {
  switch (tone) {
    case 'success':
      return t['success-soft'] ?? '#E6F7EF'
    case 'warning':
      return t['warning-soft'] ?? '#FDF3DC'
    case 'danger':
      return t['danger-soft'] ?? '#FDE9EA'
    case 'brand':
      return t['brand-soft'] ?? '#EBEFFE'
    case 'info':
      return t['info-soft'] ?? '#E8F1FB'
    default:
      return t['surface-2'] ?? '#EEF1F8'
  }
}

function toneFg(tone: string, t: Record<string, string>): string {
  switch (tone) {
    case 'success':
      return t.success ?? '#12A66B'
    case 'warning':
      return t.warning ?? '#B8860B'
    case 'danger':
      return t.danger ?? '#E5484D'
    case 'brand':
      return t.brand ?? '#4F6EF7'
    case 'info':
      return t.info ?? '#2E7BC4'
    default:
      return t.text2 ?? '#5F6672'
  }
}

/** Re-exported so callers do not need to reach into css.ts for the shared font stack */
export { FONT_STACK_CSS }
export { cssBlock }
