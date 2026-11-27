import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'

// @theme is page metadata. It used to survive into the body, where validation rejected it as an
// unknown component - a block that only supplies tokens must never need a component definition.

test('@theme tokens override the preset', () => {
  const page = parse('@page p\n@theme\n  brand: #F0602A\n  radius: 14\n@box {p=8}\n  @text hi', 'theme.test.dm')
  const r = resolve(page)
  assert.equal(r.theme.tokens.brand, '#F0602A')
  assert.equal(r.theme.tokens.radius, '14')
  // untouched tokens still come from the preset
  assert.equal(r.theme.tokens.text, '#1A1D29')
})

test('the @theme block is removed from the tree instead of being laid out', () => {
  const page = parse('@page p\n@theme\n  brand: #F0602A\n@box {p=8}\n  @text hi', 'theme.test.dm')
  const r = resolve(page)
  const names = r.page.children.map((c) => (c.type === 'component' ? c.name : c.type))
  assert.deepEqual(names, ['box'])
  assert.equal(r.warnings.length, 0)
})

test('@theme nested inside a container is stripped as well', () => {
  const page = parse('@page p\n@box {p=8}\n  @theme\n    brand: #123456\n  @text hi', 'theme.test.dm')
  const r = resolve(page)
  assert.equal(r.theme.tokens.brand, '#123456')
  const box = r.page.children[0]
  assert.equal(box.type === 'component' && box.children.length, 1)
})

test('a themed page renders with the override applied', () => {
  const page = parse('@page p\n@theme\n  brand: #F0602A\n@button 提交', 'theme.test.dm')
  const r = resolve(page)
  const svg = renderSvg(r.page, r.theme, r.canvas)
  assert.match(svg, /#F0602A/)
})