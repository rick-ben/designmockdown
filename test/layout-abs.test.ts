import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { renderSvg } from '../src/render/svg.ts'
import type { LayoutBox } from '../src/layout/types.ts'

function root(source: string): LayoutBox {
  const page = parse(source, 'abs.test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas)
}

const HEAD = '---\nwidth: 300\nheight: 400\n---\n\n@page P\n\n'

test('an absolutely positioned child leaves the flow', () => {
  // Regression: position=abs/x/y were parsed into Style but never read by any arrange function,
  // so writing them had no effect at all
  const box = root(`${HEAD}@box {gap=8}\n  @text Flow one\n  @text Flow two\n  @badge 99 {position=abs, x=10, y=20}`).children[0]
  const lineHeight = Math.round(14 * 1.6)
  assert.equal(box.height, lineHeight * 2 + 8, 'the abs child must not add flow height')
  assert.equal(box.children.length, 3, 'the abs child must stay in children or the renderer cannot see it')
})

test('x and y position an abs child relative to the parent content origin', () => {
  const box = root(`${HEAD}@box {p=20}\n  @text Flow\n  @badge 99 {position=abs, x=10, y=20}`).children[0]
  const badge = box.children.find((c) => c.kind === 'badge')
  assert.ok(badge)
  assert.equal(badge.x, 20 + 10)
  assert.equal(badge.y, 20 + 20)
})

test('z decides paint order so a higher z lands on top', () => {
  const box = root(
    `${HEAD}@box\n  @badge A {position=abs, x=0, y=0, z=1}\n  @badge B {position=abs, x=0, y=0, z=2}`,
  ).children[0]
  assert.deepEqual(
    box.children.map((c) => c.text),
    ['A', 'B'],
    'abs children are appended after the flow and sorted by z ascending',
  )
})

test('abs children are painted after flow children in the SVG', () => {
  const svg = renderSvg(
    parse(`${HEAD}@box\n  @text Flow\n  @badge 9 {position=abs, x=0, y=0}`, 'abs.test.dm'),
    resolve(parse(`${HEAD}@box\n  @text Flow\n  @badge 9 {position=abs, x=0, y=0}`, 'abs.test.dm')).theme,
    { width: 300, height: 400 },
  )
  assert.ok(svg.indexOf('Flow') < svg.lastIndexOf('9'), 'the flow text must be emitted before the abs badge')
})

test('an abs child inside a row does not consume row width', () => {
  const row = root(`${HEAD}@row {gap=8, w=200}\n  @button A\n  @button B\n  @badge 9 {position=abs, x=4, y=4}`).children[0]
  assert.equal(row.children.length, 3)
  const badge = row.children[2]
  assert.equal(badge.x, 4)
  assert.equal(badge.y, 4)
  // A and B keep their natural widths and sit next to each other
  assert.ok(row.children[0].x < row.children[1].x, 'flow children must still be laid out horizontally')
})
