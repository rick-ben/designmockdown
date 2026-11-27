import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { renderSvg } from '../src/render/svg.ts'
import { PIN_POSITIONS } from '../src/layout/types.ts'

function layout(source: string) {
  const page = parse(source, 'pin.test.dm')
  const r = resolve(page)
  return { root: layoutPage(r.page, r.theme, r.canvas), theme: r.theme, canvas: r.canvas, page }
}

const HEAD = `---
width: 400
height: 400
---
@page P
`

/** A 400x200 card with 16px padding, so the content box is 368x168 */
const CARD = `${HEAD}@box {w=full, h=200, bg=surface, p=16}
  @text 内容
`

function pinned(pin: string, offset?: number) {
  const off = offset === undefined ? '' : `, offset=${offset}`
  return layout(`${CARD}  @box {pin=${pin}${off}}\n    @text X {size=sm}`).root.children[0].children[1]
}

test('pin=top-right sits at the top-right of the content box', () => {
  const b = pinned('top-right', 8)
  // content box is 368 wide starting at x=16; the badge is 22 wide
  assert.equal(b.x, 368 - b.width - 8)
  assert.equal(b.y, 8)
})

test('pin=bottom-right sits at the bottom-right of the content box', () => {
  const b = pinned('bottom-right', 12)
  assert.equal(b.x, 368 - b.width - 12)
  // content box is 168 tall
  assert.equal(b.y, 168 - b.height - 12)
})

test('pin=top-left sits at the top-left', () => {
  const b = pinned('top-left', 8)
  assert.equal(b.x, 8)
  assert.equal(b.y, 8)
})

test('pin=bottom-left sits at the bottom-left', () => {
  const b = pinned('bottom-left', 8)
  assert.equal(b.x, 8)
  assert.equal(b.y, 168 - b.height - 8)
})

test('pin=center centres on both axes', () => {
  const b = pinned('center')
  assert.equal(b.x, (368 - b.width) / 2)
  assert.equal(b.y, (168 - b.height) / 2)
})

test('a bare top pins the vertical axis and centres the horizontal', () => {
  const b = pinned('top', 8)
  assert.equal(b.y, 8)
  assert.equal(b.x, (368 - b.width) / 2)
})

test('a bare right pins the horizontal axis and centres the vertical', () => {
  const b = pinned('right', 8)
  assert.equal(b.x, 368 - b.width - 8)
  assert.equal(b.y, (168 - b.height) / 2)
})

test('offset defaults to zero', () => {
  const b = pinned('top-left')
  assert.equal(b.x, 0)
  assert.equal(b.y, 0)
})

test('a pinned child leaves the flow', () => {
  // It must not push the flow content down, or the card would grow
  const plain = layout(CARD).root.children[0]
  const withPin = layout(`${CARD}  @box {pin=top-right}\n    @text X {size=sm}`).root.children[0]
  assert.equal(withPin.height, plain.height)
  assert.equal(withPin.children[0].y, plain.children[0].y, 'the flow child must not move')
})

test('a pinned child is painted after the flow', () => {
  // The renderer walks children in order, so a pinned badge must come last to land on top
  const { root } = layout(`${CARD}  @box {pin=top-right}\n    @text X {size=sm}`)
  const kids = root.children[0].children
  assert.equal(kids[kids.length - 1].style.pin, 'top-right')
})

test('pin survives the parent being resized', () => {
  // The whole point: a bottom-pinned child stays at the bottom when the card grows
  const small = layout(`${HEAD}@box {w=full, h=200, p=16}\n  @text c\n  @box {pin=bottom-right, offset=12}\n    @text X {size=sm}`).root.children[0]
  const big = layout(`${HEAD}@box {w=full, h=400, p=16}\n  @text c\n  @box {pin=bottom-right, offset=12}\n    @text X {size=sm}`).root.children[0]
  const sb = small.children[1]
  const bb = big.children[1]
  assert.equal(sb.y, 200 - 32 - sb.height - 12)
  assert.equal(bb.y, 400 - 32 - bb.height - 12)
  assert.ok(bb.y > sb.y, 'the badge must move down with the bottom edge')
})

test('pin works inside a row parent', () => {
  const { root } = layout(`${HEAD}@row {w=full, h=120, p=16}\n  @text a\n  @box {pin=bottom-right, offset=8}\n    @text X {size=sm}`)
  const row = root.children[0]
  const badge = row.children[row.children.length - 1]
  assert.equal(badge.x, 368 - badge.width - 8)
  assert.equal(badge.y, 120 - 32 - badge.height - 8)
})

test('pin works inside a grid parent', () => {
  const { root } = layout(`${HEAD}@grid {cols=2, w=full, h=200, p=16, gap=8}\n  @text a\n  @text b\n  @box {pin=top-right, offset=8}\n    @text X {size=sm}`)
  const grid = root.children[0]
  const badge = grid.children[grid.children.length - 1]
  assert.equal(badge.x, 368 - badge.width - 8)
  assert.equal(badge.y, 8)
})

test('an invalid pin position is rejected', () => {
  assert.throws(() => layout(`${CARD}  @box {pin=middle}\n    @text X`), /invalid pin position/)
})

test('every documented pin position is accepted', () => {
  for (const p of PIN_POSITIONS) {
    const b = pinned(p, 4)
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), `${p} must produce finite coordinates`)
  }
})

test('pin implies absolute positioning', () => {
  const b = pinned('top-right')
  assert.equal(b.style.position, 'abs')
})

test('a pinned child renders through the SVG backend', () => {
  const src = `${CARD}  @box {pin=top-right, offset=8}\n    @text 角标 {size=xs}`
  const { theme, canvas, page } = layout(src)
  const svg = renderSvg(page, theme, canvas)
  assert.ok(svg.includes('角标'), 'the pinned badge must be drawn')
  // The badge must be inside a translate group at its pinned position, not at (0,0)
  assert.ok(/translate\(338,8\)/.test(svg), `expected a group at the pinned position, got: ${svg.match(/translate\([\d.]+,[\d.]+\)/g)?.slice(-2).join(' ')}`)
})

test('pin output is deterministic', () => {
  const src = `${CARD}  @box {pin=bottom-right, offset=12}\n    @text X {size=sm}`
  const a = layout(src)
  const b = layout(src)
  assert.equal(
    renderSvg(a.page, a.theme, a.canvas),
    renderSvg(b.page, b.theme, b.canvas),
  )
})

test('a page without pin is unaffected', () => {
  const { root } = layout(`${HEAD}@text plain`)
  assert.equal(root.children.length, 1)
  assert.equal(root.children[0].style.pin, undefined)
})
