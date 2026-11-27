import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import type { LayoutBox } from '../src/layout/types.ts'

function grid(source: string): LayoutBox {
  const page = parse(source, 'span.test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas).children[0]
}

const HEAD = '---\nwidth: 400\nheight: 400\n---\n\n@page P\n\n'

test('col=span N makes a child occupy N consecutive cells', () => {
  // Regression: col=span was not parsed at all, so a spanning child silently took one cell
  const g = grid(`${HEAD}@grid {cols=3, gap=10, w=320}\n  @text A {span=2}\n  @text B\n  @text C\n  @text D`)
  const [a, b, c, d] = g.children
  const cell = (320 - 10 * 2) / 3
  assert.equal(a.width, cell * 2 + 10, 'a span-2 child is two cells plus the gap between them')
  assert.equal(a.x, 0)
  // Cell 2 starts after two cells and the two gaps between them
  assert.equal(b.x, cell * 2 + 10 * 2, 'the next child starts in the third cell')
  assert.equal(c.x, 0, 'the second row restarts at the first cell')
  assert.equal(d.x, cell + 10)
})

test('a span that does not fit wraps to the next row', () => {
  const g = grid(`${HEAD}@grid {cols=3, gap=10, w=320}\n  @text A {span=2}\n  @text B {span=2}\n  @text C`)
  const [a, b, c] = g.children
  assert.equal(a.x, 0)
  assert.ok(b.y > a.y, 'span 2 cannot fit in the single remaining cell, so it wraps')
  assert.equal(b.x, 0)
  // Row 2 is B (cols 0-1) then C (col 2)
  assert.equal(c.x, ((320 - 20) / 3 + 10) * 2)
})

test('a span larger than the column count is clamped', () => {
  const g = grid(`${HEAD}@grid {cols=2, gap=10, w=220}\n  @text A {span=9}`)
  assert.equal(g.children[0].width, 220, 'span is clamped to the column count, never overflowing the grid')
})

test('order reorders grid cells without touching the source order of the rest', () => {
  const g = grid(`${HEAD}@grid {cols=3, gap=10, w=320}\n  @text A {order=2}\n  @text B {order=0}\n  @text C`)
  assert.deepEqual(
    g.children.map((c) => c.text),
    ['B', 'C', 'A'],
    'items without order keep their relative source position',
  )
})

test('a grid without spans lays out exactly as before', () => {
  const g = grid(`${HEAD}@grid {cols=2, gap=12, w=200}\n  @text A\n  @text B\n  @text C`)
  const cell = (200 - 12) / 2
  assert.equal(g.children[0].x, 0)
  assert.equal(g.children[1].x, cell + 12)
  assert.equal(g.children[2].x, 0)
  assert.ok(g.children[2].y > g.children[0].y)
})
