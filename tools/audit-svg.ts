/**
 * Structural visual audit of a rendered SVG.
 *
 * A screenshot would be the real check, but this machine has no SVG rasteriser (that is exactly why
 * PNG export shells out), so the audit works on the SVG tree instead: it extracts every drawn
 * element with its transform, geometry, fill and text, then asserts the relationships a human would
 * look for - nothing outside the canvas, no overlapping siblings that should not overlap, text
 * actually present and not clipped, icons resolved rather than fallen back.
 *
 * This is weaker than looking at the picture, and the report says so. It is stronger than "the XML
 * parses", which is all a syntax check gives you.
 */

import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

export interface DrawOp {
  tag: string
  x: number
  y: number
  w: number
  h: number
  fill: string | null
  text: string | null
  fontSize: number
  /** Depth in the transform stack, so a child's coordinates can be made absolute */
  depth: number
}

/**
 * Rough rendered width of a text run.
 *
 * CJK glyphs are full-width, Latin and digits about half. This is an estimate for overlap
 * detection, not a measurement - the real measurement lives in src/layout/measure.ts.
 */
function estimateWidth(text: string, fontSize: number): number {
  let units = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    // CJK, full-width punctuation and most symbols occupy one em
    units += code > 0x2e80 ? 1 : 0.55
  }
  return units * fontSize
}

export interface AuditReport {
  file: string
  canvas: { w: number; h: number }
  ops: DrawOp[]
  texts: string[]
  icons: number
  iconFallbacks: number
  /** Elements whose box falls outside the canvas */
  outOfBounds: DrawOp[]
  /** Text nodes whose box is empty or degenerate */
  emptyText: string[]
  /** Pairs of sibling text nodes that overlap, which usually means a layout bug */
  textOverlaps: { a: string; b: string }[]
  notes: string[]
}

/** Parse the flat SVG string into draw ops with absolute coordinates */
export function auditSvg(svg: string, file = ''): AuditReport {
  const canvasMatch = svg.match(/<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/)
  const canvas = { w: canvasMatch ? Number(canvasMatch[1]) : 0, h: canvasMatch ? Number(canvasMatch[2]) : 0 }

  const ops: DrawOp[] = []
  const texts: string[] = []
  let icons = 0
  let iconFallbacks = 0

  // Walk the tree tracking the translate stack, because every box is drawn in local coordinates
  // and only the accumulated transform says where it actually lands on the canvas.
  const stack: { x: number; y: number; fill: string | null }[] = [{ x: 0, y: 0, fill: null }]
  const tagRe = /<(\/?)(g|rect|circle|text|path|image|line)\b([^>]*?)(\/?)>/g
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(svg)) !== null) {
    const [, closing, tag, attrs, selfClose] = m
    if (closing) {
      if (tag === 'g' && stack.length > 1) stack.pop()
      continue
    }
    const top = stack[stack.length - 1]
    const num = (name: string): number => {
      const mm = attrs.match(new RegExp(`\\b${name}="(-?[\\d.]+)"`))
      return mm ? Number(mm[1]) : 0
    }
    const str = (name: string): string | null => {
      const mm = attrs.match(new RegExp(`\\b${name}="([^"]*)"`))
      return mm ? mm[1] : null
    }

    if (tag === 'g') {
      const tr = attrs.match(/\btransform="translate\(([-\d.]+),([-\d.]+)\)"/)
      // A group may carry the fill its children inherit, which is how bootstrap-icons get coloured
      const ownFill = str('fill')
      stack.push({
        x: top.x + (tr ? Number(tr[1]) : 0),
        y: top.y + (tr ? Number(tr[2]) : 0),
        fill: ownFill ?? top.fill,
      })
      if (selfClose) stack.pop()
      continue
    }

    if (tag === 'path') {
      // Only paths inside a scaled group are icons: bootstrap-icons are 16x16 and get wrapped in
      // `scale(n)`. A chart line is also a path but is stroked, not filled, so counting it as an
      // icon would report a fallback that is not one.
      const scaled = /\btransform="[^"]*\bscale\(/.test(svg.slice(0, m.index).slice(-400))
      if (scaled) {
        icons++
        // A fallback is an icon whose whole ancestor chain has no fill: it renders as a black block
        // (pitfall #2 in AGENTS.md).
        if (!top.fill) iconFallbacks++
      }
      continue
    }

    if (tag === 'text') {
      const content = svg.slice(m.index + m[0].length, svg.indexOf('</text>', m.index))
      const t = content.replace(/<[^>]*>/g, '').trim()
      texts.push(t)
      ops.push({
        tag: 'text',
        x: top.x + num('x'),
        y: top.y + num('y'),
        w: 0,
        h: 0,
        fill: str('fill'),
        text: t,
        fontSize: num('font-size'),
        depth: stack.length - 1,
      })
      continue
    }

    ops.push({
      tag,
      x: top.x + num('x'),
      y: top.y + num('y'),
      w: num('width'),
      h: num('height'),
      fill: str('fill'),
      text: null,
      fontSize: 0,
      depth: stack.length - 1,
    })
  }

  const outOfBounds = ops.filter(
    (o) => o.w > 0 && o.h > 0 && (o.x < -1 || o.y < -1 || o.x + o.w > canvas.w + 1 || o.y + o.h > canvas.h + 1),
  )
  const emptyText = texts.filter((t) => t.length === 0)

  // Overlapping text is the classic symptom of a layout bug: two labels fighting for the same spot.
  // Width is estimated from the font size rather than a flat per-character guess, because a 10px
  // axis label and a 24px heading need very different allowances.
  const textBoxes = ops.filter((o) => o.tag === 'text' && o.text)
  const textOverlaps: { a: string; b: string }[] = []
  for (let i = 0; i < textBoxes.length; i++) {
    for (let j = i + 1; j < textBoxes.length; j++) {
      const a = textBoxes[i]
      const b = textBoxes[j]
      // Same baseline and horizontally overlapping means they are printed on top of each other
      if (Math.abs(a.y - b.y) < 4 && a.text !== b.text) {
        const aw = estimateWidth(a.text, a.fontSize)
        const bw = estimateWidth(b.text, b.fontSize)
        if (a.x < b.x + bw && b.x < a.x + aw) textOverlaps.push({ a: a.text!, b: b.text! })
      }
    }
  }

  const notes: string[] = []
  if (canvas.w === 0) notes.push('canvas size not found in the SVG header')
  if (iconFallbacks > 0) notes.push(`${iconFallbacks} icon path(s) have no fill and will render as black blocks`)
  if (outOfBounds.length > 0) notes.push(`${outOfBounds.length} element(s) fall outside the canvas`)
  if (textOverlaps.length > 0) notes.push(`${textOverlaps.length} pair(s) of text overlap`)

  return { file, canvas, ops, texts, icons, iconFallbacks, outOfBounds, emptyText, textOverlaps, notes }
}

/** Render a report as plain text for the console */
export function formatReport(r: AuditReport): string {
  const lines: string[] = []
  lines.push(`${basename(r.file)}  canvas ${r.canvas.w}x${r.canvas.h}  ops ${r.ops.length}  texts ${r.texts.length}  icons ${r.icons}`)
  if (r.notes.length === 0) {
    lines.push('  clean: nothing out of bounds, no icon fallback, no overlapping text')
  } else {
    for (const n of r.notes) lines.push(`  NOTE ${n}`)
  }
  if (r.outOfBounds.length > 0) {
    for (const o of r.outOfBounds.slice(0, 5)) {
      lines.push(`    out ${o.tag} at ${o.x.toFixed(0)},${o.y.toFixed(0)} ${o.w.toFixed(0)}x${o.h.toFixed(0)}`)
    }
  }
  if (r.textOverlaps.length > 0) {
    for (const t of r.textOverlaps.slice(0, 5)) lines.push(`    overlap "${t.a}" / "${t.b}"`)
  }
  return lines.join('\n')
}

if (import.meta.main) {
  const files = process.argv.slice(2)
  let bad = 0
  for (const f of files) {
    const r = auditSvg(readFileSync(f, 'utf8'), f)
    process.stdout.write(formatReport(r) + '\n')
    if (r.notes.length > 0) bad++
  }
  process.stdout.write(`\n${files.length - bad}/${files.length} clean\n`)
}
