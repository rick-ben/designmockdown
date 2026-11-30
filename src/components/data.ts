/**
 * Data display components: card, stat, list, table, chart, progress, avatar, badge, tag, timeline, calendar.
 */

import type { ComponentDef } from './types.ts'
import { circle, contentOrigin, drawChrome, drawLines, esc, line, rect, textEl } from '../render/primitives.ts'
import { measureText } from '../layout/measure.ts'
import { iconSvg } from './icons.ts'
import type { ComponentNode } from '../core/ast.ts'
import type { LayoutBox } from '../layout/types.ts'
import { numAttr } from '../layout/units.ts'

function nums(v: unknown, fallback: number[]): number[] {
  if (v === undefined || v === true) return fallback
  return String(v)
    .split(/[,|\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n))
}

function labels(v: unknown, fallback: string[]): string[] {
  if (v === undefined || v === true) return fallback
  return String(v).split('|').map((s) => s.trim()).filter(Boolean)
}

/**
 * Y-axis tick label. Integers stay integers; a tight range keeps one decimal so neighbouring ticks
 * do not collapse into the same string and read as a broken axis.
 */
function fmtTick(v: number): string {
  if (Number.isInteger(v)) return String(v)
  return Math.abs(v) >= 10 ? String(Math.round(v)) : v.toFixed(1)
}

const card: ComponentDef = {
  name: 'card',
  // No `border` default: the stroke is only painted when `bw` is set too, so declaring a colour
  // here advertised a border that never rendered. Write `border=…, bw=1` to draw one.
  defaults: { p: 16, bg: 'bg', rounded: 'lg', gap: 12 },
  textAsChild: true,
  render: (b) => drawChrome(b),
}

const stat: ComponentDef = {
  name: 'stat',
  // surface, not bg: a stat that matches the page background reads as loose text, not as a card
  defaults: { p: 16, bg: 'surface', rounded: 'lg', gap: 4, size: 'xxl' },
  intrinsic: () => ({ width: 160, height: 96 }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const label = String(b.style.extra.label ?? b.text ?? '')
    const value = String(b.style.extra.value ?? b.text ?? '0')
    const delta = b.style.extra.delta ? String(b.style.extra.delta) : ''
    let y = c.y + b.style.fontSize * 0.9
    if (label) {
      out.push(textEl(c.x, y, label, { size: 12, color: t.text2 }))
      y += 22
    }
    out.push(textEl(c.x, y + b.style.fontSize * 0.85, value, { size: b.style.fontSize, weight: 700, color: t.text }))
    y += b.style.fontSize * 1.15
    if (delta) {
      const up = delta.startsWith('+')
      out.push(
        textEl(c.x, y + 12, delta, { size: 12, weight: 500, color: up ? t.success : t.danger }),
      )
    }
    return out.join('')
  },
}

const list: ComponentDef = {
  name: 'list',
  defaults: { bg: 'bg', rounded: 'lg', items: 'Item one|Item two|Item three' },
  intrinsic: (attrs) => {
    const n = labels(attrs.items, ['Item']).length
    return { width: 320, height: n * 52 }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const items = labels(b.style.extra.items, ['Item'])
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const rowH = c.h / items.length
    items.forEach((label, i) => {
      const y = c.y + i * rowH
      if (i > 0) out.push(line(c.x, y, c.x + c.w, y, { stroke: t.border, sw: 1 }))
      out.push(circle(c.x + 16, y + rowH / 2, 14, { fill: t['surface-2'] }))
      out.push(textEl(c.x + 38, y + rowH / 2 + b.style.fontSize * 0.36, label, { size: b.style.fontSize, color: t.text }))
      const isz = 14
      out.push(
        `<g transform="translate(${c.x + c.w - 16 - isz},${y + (rowH - isz) / 2})">${iconSvg('chevron-right', isz, t.text3) ?? ""}</g>`,
      )
    })
    void ctx
    return out.join('')
  },
}

const table: ComponentDef = {
  name: 'table',
  defaults: { bg: 'bg', rounded: 'lg', size: 'sm' },
  intrinsic: (_attrs, style) => {
    // Row data is injected by the engine into style.extra.rows (the AST's node.rows is not an attribute)
    const rows = (style.extra.rows as unknown as string[][] | undefined) ?? []
    const n = rows.length
    return { width: 320, height: Math.max(1, n) * (style.lineHeight + 16) }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const rows = (b.style.extra.rows as unknown as string[][] | undefined) ?? []
    if (rows.length === 0) return ''
    const cols = Math.max(...rows.map((r) => r.length))
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const rowH = c.h / rows.length
    const colW = c.w / cols

    rows.forEach((row, ri) => {
      const y = c.y + ri * rowH
      if (ri === 0) {
        out.push(rect(c.x, y, c.w, rowH, { fill: t.surface }))
      } else if (ri < rows.length - 1) {
        out.push(line(c.x, y + rowH, c.x + c.w, y + rowH, { stroke: t.border, sw: 1 }))
      }
      row.forEach((cell, ci) => {
        const align = ci === 0 ? 'left' : 'right'
        const x = align === 'left' ? c.x + ci * colW + 12 : c.x + (ci + 1) * colW - 12
        out.push(
          textEl(x, y + rowH / 2 + b.style.fontSize * 0.36, cell, {
            size: b.style.fontSize,
            weight: ri === 0 ? 600 : 400,
            color: ri === 0 ? t.text2 : t.text,
            anchor: align === 'left' ? 'start' : 'end',
          }),
        )
      })
    })
    void ctx
    return out.join('')
  },
}

/** Colours for the series of one chart, taken from the theme so dark mode stays consistent */
function seriesColors(t: Record<string, string>): string[] {
  return [t.brand, t.success, t.warning, t.info, t.danger, t.text2]
}

interface ChartInput {
  labels: string[]
  series: { name: string; values: number[]; color: string }[]
}

/**
 * Data for a chart, from a table binding (`from=#sales`, derived at resolve time) or from the
 * `data` / `labels` attributes written by hand.
 *
 * A bound chart's numbers are not copyable: they are re-derived on every resolve, so editing the
 * table is the only way to change the picture - which is the whole point of binding.
 */
function chartInput(b: LayoutBox, t: Record<string, string>, fallback: number[]): ChartInput {
  const colors = seriesColors(t)
  const node = b.node as ComponentNode | undefined
  const bound = node?.chart
  if (bound && bound.series.length > 0) {
    return {
      labels: bound.labels,
      series: bound.series.map((s, i) => ({ name: s.name, values: s.values, color: colors[i % colors.length] })),
    }
  }
  const values = nums(b.style.extra.data, fallback)
  return { labels: labels(b.style.extra.labels, []), series: [{ name: '', values, color: b.style.color ?? t.brand }] }
}

/** One legend row: a dot and a name per series. Returns '' when there is nothing to label */
function legendRow(items: { name: string; color: string }[], x: number, y: number, w: number, text2: string): string {
  const named = items.filter((s) => s.name)
  if (named.length === 0) return ''
  const out: string[] = []
  let cx = x
  for (const s of named) {
    const textW = measureText(s.name, 10, 500)
    if (cx + 12 + textW > x + w) break
    out.push(circle(cx + 3, y + 4, 3, { fill: s.color }))
    out.push(textEl(cx + 11, y + 8, s.name, { size: 10, color: text2 }))
    cx += 11 + textW + 12
  }
  return out.join('')
}

/** Highest value across every series, so grouped bars and lines share one scale */
function seriesMax(series: { values: number[] }[]): number {
  let max = 0
  for (const s of series) for (const v of s.values) max = Math.max(max, v)
  return Math.max(max, 1)
}

const chartLine: ComponentDef = {
  name: 'chart-line',
  defaults: { w: 320, h: 160, p: 12, data: '12,18,15,26,22,34,30,42', labels: '', color: 'brand', from: '' },
  intrinsic: (attrs) => {
    const hasLabels = attrs.labels !== undefined && String(attrs.labels).length > 0
    return { width: numAttr(attrs.w, 320), height: numAttr(attrs.h, 160) + (hasLabels ? 22 : 0) }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const { labels: labs, series } = chartInput(b, t as unknown as Record<string, string>, [12, 18, 15, 26, 22, 34, 30, 42])
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const legendH = series.length > 1 ? 18 : 0
    const legend = legendRow(series, c.x, c.y, c.w, t.text2)
    const labelSpace = labs.length > 0 ? 22 : 0
    const plotTop = c.y + legendH
    const plotH = Math.max(10, c.h - labelSpace - legendH)
    const max = seriesMax(series)
    // Y-axis ticks need room on the left, otherwise the labels spill outside the chart box
    const yAxisW = Math.min(32, Math.max(18, c.w * 0.12))
    const plotW = Math.max(10, c.w - yAxisW)
    const count = Math.max(...series.map((s) => s.values.length), 1)
    const stepX = count > 1 ? plotW / (count - 1) : 0

    for (let i = 0; i <= 3; i++) {
      const y = plotTop + (plotH / 3) * i
      out.push(line(c.x + yAxisW, y, c.x + c.w, y, { stroke: t.border, sw: 1, dash: i === 3 ? undefined : '3 4' }))
      out.push(textEl(c.x + yAxisW - 6, y + 3, fmtTick((max / 3) * (3 - i)), { size: 10, color: t.text2, anchor: 'end' }))
    }
    if (legend) out.push(legend)

    series.forEach((s) => {
      const pts: [number, number][] = s.values.map((v, i) => [c.x + yAxisW + i * stepX, plotTop + plotH - (v / max) * plotH])
      if (pts.length === 0) return
      // The gradient wash only makes sense for a single line: stacked washes read as mud
      if (series.length === 1) {
        const gid = ctx.uid('lg')
        ctx.defs.push(
          `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${s.color}" stop-opacity="0.22"/><stop offset="100%" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`,
        )
        const area = `M ${pts[0][0]} ${plotTop + plotH} ` + pts.map(([x, y]) => `L ${x} ${y}`).join(' ') + ` L ${pts[pts.length - 1][0]} ${plotTop + plotH} Z`
        out.push(`<path d="${area}" fill="url(#${gid})"/>`)
      }
      out.push(
        `<polyline points="${pts.map(([x, y]) => `${x},${y}`).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`,
      )
      pts.forEach(([x, y]) => out.push(circle(x, y, 3.2, { fill: t.bg, stroke: s.color, sw: 2 })))
    })
    labs.forEach((label, i) => {
      out.push(textEl(c.x + yAxisW + i * stepX, plotTop + plotH + 14, label, { size: 10, color: t.text2, anchor: 'middle' }))
    })
    return out.join('')
  },
}

const chartBar: ComponentDef = {
  name: 'chart-bar',
  defaults: { w: 320, h: 160, p: 12, data: '12,18,15,26,22,34', labels: '', color: 'brand', from: '' },
  intrinsic: (attrs) => {
    const hasLabels = attrs.labels !== undefined && String(attrs.labels).length > 0
    return { width: numAttr(attrs.w, 320), height: numAttr(attrs.h, 160) + (hasLabels ? 22 : 0) }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const { labels: labs, series } = chartInput(b, t as unknown as Record<string, string>, [12, 18, 15, 26, 22, 34])
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const legendH = series.length > 1 ? 18 : 0
    const legend = legendRow(series, c.x, c.y, c.w, t.text2)
    const labelSpace = labs.length > 0 ? 22 : 0
    const plotTop = c.y + legendH
    const plotH = Math.max(10, c.h - labelSpace - legendH)
    const max = seriesMax(series)
    const yAxisW = Math.min(32, Math.max(18, c.w * 0.12))
    const plotW = Math.max(10, c.w - yAxisW)
    const count = Math.max(...series.map((s) => s.values.length), 1)
    const slot = plotW / count
    // Bars in a group share the slot: one series gets the old wide bar, three get thin ones
    const groupW = Math.min(34, slot * 0.72)
    const barW = Math.max(3, Math.min(28, groupW / series.length))

    for (let i = 0; i <= 3; i++) {
      const y = plotTop + (plotH / 3) * i
      out.push(line(c.x + yAxisW, y, c.x + c.w, y, { stroke: t.border, sw: 1, dash: i === 3 ? undefined : '3 4' }))
      out.push(textEl(c.x + yAxisW - 6, y + 3, fmtTick((max / 3) * (3 - i)), { size: 10, color: t.text2, anchor: 'end' }))
    }
    if (legend) out.push(legend)

    series.forEach((s, si) => {
      s.values.forEach((v, i) => {
        const h = (v / max) * plotH
        const x = c.x + yAxisW + slot * i + (slot - groupW) / 2 + si * barW
        out.push(rect(x, plotTop + plotH - h, barW, h, { rx: Math.min(4, barW / 2), fill: s.color }))
      })
    })
    labs.forEach((label, i) => {
      out.push(textEl(c.x + yAxisW + slot * i + slot / 2, plotTop + plotH + 14, label, { size: 10, color: t.text2, anchor: 'middle' }))
    })
    return out.join('')
  },
}

const chartPie: ComponentDef = {
  name: 'chart-pie',
  defaults: { w: 200, h: 160, p: 12, data: '40,30,20,10', labels: 'A|B|C|D', from: '' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 200), height: numAttr(attrs.h, 160) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const { labels: labs, series } = chartInput(b, t as unknown as Record<string, string>, [40, 30, 20, 10])
    // A pie shows one share column: the first series is the split, the rest would need their own pie
    const data = series[0]?.values ?? []
    const palette = seriesColors(t as unknown as Record<string, string>)
    const c = contentOrigin(b)
    // The legend needs a column of its own; below ~190px there is no room for both, and an
    // unlabelled ring says less than a ring with numbers on it, so the ring wins the space
    const legendW = labs.length > 0 && c.w >= 190 ? Math.min(96, c.w * 0.42) : 0
    const boxW = c.w - legendW
    const rad = Math.max(8, Math.min(boxW, c.h) / 2 - 4)
    const cx = c.x + boxW / 2
    const cy = c.y + c.h / 2
    const total = data.reduce((a, x) => a + x, 0) || 1
    const out: string[] = []
    let angle = -Math.PI / 2
    data.forEach((v, i) => {
      const sweep = (v / total) * Math.PI * 2
      const end = angle + sweep
      const large = sweep > Math.PI ? 1 : 0
      const x1 = cx + Math.cos(angle) * rad
      const y1 = cy + Math.sin(angle) * rad
      const x2 = cx + Math.cos(end) * rad
      const y2 = cy + Math.sin(end) * rad
      out.push(
        `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${rad} ${rad} 0 ${large} 1 ${x2} ${y2} Z" fill="${palette[i % palette.length]}"/>`,
      )
      angle = end
    })
    out.push(circle(cx, cy, rad * 0.55, { fill: t.bg }))
    if (legendW > 0) {
      const rowH = Math.min(18, c.h / Math.max(labs.length, 1))
      const lx = c.x + boxW + 8
      labs.forEach((label, i) => {
        const y = cy - (labs.length * rowH) / 2 + i * rowH + rowH / 2
        out.push(circle(lx + 3, y, 3.5, { fill: palette[i % palette.length] }))
        out.push(textEl(lx + 12, y + 4, label, { size: 10, color: t.text2 }))
      })
    }
    return out.join('')
  },
}

const progress: ComponentDef = {
  name: 'progress',
  defaults: { w: 240, h: 8, rounded: 'full', value: 60, color: 'brand' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 240), height: numAttr(attrs.h, 8) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const pct = Math.max(0, Math.min(100, Number(b.style.extra.value ?? 60))) / 100
    const color = b.style.color ?? t.brand
    const out: string[] = [rect(b.x, b.y, b.width, b.height, { rx: b.height / 2, fill: t['surface-2'] })]
    if (pct > 0) out.push(rect(b.x, b.y, b.width * pct, b.height, { rx: b.height / 2, fill: color }))
    void ctx
    return out.join('')
  },
}

const avatar: ComponentDef = {
  name: 'avatar',
  defaults: { w: 40, h: 40, rounded: 'full', bg: 'brand-soft', color: 'brand' },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 40), height: numAttr(attrs.h, 40) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const label = b.text ?? ''
    if (label) {
      out.push(
        textEl(b.x + b.width / 2, b.y + b.height / 2 + b.style.fontSize * 0.36, label.slice(0, 2), {
          size: b.style.fontSize,
          weight: 600,
          color: b.style.color ?? t.brand,
          anchor: 'middle',
        }),
      )
    } else {
      const isz = Math.min(b.width, b.height) * 0.5
      out.push(
        `<g transform="translate(${b.x + (b.width - isz) / 2},${b.y + (b.height - isz) / 2})">${iconSvg('person-fill', isz, b.style.color ?? t.brand) ?? ''}</g>`,
      )
    }
    void ctx
    return out.join('')
  },
}

const badge: ComponentDef = {
  name: 'badge',
  defaults: { h: 18, p: '0 6', rounded: 'full', bg: 'danger', color: 'white', size: 'xs' },
  intrinsic: (attrs, style, _theme, content) => ({
    width: measureText(content || '0', style.fontSize, 600) + 12,
    height: numAttr(attrs.h, 18),
  }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [
      rect(b.x, b.y, b.width, b.height, { rx: b.height / 2, fill: b.style.bg ?? t.danger }),
    ]
    out.push(
      textEl(b.x + b.width / 2, b.y + b.height / 2 + b.style.fontSize * 0.36, b.text ?? '0', {
        size: b.style.fontSize,
        weight: 600,
        color: b.style.color ?? t.white,
        anchor: 'middle',
      }),
    )
    void ctx
    return out.join('')
  },
}

const TAG_TONES: Record<string, (t: Record<string, string>) => { bg: string; fg: string }> = {
  brand: (t) => ({ bg: t['brand-soft'], fg: t.brand }),
  success: (t) => ({ bg: t['success-soft'], fg: t.success }),
  warning: (t) => ({ bg: t['warning-soft'], fg: t.warning }),
  danger: (t) => ({ bg: t['danger-soft'], fg: t.danger }),
  info: (t) => ({ bg: t['surface-2'], fg: t.info }),
  neutral: (t) => ({ bg: t['surface-2'], fg: t.text2 }),
}

const tag: ComponentDef = {
  name: 'tag',
  defaults: { h: 22, p: '0 8', rounded: 'sm', size: 'xs', tone: 'neutral' },
  intrinsic: (attrs, style, _theme, content) => ({
    width: measureText(content, style.fontSize, 500) + 16,
    height: numAttr(attrs.h, 22),
  }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const tone = TAG_TONES[String(b.style.extra.tone ?? 'neutral')] ?? TAG_TONES.neutral
    const { bg, fg } = tone(t)
    const out: string[] = [rect(b.x, b.y, b.width, b.height, { rx: b.style.radius ?? 4, fill: bg })]
    out.push(
      textEl(b.x + b.width / 2, b.y + b.height / 2 + b.style.fontSize * 0.36, b.text ?? '', {
        size: b.style.fontSize,
        weight: 500,
        color: fg,
        anchor: 'middle',
      }),
    )
    void ctx
    return out.join('')
  },
}

const timeline: ComponentDef = {
  name: 'timeline',
  defaults: { p: 8, items: 'Event one|Event two|Event three' },
  // Rows are the content; the padding belongs to the intrinsic (border box) height, or the
  // engine would have to guess it back.
  intrinsic: (attrs, style) => {
    const n = labels(attrs.items, ['Event']).length
    return { width: 280, height: n * 56 + style.padding.top + style.padding.bottom }
  },
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const items = labels(b.style.extra.items, ['Event'])
    const times = labels(b.style.extra.time, [])
    const out: string[] = []
    const c = contentOrigin(b)
    const rowH = c.h / items.length
    const lineX = c.x + 7
    // The spine ends at the last dot. Running it to the box edge leaves a dead line hanging below
    // the final stop, which reads as a missing item.
    const lastY = c.y + (items.length - 1) * rowH + 10
    out.push(line(lineX, c.y + 8, lineX, lastY, { stroke: t.border, sw: 2 }))
    items.forEach((label, i) => {
      const y = c.y + i * rowH
      const on = i === 0
      out.push(circle(lineX, y + 10, on ? 6 : 4, { fill: on ? t.brand : t['border-2'] }))
      out.push(textEl(c.x + 24, y + 8, label, { size: b.style.fontSize, weight: on ? 600 : 400, color: t.text }))
      out.push(textEl(c.x + 24, y + 26, times[i] ?? '', { size: 11, color: t.text2 }))
    })
    void ctx
    return out.join('')
  },
}

const calendar: ComponentDef = {
  name: 'calendar',
  defaults: { w: 280, h: 260, p: 12, bg: 'bg', rounded: 'lg', days: 31 },
  intrinsic: (attrs) => ({ width: numAttr(attrs.w, 280), height: numAttr(attrs.h, 260) }),
  render: (b, ctx) => {
    const t = ctx.theme.tokens
    const out: string[] = [drawChrome(b)]
    const c = contentOrigin(b)
    const weeks = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const cellW = c.w / 7
    weeks.forEach((w, i) => {
      out.push(textEl(c.x + cellW * (i + 0.5), c.y + 12, w, { size: 11, color: t.text2, anchor: 'middle' }))
    })
    const today = Number(b.style.extra.today ?? 15)
    // Months differ in length: 30-day months must not show a 31st, which is why the count is an attr
    const days = Number(b.style.extra.days ?? 31)
    // Draw as many whole weeks as the box can hold. A fixed 35 cells silently dropped the 29th-31st
    // of every longer month: the calendar looked complete while losing three days.
    const rows = Math.max(5, Math.floor((c.h - 24) / 30))
    for (let i = 0; i < rows * 7; i++) {
      const col = i % 7
      const row = Math.floor(i / 7)
      const day = i - 6
      const x = c.x + cellW * col
      const y = c.y + 24 + row * 30
      if (day < 1 || day > days) continue
      if (day === today) {
        out.push(circle(x + cellW / 2, y + 10, 12, { fill: t.brand }))
        out.push(textEl(x + cellW / 2, y + 14, String(day), { size: 11, weight: 600, color: t.white, anchor: 'middle' }))
      } else {
        out.push(textEl(x + cellW / 2, y + 14, String(day), { size: 11, color: t.text, anchor: 'middle' }))
      }
    }
    void ctx
    return out.join('')
  },
}

export const DATA_COMPONENTS: ComponentDef[] = [
  card,
  stat,
  list,
  table,
  chartLine,
  chartBar,
  chartPie,
  progress,
  avatar,
  badge,
  tag,
  timeline,
  calendar,
]

export { esc, drawLines }
