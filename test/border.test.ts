/**
 * `border` / `bw` are documented as universal style attributes, so they have to work on the
 * components that paint their own chrome too.
 *
 * `@icon-button` (and `@button`'s ghost variant) draw a hairline from their palette and never read
 * `style.borderColor`, which made `border=none` silently useless.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'

const HEAD = '---\nwidth: 400\nheight: 200\n---\n\n@page P\n\n'

function svg(body: string): string {
  const page = parse(HEAD + body, 'border.test.dm')
  const { theme, canvas } = resolve(page)
  return renderSvg(page, theme, canvas)
}

/** First stroked rect in the output, if any */
function stroke(out: string): { color: string; width: number } | undefined {
  const m = /<rect[^>]*stroke="([^"]*)"[^>]*>/.exec(out)
  if (!m) return undefined
  const w = /stroke-width="([^"]*)"/.exec(m[0])
  return { color: m[1], width: w ? Number(w[1]) : 1 }
}

test('@icon-button keeps its ghost hairline by default', () => {
  const s = stroke(svg('@icon-button'))
  assert.ok(s, 'ghost icon-button must have a stroke')
  assert.equal(s.width, 1)
})

test('border=none cancels the built-in hairline', () => {
  assert.equal(stroke(svg('@icon-button {border=none}')), undefined)
})

test('border=<token> overrides the palette colour at 1px', () => {
  const s = stroke(svg('@icon-button {border=brand}'))
  assert.ok(s)
  assert.equal(s.color, '#4F6EF7')
  assert.equal(s.width, 1)
})

test('bw= changes the thickness without touching the colour', () => {
  const s = stroke(svg('@icon-button {bw=3}'))
  assert.ok(s)
  assert.equal(s.width, 3)
  assert.equal(s.color, '#E5E7EB', 'no border= means the palette colour stays')
})

test('bw=0 is the same as no border', () => {
  assert.equal(stroke(svg('@icon-button {bw=0}')), undefined)
})

test('@button ghost follows the same rules', () => {
  assert.ok(stroke(svg('@button 按钮 {variant=ghost}')))
  assert.equal(stroke(svg('@button 按钮 {variant=ghost, border=none}')), undefined)
})

test('a variant without a hairline stays clean', () => {
  assert.equal(stroke(svg('@icon-button {variant=primary}')), undefined)
})

test('@card has no border: its old default advertised one that never rendered', () => {
  assert.equal(stroke(svg('@card 卡片')), undefined)
  // …but an explicit pair still works, which is what the docs now say to write
  assert.ok(stroke(svg('@card 卡片 {border=brand, bw=1}')))
})
