import assert from 'node:assert/strict'
import { test } from 'node:test'
import { measureSpacing, padShorthand } from '../app/src/spacing.ts'

const parent = { x: 0, y: 0, w: 300, h: 400 }
const content = { x: 0, y: 0, w: 300, h: 400 }
const rect = { x: 20, y: 30, w: 100, h: 40 }

test('every side that has room gets a distance, measured to the parent content box', () => {
  const out = measureSpacing({
    rect,
    content,
    parentRect: parent,
    padding: [0, 0, 0, 0],
    siblings: [],
    ownLine: 1,
    axis: 'y',
  })
  const values = out.map((m) => m.value).sort((a, b) => a - b)
  assert.deepEqual(values, [20, 30, 180, 330])
  // The top distance is a horizontal line sitting in the middle of the gap
  const top = out.find((m) => m.kind === 'edge' && m.value === 30)!
  assert.equal(top.axis, 'x')
  assert.equal(top.y, 15)
  assert.equal(top.w, 100)
  assert.equal(top.h, 1)
})

test('a side that touches the content box reports nothing', () => {
  const flush = { x: 0, y: 0, w: 300, h: 40 }
  const out = measureSpacing({
    rect: flush,
    content,
    parentRect: parent,
    padding: [0, 0, 0, 0],
    siblings: [],
    ownLine: 1,
    axis: 'y',
  })
  // Only "bottom" is left over
  assert.deepEqual(out.map((m) => m.value), [360])
})

test('sub-pixel leftovers are rounding noise, not spacing', () => {
  const out = measureSpacing({
    rect: { x: 0.3, y: 0, w: 299.4, h: 400 },
    content,
    parentRect: parent,
    padding: [0, 0, 0, 0],
    siblings: [],
    ownLine: 1,
    axis: 'y',
  })
  assert.deepEqual(out, [])
})

test('padding is one chip in the top-left band, written as a CSS shorthand', () => {
  const out = measureSpacing({
    rect: { ...rect, y: 76 },
    content: { x: 16, y: 16, w: 268, h: 368 },
    parentRect: parent,
    padding: [16, 16, 16, 16],
    siblings: [],
    ownLine: 1,
    axis: 'y',
  })
  const pads = out.filter((m) => m.kind === 'padding')
  assert.equal(pads.length, 1)
  assert.equal(pads[0].text, '16')
  // Inside the content box (x=16) so a chip near the border cannot be clipped by the page edge
  assert.deepEqual([pads[0].cx, pads[0].cy], [44, 8])
})

test('a non-uniform padding reads as the shorthand the source uses', () => {
  assert.equal(padShorthand([0, 0, 0, 0]), '')
  assert.equal(padShorthand([20, 20, 20, 20]), '20')
  assert.equal(padShorthand([64, 24, 64, 24]), '64 24')
  assert.equal(padShorthand([64, 24, 0, 24]), '64 24 0 24')
})

test('the nearest neighbour on each side of a column gets the gap', () => {
  const siblings = [
    { line: 1, rect: { x: 0, y: 0, w: 300, h: 20 } },
    { line: 2, rect },
    { line: 3, rect: { x: 0, y: 90, w: 300, h: 30 } },
    // Further away: must not be reported
    { line: 4, rect: { x: 0, y: 200, w: 300, h: 30 } },
  ]
  const out = measureSpacing({
    rect,
    content,
    parentRect: parent,
    padding: [0, 0, 0, 0],
    siblings,
    ownLine: 2,
    axis: 'y',
  })
  const gaps = out.filter((m) => m.kind === 'sibling')
  assert.deepEqual(gaps.map((g) => g.value).sort((a, b) => a - b), [10, 20])
  const after = gaps.find((g) => g.value === 20)!
  assert.equal(after.axis, 'x')
  // 70 is the element's bottom edge; the gap runs from there to 90
  assert.equal(after.y, 80)
})

test('a row parent measures horizontally, and the gap line is vertical', () => {
  const left = { x: 0, y: 0, w: 40, h: 100 }
  const right = { x: 60, y: 0, w: 40, h: 100 }
  const out = measureSpacing({
    rect: right,
    content: { x: 0, y: 0, w: 200, h: 100 },
    parentRect: { x: 0, y: 0, w: 200, h: 100 },
    padding: [0, 0, 0, 0],
    siblings: [
      { line: 1, rect: left },
      { line: 2, rect: right },
    ],
    ownLine: 2,
    axis: 'x',
  })
  const gap = out.find((m) => m.kind === 'sibling')!
  assert.equal(gap.value, 20)
  assert.equal(gap.axis, 'y')
  assert.equal(gap.x, 50)
  assert.equal(gap.h, 100)
})