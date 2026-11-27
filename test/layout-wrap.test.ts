import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import type { LayoutBox } from '../src/layout/types.ts'

function row(source: string): LayoutBox {
  const page = parse(source, 'wrap.test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas).children[0]
}

const HEAD = '---\nwidth: 300\nheight: 400\n---\n\n@page P\n\n'

test('wrap breaks a row that exceeds the container width', () => {
  // Regression: wrap was parsed into Style but arrangeRow had no line-breaking logic at all
  const r = row(`${HEAD}@row {wrap, gap=8, w=100}\n  @button A\n  @button B\n  @button C`)
  assert.equal(r.children.length, 3)
  const ys = new Set(r.children.map((c) => c.y))
  assert.equal(ys.size, 2, 'three 40px buttons in a 100px row must produce two lines')
})

test('a wrapped row is as tall as the sum of its lines', () => {
  const r = row(`${HEAD}@row {wrap, gap=8, w=100}\n  @button A\n  @button B\n  @button C`)
  const lineHeight = 40
  assert.equal(r.height, lineHeight * 2 + 8, 'height must be line1 + gap + line2, not the tallest child times rows')
})

test('justifyContent applies per line, not to the whole container', () => {
  const r = row(`${HEAD}@row {wrap, justify=center, gap=8, w=100}\n  @button A\n  @button B\n  @button C`)
  const [a, b, c] = r.children
  // Line 1 holds A+B (88px used, 12px free) -> starts at 6
  assert.equal(a.x, 6)
  assert.equal(b.x, 6 + 40 + 8)
  // Line 2 holds C alone (40px used, 60px free) -> starts at 30
  assert.equal(c.x, 30)
  assert.ok(c.y > a.y, 'C must be on the second line')
})

test('without wrap the row stays on one line', () => {
  const r = row(`${HEAD}@row {gap=8, w=100}\n  @button A\n  @button B\n  @button C`)
  assert.equal(new Set(r.children.map((c) => c.y)).size, 1, 'no wrap means a single line even when it overflows')
})

test('flex growers share the leftover space of their own line', () => {
  const r = row(`${HEAD}@row {wrap, gap=8, w=100}\n  @button A {flex=1}\n  @button B {flex=1}\n  @button C`)
  const [a, b, c] = r.children
  // Line 1: A and B grow to fill 100px -> 46px each
  assert.equal(a.width, 46)
  assert.equal(b.width, 46)
  // Line 2: C is alone with no grow, so it keeps its intrinsic width
  assert.equal(c.width, 40)
})
