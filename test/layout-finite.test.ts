/**
 * No layout input may produce a non-finite coordinate.
 *
 * A NaN height used to be carried straight into the running y of the column, so one component
 * with a bad attribute (`h=auto`) shifted every following sibling off the canvas with no warning.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { registerComponent, unregisterComponent } from '../src/components/registry.ts'
import type { LayoutBox } from '../src/layout/types.ts'

const HEAD = '---\nwidth: 400\nheight: 800\n---\n\n@page P\n\n'

function layout(source: string): LayoutBox {
  const page = parse(HEAD + source, 'finite.test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas)
}

function assertFinite(box: LayoutBox, path = 'root'): void {
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    assert.ok(Number.isFinite(box[key]), `${path}.${key} must be finite, got ${box[key]}`)
  }
  for (const [i, child] of (box.children ?? []).entries()) assertFinite(child, `${path}/child[${i}]`)
  for (const [name, list] of Object.entries(box.slots ?? {})) {
    for (const [i, slot] of list.entries()) assertFinite(slot, `${path}/slot:${name}[${i}]`)
  }
}

test('h=auto on a leaf does not produce NaN', () => {
  const root = layout('@image {h=auto}\n@text 后面的内容')
  assertFinite(root)
  assert.equal(root.children[0].height, 120, 'a keyword falls back to the component default')
})

test('size=auto on an icon does not produce NaN', () => {
  assertFinite(layout('@icon star {size=auto}\n@text 后面'))
})

test('a keyword height inside a row does not produce NaN', () => {
  assertFinite(layout('@row\n  @avatar {size=auto}\n  @text 右边的内容'))
})

test('a plugin returning NaN loses its size instead of poisoning the column', () => {
  registerComponent({
    name: 'nan-probe',
    intrinsic: () => ({ width: Number.NaN, height: Number.NaN }),
    render: () => '',
  })
  try {
    const root = layout('@nan-probe\n@text 后面的内容')
    assertFinite(root)
    assert.equal(root.children[1].y, 0, 'the sibling must not be pushed by a NaN height')
  } finally {
    unregisterComponent('nan-probe')
  }
})
