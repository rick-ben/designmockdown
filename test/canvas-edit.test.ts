import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cornerInward,
  insetRect,
  insertionGuide,
  nextRadius,
  outsetRect,
  parseInset,
  resizeRect,
  snapRect,
  stackAxis,
  type Rect,
} from '../app/src/edit.ts'

const box = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h })

test('parseInset resolves the 1-4 value shorthand', () => {
  assert.deepEqual(parseInset(undefined), [0, 0, 0, 0])
  assert.deepEqual(parseInset('16'), [16, 16, 16, 16])
  assert.deepEqual(parseInset('8 24'), [8, 24, 8, 24])
  // top horizontal bottom - the left comes from the horizontal value, not from the 4th slot
  assert.deepEqual(parseInset('64 24 0'), [64, 24, 0, 24])
  assert.deepEqual(parseInset('1 2 3 4'), [1, 2, 3, 4])
})

test('inset and outset turn spacing into rectangles', () => {
  const r = box(100, 100, 200, 100)
  assert.deepEqual(insetRect(r, [10, 20, 10, 20]), box(120, 110, 160, 80))
  assert.deepEqual(outsetRect(r, [10, 20, 10, 20]), box(80, 90, 240, 120))
  // Nothing to draw when there is no spacing at all
  assert.equal(insetRect(r, [0, 0, 0, 0]), null)
  assert.equal(outsetRect(r, [0, 0, 0, 0]), null)
  // Negative space stays empty rather than producing an inverted box
  assert.equal(insetRect(box(0, 0, 10, 10), [6, 0, 6, 0]), null)
})

test('resizeRect moves the origin when the west or north edge is dragged', () => {
  const r = box(100, 100, 200, 100)
  assert.deepEqual(resizeRect(r, 'e', 30, 0), box(100, 100, 230, 100))
  assert.deepEqual(resizeRect(r, 's', 0, 20), box(100, 100, 200, 120))
  assert.deepEqual(resizeRect(r, 'w', -30, 0), box(70, 100, 230, 100))
  assert.deepEqual(resizeRect(r, 'n', 0, -20), box(100, 80, 200, 120))
  assert.deepEqual(resizeRect(r, 'se', 10, 10), box(100, 100, 210, 110))
  // The opposite edge must not creep past the minimum size
  assert.deepEqual(resizeRect(r, 'w', 500, 0), box(292, 100, 8, 100))
})

test('snapRect pulls edges and centres into line with the neighbours', () => {
  const moving = box(103, 50, 100, 40)
  const neighbour = box(100, 200, 100, 40)
  const snap = snapRect(moving, [neighbour])
  assert.equal(snap.dx, -3)
  // Both boxes are 100 wide, so all three edges line up at once and all three get a guide
  assert.deepEqual(snap.guides.xs, [100, 150, 200])
  assert.equal(snap.dy, 0, 'nothing is within reach vertically')
})

test('snapRect reports the centre line when that is what lines up', () => {
  const moving = box(52, 0, 100, 40) // edges 52/102/152, centre 102
  const neighbour = box(0, 60, 200, 40) // edges 0/100/200, centre 100
  const snap = snapRect(moving, [neighbour])
  assert.equal(snap.dx, -2)
  assert.ok(snap.guides.xs.includes(100), 'the centre line of both boxes is reported')
})

test('snapRect leaves a distant box alone', () => {
  const snap = snapRect(box(0, 0, 40, 40), [box(200, 200, 40, 40)])
  assert.equal(snap.dx, 0)
  assert.equal(snap.dy, 0)
  assert.deepEqual(snap.guides, { xs: [], ys: [] })
})

test('stackAxis reads the layout direction from the siblings', () => {
  assert.equal(stackAxis([box(0, 0, 10, 10), box(10, 0, 10, 10)]), 'x')
  assert.equal(stackAxis([box(0, 0, 10, 10), box(0, 10, 10, 10)]), 'y')
  assert.equal(stackAxis([box(0, 0, 10, 10)]), 'y')
})

test('cornerInward points at the centre from every corner', () => {
  assert.deepEqual(cornerInward('nw'), { x: 1, y: 1 })
  assert.deepEqual(cornerInward('ne'), { x: -1, y: 1 })
  assert.deepEqual(cornerInward('se'), { x: -1, y: -1 })
  assert.deepEqual(cornerInward('sw'), { x: 1, y: -1 })
})

test('nextRadius rounds up when the grip is pulled inward, down when pushed out', () => {
  // 20px along the diagonal (14.142 on each axis) is worth 20px of radius
  assert.equal(nextRadius(8, 'nw', 14.142, 14.142, 40), 28)
  // The other three corners mirror the same motion
  assert.equal(nextRadius(0, 'ne', -14.142, 14.142, 40), 20)
  assert.equal(nextRadius(0, 'se', -14.142, -14.142, 40), 20)
  assert.equal(nextRadius(0, 'sw', 14.142, -14.142, 40), 20)
  // Pushing the grip back out squares the corner off again, never below zero
  assert.equal(nextRadius(12, 'nw', -50, -50, 40), 0)
})

test('nextRadius stops at half the shorter side and rounds to whole pixels', () => {
  assert.equal(nextRadius(0, 'nw', 200, 200, 30), 30)
  assert.equal(nextRadius(10, 'nw', 7.071, 0, 40), 15)
})

test('insertionGuide draws the drop line between the right pair of siblings', () => {
  const siblings = [
    { line: 3, rect: box(0, 0, 100, 20) },
    { line: 4, rect: box(0, 20, 100, 20) },
    { line: 5, rect: box(0, 40, 100, 20) },
  ]
  // pointer in the upper half of the first sibling: the line goes above it
  assert.equal(insertionGuide(siblings, 99, 'y', 5), 0)
  // pointer past the last sibling's midpoint: the line goes below the list
  assert.equal(insertionGuide(siblings, 99, 'y', 55), 60)
  // pointer between the first and second midpoints: the line sits at the second's top edge
  assert.equal(insertionGuide(siblings, 99, 'y', 15), 20)
})