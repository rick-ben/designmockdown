import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { renderSvg } from '../src/render/svg.ts'

const HEAD = '---\nwidth: 300\nheight: 400\n---\n\n@page P\n\n'

function tree(source: string) {
  const page = parse(source, 'sizing.test.dm')
  const { theme, canvas } = resolve(page)
  return { page, theme, canvas, root: layoutPage(page, theme, canvas) }
}

test('justify=center measures the box own height, not the parent availHeight', () => {
  // Explicit heights are stamped on after arranging, so justify used to see zero free space and
  // left children at the top: a 56px logo holding a 28px icon kept the icon on the upper edge.
  const { root } = tree(`${HEAD}@box {w=56, h=56, justify=center, align=center}\n  @icon {name=star, size=28}`)
  const box = root.children[0]
  assert.equal(box.height, 56)
  assert.equal(box.children[0].y, 14, 'a 28px child in a 56px box must sit 14px down')
})

test('align=center in a row respects the row explicit height', () => {
  // Same class of bug on the cross axis: align was measured against the tallest child, which is the
  // row's flow height, so an 80px bar left its contents hugging the top edge.
  const { root } = tree(`${HEAD}@row {h=80, align=center}\n  @badge 12`)
  const row = root.children[0]
  const badge = row.children[0]
  assert.equal(row.height, 80)
  assert.equal(badge.y, (80 - badge.height) / 2)
})

test('rounded=full pins to the short side so wide boxes render as pills, not ellipses', () => {
  // The token is a 9999 sentinel. SVG clamps rx to width/2 and ry to height/2 independently, so a
  // 200x40 field came out as an ellipse with pointed ends instead of a capsule.
  const { page, theme, canvas } = tree(`${HEAD}@box {w=200, h=40, rounded=full, bg=brand}`)
  const svg = renderSvg(page, theme, canvas)
  assert.ok(svg.includes('width="200" height="40" rx="20"'), `expected a 20px radius in: ${svg.slice(0, 300)}`)
})
