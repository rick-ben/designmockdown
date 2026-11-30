/**
 * Row width distribution: flex, percentages and full-width items must never overflow the row.
 *
 * Two bugs are pinned here. `w=full` was an intrinsic of "one whole row", so any sibling pushed
 * the row past the canvas and `flex` could never act. And `w=50%` was applied twice inside a row
 * (once to compute the basis, once inside toBox), so a half-width box came out a quarter wide.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import type { LayoutBox } from '../src/layout/types.ts'

const HEAD = '---\nwidth: 300\nheight: 400\n---\n\n@page P\n\n'

function row(source: string): LayoutBox {
  const page = parse(HEAD + source, 'row-width.test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas).children[0]
}

function near(actual: number, expected: number, label: string): void {
  assert.ok(Math.abs(actual - expected) < 0.6, `${label}: expected ${expected}, got ${actual}`)
}

/** Every child must stay inside the row's content box. */
function assertNoOverflow(b: LayoutBox): void {
  const limit = b.width - b.style.padding.right
  for (const [i, c] of b.children.entries()) {
    assert.ok(
      c.x + c.width <= limit + 0.01,
      `child[${i}] ends at ${c.x + c.width} but the row content box ends at ${limit}`,
    )
  }
}

test('w=full plus flex=1 behaves exactly like flex=1 (flex wins)', () => {
  const withFull = row('@row {gap=4}\n  @box {w=full, flex=1, h=40}\n  @box {w=full, flex=1, h=40}\n  @box {w=full, flex=1, h=40}')
  const plain = row('@row {gap=4}\n  @box {flex=1, h=40}\n  @box {flex=1, h=40}\n  @box {flex=1, h=40}')
  near(withFull.children[0].width, (300 - 8) / 3, 'w=full + flex')
  for (const [i, c] of withFull.children.entries()) {
    near(c.width, plain.children[i].width, `child[${i}] vs the flex-only row`)
  }
  assertNoOverflow(withFull)
})

test('two w=full siblings shrink instead of leaving the canvas', () => {
  const b = row('@row {gap=4}\n  @box {w=full, h=40}\n  @box {w=full, h=40}')
  near(b.children[0].width, (300 - 4) / 2, 'first')
  near(b.children[1].width, (300 - 4) / 2, 'second')
  assertNoOverflow(b)
})

test('w=100% is the same keyword as full', () => {
  const b = row('@row {gap=8}\n  @box {w=100%, flex=1, h=40}\n  @box {w=100%, flex=1, h=40}')
  near(b.children[0].width, (300 - 8) / 2, 'first')
  assertNoOverflow(b)
})

test('w=50% is half the row, not a quarter', () => {
  const b = row('@row\n  @box {w=50%, h=40}')
  near(b.children[0].width, 150, 'single half-width box')
})

test('two w=50% boxes shrink by the gap instead of overflowing', () => {
  const b = row('@row {gap=8}\n  @box {w=50%, h=40}\n  @box {w=50%, h=40}')
  near(b.children[0].width, (300 - 8) / 2, 'first')
  assertNoOverflow(b)
})

test('flex weights still split the row', () => {
  const b = row('@row {gap=8}\n  @box {flex=2, h=40}\n  @box {flex=1, h=40}')
  near(b.children[0].width, ((300 - 8) * 2) / 3, 'flex=2')
  near(b.children[1].width, (300 - 8) / 3, 'flex=1')
})

test('a wrapping row keeps three full+flex boxes on one line', () => {
  const b = row('@row {gap=4, wrap}\n  @box {w=full, flex=1, h=40}\n  @box {w=full, flex=1, h=40}\n  @box {w=full, flex=1, h=40}')
  near(b.children[0].width, (300 - 8) / 3, 'first')
  near(b.children[2].y, b.children[0].y, 'nothing wrapped to a second line')
  assertNoOverflow(b)
})
