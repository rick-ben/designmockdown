import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routeFlow, RETURN_GAP, type FlowFrame, type Hotspot } from '../app/src/edges.ts'

const hotspot = (action: string, x: number, y: number, w = 80, h = 40): Hotspot => ({ action, x, y, w, h })

function frame(key: string, x: number, y: number, width: number, height: number, hotspots: Hotspot[] = []): FlowFrame {
  return { id: `id-${key}`, key, name: key, x, y, width, height, hotspots }
}

/** The y of the first corner control point: that is the lane a return link travels in */
function laneOf(path: string): number {
  const match = path.match(/Q [-\d.]+ ([-\d.]+)/)
  return match ? Number(match[1]) : NaN
}

test('a forward link leaves the trigger and lands on the target left edge', () => {
  const a = frame('a', 0, 0, 375, 812, [hotspot('goto:b', 100, 300)])
  const b = frame('b', 460, 0, 375, 812)
  const [route] = routeFlow([a, b])

  assert.ok(route)
  assert.equal(route.kind, 'forward')
  // Trigger's right edge, vertically centred: 100 + 80 = 180, 300 + 20 = 320
  assert.match(route.path, /^M 180 320 C /)
  // Arrives on the target's left edge, never inside the frame
  assert.match(route.path, / 460 \d/)
  assert.equal(route.targetKey, 'b')
})

test('a page with no measured hotspots has no links yet', () => {
  const a = frame('a', 0, 0, 375, 812)
  const b = frame('b', 460, 0, 375, 812)
  assert.equal(routeFlow([a, b]).length, 0)
})

test('a backward link travels below both frames', () => {
  const a = frame('a', 0, 0, 375, 812)
  const b = frame('b', 460, 0, 375, 812, [hotspot('goto:a', 40, 100)])
  const [route] = routeFlow([a, b])

  assert.ok(route)
  assert.equal(route.kind, 'return')
  // Clear of both frames, so it never runs behind a page header or through a page
  assert.equal(laneOf(route.path), 812 + RETURN_GAP)
  // Leaves from under the trigger (hotspot centre 40 + 40 = 80, so 460 + 80 = 540)
  assert.match(route.path, /^M 540 812 /)
})

test('two return links get separate lanes so they never overlap', () => {
  const a = frame('a', 0, 0, 375, 812)
  const b = frame('b', 460, 0, 375, 812, [hotspot('goto:a', 40, 100), hotspot('goto:c', 40, 200)])
  const c = frame('c', 0, 500, 375, 812)
  const routes = routeFlow([a, b, c])

  assert.equal(routes.length, 2)
  const lanes = routes.map((r) => laneOf(r.path))
  assert.notEqual(lanes[0], lanes[1])
  assert.ok(lanes.every((n) => Number.isFinite(n) && n > 812))
})

test('self links, unknown targets and duplicates are dropped', () => {
  const a = frame('a', 0, 0, 375, 812, [
    hotspot('goto:a', 10, 10),
    hotspot('goto:missing', 10, 60),
    hotspot('goto:b', 10, 110),
    hotspot('goto:b', 10, 160),
    hotspot('open-url', 10, 210),
  ])
  const b = frame('b', 460, 0, 375, 812)
  const routes = routeFlow([a, b])

  assert.equal(routes.length, 1)
  assert.equal(routes[0].targetKey, 'b')
})

test('every coordinate in a path is finite', () => {
  const a = frame('a', 0, 0, 375, 812, [hotspot('goto:b', 999, 999)])
  const b = frame('b', 400, 0, 375, 812)
  const [route] = routeFlow([a, b])

  for (const n of route.path.match(/-?\d+(?:\.\d+)?/g) ?? []) {
    assert.ok(Number.isFinite(Number(n)), `non-finite number in path: ${route.path}`)
  }
})

test('a long hop to a distant right-hand column is routed as a return', () => {
  const a = frame('a', 0, 0, 375, 812, [hotspot('goto:z', 10, 300)])
  const z = frame('z', 2000, 0, 375, 812)
  const [route] = routeFlow([a, z])

  assert.equal(route.kind, 'return')
})