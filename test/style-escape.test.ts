import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { renderSvg } from '../src/render/svg.ts'
import { buildTheme } from '../src/core/tokens.ts'
import type { LayoutBox } from '../src/layout/types.ts'

function box(source: string): { box: LayoutBox; warnings: string[] } {
  const page = parse(source, 'escape.test.dm')
  const { theme, canvas, warnings } = resolve(page)
  return { box: layoutPage(page, theme, canvas).children[0], warnings }
}

const HEAD = '---\nwidth: 300\nheight: 400\n---\n\n@page P\n\n'

test('style= applies the supported box-model and color properties', () => {
  const { box: b } = box(`${HEAD}@box {style="padding:16px;background:brand;border-radius:8px"}\n  @text Hi`)
  assert.equal(b.style.padding.top, 16)
  assert.equal(b.style.padding.left, 16)
  assert.equal(b.style.bg, buildTheme('light', {}).tokens.brand, 'a token name must resolve through the theme')
  assert.equal(b.style.radius, 8)
})

test('style= wins over the shorthand attributes', () => {
  const { box: b } = box(`${HEAD}@box {p=4, bg=surface, style="padding:16px;background:brand"}\n  @text Hi`)
  assert.equal(b.style.padding.top, 16, 'the escape hatch runs last on purpose')
  assert.equal(b.style.bg, buildTheme('light', {}).tokens.brand)
})

test('style= supports the CSS 1-to-4 value shorthand', () => {
  const { box: b } = box(`${HEAD}@box {style="padding:4px 8px 12px 16px"}\n  @text Hi`)
  assert.deepEqual(
    [b.style.padding.top, b.style.padding.right, b.style.padding.bottom, b.style.padding.left],
    [4, 8, 12, 16],
  )
})

test('style= accepts a comma separator when the next segment looks like a declaration', () => {
  const { box: b } = box(`${HEAD}@box {style="margin:0 8px, padding:4px"}\n  @text Hi`)
  assert.equal(b.style.margin.right, 8)
  assert.equal(b.style.padding.top, 4)
})

test('unsupported declarations are skipped instead of throwing', () => {
  // The hatch is best-effort: a design draft must never fail to render because of one bad value
  const { box: b, warnings } = box(
    `${HEAD}@box {p=6, style="transform:scale(2);background:brand;filter:blur(4px)"}\n  @text Hi`,
  )
  assert.equal(b.style.padding.top, 6, 'an unsupported property must leave the rest of the style untouched')
  assert.equal(b.style.bg, buildTheme('light', {}).tokens.brand)
  assert.equal(warnings.length, 0, 'a skipped declaration is not a user-facing warning')
})

test('background:none clears the background', () => {
  const { box: b } = box(`${HEAD}@box {bg=surface, style="background:none"}\n  @text Hi`)
  assert.equal(b.style.bg, undefined)
})

test('a style= box still renders end to end', () => {
  const source = `${HEAD}@box {style="padding:20px;background:brand-soft;border-radius:12px"}\n  @text Escaped`
  const page = parse(source, 'escape.test.dm')
  const { theme, canvas } = resolve(page)
  const svg = renderSvg(page, theme, canvas)
  assert.match(svg, /^<svg xmlns/)
  assert.ok(svg.includes('Escaped'))
})
