import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hitHandle, interpretDrag, interpretResizeHeight, interpretResizeWidth } from '../src/workbench/drag.ts'
import type { EditableTarget } from '../src/workbench/select.ts'

function target(over: Partial<EditableTarget> = {}): EditableTarget {
  return {
    nodeId: 'n1',
    line: 7,
    endLine: 7,
    name: 'card',
    content: '',
    attrs: {},
    editableKeys: [],
    index: 1,
    parentId: 'p1',
    siblingLines: [6, 7, 8],
    reorderable: true,
    ...over,
  }
}

/** Three siblings stacked vertically, 100px tall each, starting at y=0 */
const COL_SIBLINGS = [
  { line: 6, endLine: 6, start: 0, end: 100 },
  { line: 7, endLine: 7, start: 100, end: 200 },
  { line: 8, endLine: 8, start: 200, end: 300 },
]

function colInput(over: Record<string, unknown> = {}) {
  return {
    target: target(),
    delta: 0,
    crossDelta: 0,
    shift: false,
    parentStart: 0,
    parentCross: 0,
    originStart: 100,
    originCross: 0,
    siblings: COL_SIBLINGS,
    width: 200,
    height: 100,
    ...over,
  } as Parameters<typeof interpretDrag>[0]
}

// --- threshold ---------------------------------------------------------------

test('a tiny movement is a click, not a drag', () => {
  assert.equal(interpretDrag(colInput({ delta: 2 })), null)
  assert.equal(interpretDrag(colInput({ crossDelta: 2 })), null)
})

// --- reorder -----------------------------------------------------------------
// The dragged card occupies [100,200); its siblings are [0,100) and [200,300). Reordering happens
// when the card's leading edge passes a sibling's midpoint, so 50px up and 150px down.

test('dragging down past the next sibling reorders onto its line', () => {
  const intent = interpretDrag(colInput({ delta: 160 }))
  assert.deepEqual(intent, { kind: 'reorder', fromLine: 7, fromEnd: 7, toLine: 8 })
})

test('dragging up past the previous sibling reorders onto its line', () => {
  const intent = interpretDrag(colInput({ delta: -60 }))
  assert.deepEqual(intent, { kind: 'reorder', fromLine: 7, fromEnd: 7, toLine: 6 })
})

test('reorder carries the subtree end, so a container is not stranded', () => {
  // Regression: dragging a @table moved the header line only and left the rows behind
  const input = colInput({ delta: 160 })
  input.target = target({ line: 7, endLine: 12, name: 'table' })
  const intent = interpretDrag(input)
  assert.equal(intent?.kind, 'reorder')
  assert.equal((intent as { fromEnd: number }).fromEnd, 12, 'the moved block ends at the table rows')
  assert.equal((intent as { toLine: number }).toLine, 8, 'and it lands after the neighbour')
})

test('a drop onto a container sibling lands after its body, not after its header', () => {
  // Regression: dragging onto a @card put the moved line between the card and its children
  const input = colInput({
    delta: 160,
    siblings: [
      { line: 6, endLine: 6, start: 0, end: 100 },
      { line: 7, endLine: 7, start: 100, end: 200 },
      { line: 8, endLine: 11, start: 200, end: 300 },
    ],
  })
  const intent = interpretDrag(input)
  assert.equal((intent as { toLine: number }).toLine, 11, 'lands after the whole card')
})

test('dragging within your own band does nothing', () => {
  assert.equal(interpretDrag(colInput({ delta: 20 })), null)
  assert.equal(interpretDrag(colInput({ delta: -20 })), null)
})

test('dragging far past the end lands on the last sibling', () => {
  const intent = interpretDrag(colInput({ delta: 500 }))
  assert.deepEqual(intent, { kind: 'reorder', fromLine: 7, fromEnd: 7, toLine: 8 })
})

test('dragging far before the start lands on the first sibling', () => {
  const intent = interpretDrag(colInput({ delta: -500 }))
  assert.deepEqual(intent, { kind: 'reorder', fromLine: 7, fromEnd: 7, toLine: 6 })
})

test('a small move that crosses no midpoint does not reorder', () => {
  // 140 down reaches 240, still short of the next sibling's midpoint at 250
  assert.equal(interpretDrag(colInput({ delta: 140 })), null)
})

test('a lone child cannot be reordered', () => {
  const intent = interpretDrag(
    colInput({
      target: target({ reorderable: false }),
      siblings: [{ line: 7, start: 100, end: 200 }],
      delta: 60,
    }),
  )
  assert.equal(intent, null)
})

// --- absolute ----------------------------------------------------------------

test('shift+drag produces an absolute position relative to the parent', () => {
  const intent = interpretDrag(colInput({ shift: true, delta: 40, crossDelta: 25, parentStart: 16 }))
  assert.deepEqual(intent, { kind: 'absolute', line: 7, x: 25, y: 124 })
})

test('shift+drag rounds to whole pixels', () => {
  const intent = interpretDrag(colInput({ shift: true, delta: 10.4, crossDelta: 3.6 }))
  assert.deepEqual(intent, { kind: 'absolute', line: 7, x: 4, y: 110 })
})

test('shift+drag works even for a lone child', () => {
  // Absolute positioning does not need siblings, unlike reordering
  const intent = interpretDrag(
    colInput({ shift: true, target: target({ reorderable: false }), siblings: [], delta: 30 }),
  )
  assert.deepEqual(intent, { kind: 'absolute', line: 7, x: 0, y: 130 })
})

// --- resize ------------------------------------------------------------------

test('resize width grows and shrinks', () => {
  assert.equal(interpretResizeWidth(20, 200), 220)
  assert.equal(interpretResizeWidth(-50, 200), 150)
})

test('resize never goes negative', () => {
  assert.equal(interpretResizeWidth(-500, 200), 0)
  assert.equal(interpretResizeHeight(-500, 100), 0)
})

// --- handle hit testing ------------------------------------------------------

test('hitHandle finds the right edge', () => {
  assert.equal(hitHandle(198, 50, { x: 0, y: 0, w: 200, h: 100 }), 'right')
})

test('hitHandle finds the bottom edge', () => {
  assert.equal(hitHandle(100, 98, { x: 0, y: 0, w: 200, h: 100 }), 'bottom')
})

test('hitHandle reports the corner when both edges are near', () => {
  assert.equal(hitHandle(198, 98, { x: 0, y: 0, w: 200, h: 100 }), 'corner')
})

test('hitHandle returns null in the middle of a box', () => {
  assert.equal(hitHandle(100, 50, { x: 0, y: 0, w: 200, h: 100 }), null)
})

test('hitHandle returns null outside the box', () => {
  assert.equal(hitHandle(250, 50, { x: 0, y: 0, w: 200, h: 100 }), null)
  assert.equal(hitHandle(-5, 50, { x: 0, y: 0, w: 200, h: 100 }), null)
})

test('hitHandle respects the box offset', () => {
  assert.equal(hitHandle(316, 50, { x: 120, y: 0, w: 200, h: 100 }), 'right')
  assert.equal(hitHandle(100, 50, { x: 120, y: 0, w: 200, h: 100 }), null)
})
