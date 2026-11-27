/**
 * Where a palette drop lands.
 *
 * The rules under test are the ones a user feels rather than sees: pointing between two siblings
 * inserts between them, pointing at a container puts the element inside, and pointing at a leaf
 * puts it beside the leaf (a leaf has no inside).
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dropSpot } from '../app/src/edit.ts'

type T = {
  nodeId: string
  line: number
  endLine: number
  indent?: number
  name?: string
  parentId: string
  rect?: { x: number; y: number; w: number; h: number } | null
}

const PAGE = { id: 'page', width: 375, height: 812 }

// A page with a card holding two stacked texts, plus one text below the card
const targets: T[] = [
  { nodeId: 'page', line: 1, endLine: 9, indent: 0, parentId: '', rect: { x: 0, y: 0, w: 375, h: 812 } },
  { nodeId: 'card', line: 2, endLine: 5, indent: 2, parentId: 'page', rect: { x: 16, y: 16, w: 343, h: 200 } },
  { nodeId: 't1', line: 3, endLine: 3, indent: 4, parentId: 'card', rect: { x: 32, y: 32, w: 311, h: 20 } },
  { nodeId: 't2', line: 4, endLine: 4, indent: 4, parentId: 'card', rect: { x: 32, y: 60, w: 311, h: 20 } },
  { nodeId: 'tail', line: 7, endLine: 7, indent: 2, parentId: 'page', rect: { x: 16, y: 400, w: 343, h: 40 } },
]

test('pointing above the first child inserts before it, at the child indent', () => {
  const spot = dropSpot(targets, PAGE, { x: 100, y: 34 })
  assert.equal(spot?.after, 2, 'after the card line, before the first text')
  assert.equal(spot?.indent, 4)
  assert.equal(spot?.gap.axis, 'y')
  assert.equal(spot?.gap.at, 32)
})

test('pointing below the last child inserts after its subtree ends', () => {
  const spot = dropSpot(targets, PAGE, { x: 100, y: 190 })
  assert.equal(spot?.after, 4, 'the last child is on line 4')
  assert.equal(spot?.indent, 4)
  assert.equal(spot?.gap.at, 80)
})

test('pointing at a leaf inserts beside it, in the leaf parent', () => {
  const spot = dropSpot(targets, PAGE, { x: 200, y: 66 })
  // y=66 is past both texts (t2 spans 60..80 but its centre is 70): it lands before t2
  assert.equal(spot?.after, 3)
  assert.equal(spot?.indent, 4)
})

test('pointing at the page background inserts among the page children', () => {
  const spot = dropSpot(targets, PAGE, { x: 200, y: 700 })
  assert.equal(spot?.after, 7)
  assert.equal(spot?.indent, 2)
})

test('a row of siblings is read left to right', () => {
  const row: T[] = [
    { nodeId: 'page', line: 1, endLine: 5, indent: 0, parentId: '', rect: { x: 0, y: 0, w: 375, h: 812 } },
    { nodeId: 'a', line: 2, endLine: 2, indent: 2, parentId: 'page', rect: { x: 0, y: 0, w: 100, h: 40 } },
    { nodeId: 'b', line: 3, endLine: 3, indent: 2, parentId: 'page', rect: { x: 100, y: 0, w: 100, h: 40 } },
  ]
  const spot = dropSpot(row, PAGE, { x: 60, y: 20 })
  assert.equal(spot?.gap.axis, 'x')
  assert.equal(spot?.after, 2, 'between a and b')
})

test('an empty container receives the first child one level deeper', () => {
  const empty: T[] = [
    { nodeId: 'page', line: 1, endLine: 4, indent: 0, parentId: '', rect: { x: 0, y: 0, w: 375, h: 812 } },
    { nodeId: 'card', line: 2, endLine: 2, indent: 2, name: 'card', parentId: 'page', rect: { x: 16, y: 16, w: 343, h: 120 } },
  ]
  const spot = dropSpot(empty, PAGE, { x: 100, y: 60 }, new Set(['card']))
  // The card is a container even with nothing in it: the new line goes inside
  assert.equal(spot?.after, 2)
  assert.equal(spot?.indent, 4)
})