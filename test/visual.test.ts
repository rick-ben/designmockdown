import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { renderSvg } from '../src/render/svg.ts'

/** Layout a source and return the root box */
function layout(src: string) {
  const result = resolve(parse(src))
  return { root: layoutPage(result.page, result.theme, result.canvas), result }
}

/**
 * Layout, render, then return the root box.
 *
 * Slot positions are assigned by the component's render function, not by the layout engine, so a
 * box inspected before rendering still carries the placeholder coordinates.
 */
function layoutAndRender(src: string) {
  const result = resolve(parse(src))
  const svg = renderSvg(result.page, result.theme, result.canvas)
  return { root: layoutPage(result.page, result.theme, result.canvas), result, svg }
}

/** Find the first box of a kind, depth-first */
function find(box: any, kind: string): any {
  if (box.kind === kind) return box
  for (const c of box.children ?? []) {
    const f = find(c, kind)
    if (f) return f
  }
  return undefined
}

// --- @stack honours a child's own x/y -------------------------------------

test('a stack child without x/y sits at the content origin', () => {
  const { root } = layout(`---
width: 400
height: 400
---
@page T
@stack {w=200, h=140}
  @card 底层
  @card 上层
`)
  const stack = find(root, 'stack')
  assert.equal(stack.children[0].x, 0)
  assert.equal(stack.children[0].y, 0)
  assert.equal(stack.children[1].x, 0)
  assert.equal(stack.children[1].y, 0)
})

test('a stack child with x/y keeps its offset, so the layers are visible', () => {
  // Stacking every child at the origin hides all but the top one; an offset child is the only way
  // to show that a stack has depth
  const { root } = layout(`---
width: 400
height: 400
---
@page T
@stack {w=200, h=140}
  @card 底层
  @card {x=16, y=16} 上层
`)
  const stack = find(root, 'stack')
  assert.equal(stack.children[0].x, 0)
  assert.equal(stack.children[1].x, 16)
  assert.equal(stack.children[1].y, 16)
})

test('a stack child with only x set still gets the default y', () => {
  const { root } = layout(`---
width: 400
height: 400
---
@page T
@stack {w=200, h=140}
  @card {x=24} 上层
`)
  const stack = find(root, 'stack')
  assert.equal(stack.children[0].x, 24)
  assert.equal(stack.children[0].y, 0)
})

test('an offset stack child renders at its offset in the SVG', () => {
  const { result } = layout(`---
width: 400
height: 400
---
@page T
@stack {w=200, h=140}
  @card 底层
  @card {x=16, y=16} 上层
`)
  const svg = renderSvg(result.page, result.theme, result.canvas)
  // The upper card's group must be translated by its offset, not left at the origin
  assert.match(svg, /translate\(16,16\)/)
})

// --- @input clips its overflow --------------------------------------------

test('an input clips its overflow so append slots cannot paint outside the chrome', () => {
  const { result } = layout(`---
width: 600
height: 200
---
@page T
@input {w=300}
  @button 甲 {slot=append}
  @button 乙 {slot=append}
  @button 丙 {slot=append}
  @button 丁 {slot=append}
`)
  const svg = renderSvg(result.page, result.theme, result.canvas)
  assert.match(svg, /<clipPath id="cl-input-/)
  assert.match(svg, /clip-path="url\(#cl-input-/)
})

test('append slots stay right-aligned when they fit', () => {
  const { svg } = layoutAndRender(`---
width: 600
height: 200
---
@page T
@input {w=300}
  @button 甲 {slot=append}
`)
  // The slot group is translated to hug the right edge of the 276px content box
  const m = svg.match(/<g transform="translate\(([\d.]+),([\d.]+)\)"><rect x="0" y="0" width="(\d+)" height="40"/)
  assert.ok(m, 'the append slot must be drawn')
  const slotX = Number(m[1])
  const slotW = Number(m[3])
  assert.equal(slotX, 12 + 276 - slotW)
})

test('append slots wider than the box start negative but are clipped, not clamped over the text', () => {
  // Clamping the start to the content origin would push the first slot on top of the placeholder,
  // which is worse than letting the clip cut the overflow off
  const { svg } = layoutAndRender(`---
width: 600
height: 200
---
@page T
@input {w=200}
  @button 甲 {slot=append}
  @button 乙 {slot=append}
  @button 丙 {slot=append}
  @button 丁 {slot=append}
`)
  const xs = [...svg.matchAll(/<g transform="translate\((-?[\d.]+),[\d.]+\)"><rect x="0" y="0" width="\d+" height="40"/g)].map((m) => Number(m[1]))
  assert.ok(xs.length >= 4, `expected four append slots, got ${xs.length}`)
  assert.ok(xs[0] < 0, `the first slot must start left of the content origin, got ${xs[0]}`)
  // And the clip must be present, which is what keeps the negative part invisible
  assert.match(svg, /clip-path="url\(#cl-input-/)
})

test('the input clip covers the whole box including its chrome', () => {
  const { result } = layout(`---
width: 600
height: 200
---
@page T
@input {w=300}
  @button 甲 {slot=append}
`)
  const svg = renderSvg(result.page, result.theme, result.canvas)
  // The clip rect must be the full box, not just the content area, or the rounded corners leak
  assert.match(svg, /<clipPath id="cl-input-\d+"><rect x="0" y="0" width="300" height="44"/)
})
