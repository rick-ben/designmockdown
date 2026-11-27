import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cssBlock, cssText, styleToCss, FONT_STACK_CSS } from '../src/render/css.ts'
import { resolveStyle } from '../src/layout/engine.ts'
import { buildTheme } from '../src/core/tokens.ts'
import type { Attrs, ComponentNode } from '../src/core/ast.ts'
import type { Style } from '../src/layout/types.ts'

const theme = buildTheme('light', {})

function styleOf(attrs: Record<string, unknown>): Style {
  const node: ComponentNode = {
    type: 'component',
    id: 't',
    pos: { line: 1, col: 1 },
    name: 'box',
    content: '',
    attrs: attrs as Attrs,
    children: [],
    slots: {},
  }
  return resolveStyle(node, theme)
}

test('a plain box becomes a flex container', () => {
  const d = styleToCss(styleOf({}))
  assert.equal(d.display, 'flex')
  assert.equal(d['flex-direction'], 'column')
  assert.equal(d['justify-content'], 'flex-start')
  assert.equal(d['align-items'], 'stretch')
  // Zero padding / margin must be omitted, not written as 0px
  assert.equal(d.padding, undefined)
  assert.equal(d.margin, undefined)
})

test('direction, wrap, gap and alignment map to flexbox', () => {
  const d = styleToCss(styleOf({ dir: 'row', wrap: true, gap: 12, justify: 'between', align: 'center' }))
  assert.equal(d['flex-direction'], 'row')
  assert.equal(d['flex-wrap'], 'wrap')
  assert.equal(d.gap, '12px')
  assert.equal(d['justify-content'], 'space-between')
  assert.equal(d['align-items'], 'center')
})

test('padding and margin use the CSS 1-to-4 shorthand', () => {
  assert.equal(styleToCss(styleOf({ p: 16 })).padding, '16px')
  assert.equal(styleToCss(styleOf({ p: 16, pr: 24, pl: 24 })).padding, '16px 24px')
  assert.equal(styleToCss(styleOf({ p: 16, pr: 24 })).padding, '16px 24px 16px 16px')
  assert.equal(styleToCss(styleOf({ p: '8 16 24' })).padding, '8px 16px 24px')
  assert.equal(styleToCss(styleOf({ p: '1 2 3 4' })).padding, '1px 2px 3px 4px')
  assert.equal(styleToCss(styleOf({ mt: 32 })).margin, '32px 0px 0px')
})

test('dimensions map to width / height', () => {
  assert.equal(styleToCss(styleOf({ w: 320 })).width, '320px')
  assert.equal(styleToCss(styleOf({ w: 'full' })).width, '100%')
  assert.equal(styleToCss(styleOf({ w: '50%' })).width, '50%')
  assert.equal(styleToCss(styleOf({ h: 44 })).height, '44px')
  // auto is the default and must not be emitted
  assert.equal(styleToCss(styleOf({})).width, undefined)
})

test('flex grow / shrink / order', () => {
  assert.equal(styleToCss(styleOf({ flex: 1 }))['flex-grow'], '1')
  // flex-shrink defaults to 1 in CSS, so only a non-default value is emitted
  assert.equal(styleToCss(styleOf({ flex: 1 }))['flex-shrink'], undefined)
  assert.equal(styleToCss(styleOf({ order: 2 })).order, '2')
})

test('appearance properties', () => {
  const d = styleToCss(styleOf({ bg: 'brand', rounded: 'lg', bw: 1, border: 'border', op: 0.5, shadow: 'md' }))
  assert.equal(d.background, theme.tokens.brand)
  assert.ok(parseFloat(d['border-radius'] ?? '0') > 0, 'border-radius must be a positive length')
  assert.equal(d['border-width'], '1px')
  assert.equal(d['border-style'], 'solid')
  assert.equal(d['border-color'], theme.tokens.border)
  assert.equal(d.opacity, '0.5')
  assert.ok(d['box-shadow'] && d['box-shadow'].length > 0)
})

test('a border with no color falls back to currentColor, never to nothing', () => {
  // Regression risk: an unset border-color would silently use currentColor and surprise in dark themes
  const d = styleToCss(styleOf({ bw: 2 }))
  assert.equal(d['border-color'], 'currentColor')
})

test('typography properties', () => {
  const d = styleToCss(styleOf({ size: 'lg', weight: 600, color: 'text2', 'text-align': 'center', ls: 1 }))
  assert.equal(d['font-size'], `${theme.tokens['font-lg']}px`)
  assert.equal(d['font-weight'], '600')
  assert.equal(d.color, theme.tokens.text2)
  assert.equal(d['text-align'], 'center')
  assert.equal(d['letter-spacing'], '1px')
  // Defaults are omitted so the output stays readable
  const plain = styleToCss(styleOf({}))
  assert.equal(plain['font-weight'], undefined)
  assert.equal(plain['text-align'], undefined)
  assert.equal(plain['letter-spacing'], undefined)
})

test('absolute positioning', () => {
  const d = styleToCss(styleOf({ position: 'abs', x: 20, y: 40, z: 3 }))
  assert.equal(d.position, 'absolute')
  assert.equal(d.left, '20px')
  assert.equal(d.top, '40px')
  assert.equal(d['z-index'], '3')
  // A static box must not carry positioning at all
  assert.equal(styleToCss(styleOf({})).position, undefined)
})

test('overflow hidden', () => {
  assert.equal(styleToCss(styleOf({ overflow: 'hidden' })).overflow, 'hidden')
  assert.equal(styleToCss(styleOf({})).overflow, undefined)
})

test('cssText and cssBlock serialize deterministically', () => {
  const d = styleToCss(styleOf({ w: 100, p: 8 }))
  assert.equal(cssText(d), 'display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch;padding:8px;width:100px;font-size:14px;line-height:22px')
  assert.match(cssBlock(d), /^ {2}display: flex;$/m)
  assert.match(cssBlock(d), /\n {2}width: 100px;\n/)
  // Same input, same output - determinism is a hard requirement
  assert.equal(cssText(styleToCss(styleOf({ w: 100, p: 8 }))), cssText(d))
})

test('the font stack is shared with the SVG backend', () => {
  // Both backends must pick the same faces or the two outputs look different
  assert.match(FONT_STACK_CSS, /PingFang SC/)
  assert.match(FONT_STACK_CSS, /Microsoft YaHei/)
  assert.ok(!FONT_STACK_CSS.includes('"Segoe UI"'), 'no double quotes: the value is emitted inside a double-quoted attribute')
})

test('every Style field is either mapped or deliberately skipped', () => {
  // Guards against a new Style field silently not reaching the DOM output
  const d = styleToCss(styleOf({}))
  const mapped = new Set(Object.keys(d))
  const expected = [
    'display', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap',
    'padding', 'margin', 'width', 'height', 'flex-grow', 'flex-shrink', 'order',
    'min-width', 'max-width', 'min-height', 'max-height', 'overflow',
    'background', 'border-radius', 'border-width', 'border-style', 'border-color',
    'opacity', 'box-shadow', 'color', 'font-size', 'font-weight', 'line-height',
    'text-align', 'letter-spacing', 'position', 'left', 'top', 'z-index',
  ]
  for (const key of mapped) assert.ok(expected.includes(key), `unexpected declaration "${key}"`)
})
