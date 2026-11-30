/**
 * Box model contract: a component's intrinsic size is its border box.
 *
 * Regression guard for the bug where the leaf path added padding a second time, so `@alert` was
 * 24px taller than `@alert {h=46}` and `@stat` / `@modal` / `@sidebar` disagreed with their own
 * defaults. Writing `h=` and leaving it out must produce the same box.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import type { LayoutBox } from '../src/layout/types.ts'

const HEAD = '---\nwidth: 400\nheight: 1200\n---\n\n@page P\n\n'

function layout(source: string): LayoutBox {
  const page = parse(HEAD + source, 'box-sizing.test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas)
}

function first(source: string): LayoutBox {
  return layout(source).children[0]
}

test('@textarea measures the same with and without an explicit h', () => {
  const implicit = first('@textarea')
  const explicit = first('@textarea {h=96}')
  assert.equal(implicit.height, 96, 'the intrinsic size is the border box')
  assert.equal(explicit.height, 96)
})

test('@calendar keeps its documented 260px height', () => {
  assert.equal(first('@calendar').height, 260)
})

test('@stat and @modal report their documented height, not height + padding', () => {
  assert.equal(first('@stat 今日').height, 96)
  assert.equal(first('@modal').height, 180)
})

test('@alert is lineHeight + its own padding', () => {
  const b = first('@alert 提示')
  assert.equal(b.style.padding.top, 12)
  assert.equal(b.height, b.style.lineHeight + 24)
})

test('@alert honours a custom padding instead of a hard-coded 24', () => {
  const b = first('@alert {p=20 24} 提示')
  assert.equal(b.height, b.style.lineHeight + 40)
})

test('@alert keeps a 44px minimum when empty', () => {
  assert.equal(first('@alert').height, 44)
})

test('@alert grows with wrapped lines', () => {
  const b = layout('@box {w=240}\n  @alert 发布后，任何人都能看到这条内容，包括你的伴侣和共同好友，请谨慎填写').children[0].children[0]
  assert.ok((b.lines?.length ?? 0) > 1, 'the label must wrap in a narrow box')
  assert.equal(b.height, b.lines!.length * b.style.lineHeight + 24)
})

test('@accordion keeps its rows: intrinsic adds the padding back', () => {
  const b = first('@accordion {items=一|二, open=0}')
  assert.equal(b.height, 44 + 76 + 24)
})

test('@timeline keeps one 56px row per event', () => {
  const b = first('@timeline {items=a|b|c}')
  assert.equal(b.height, 3 * 56 + 16)
})

test('a text node still adds its padding on top of the measured lines', () => {
  const b = first('@text 一行文字 {p=6}')
  assert.equal(b.height, b.lines!.length * b.style.lineHeight + 12)
})
