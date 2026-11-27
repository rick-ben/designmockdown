import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { applyState, collectStates } from '../src/core/state.ts'

function parsed(source: string) {
  return parse(source, 'state.test.dm')
}

const HEAD = `---
width: 400
height: 1200
---
@page P
`

// `disabled` and `loading` are real button attributes that change the render, so a state that
// overrides them is observable in the SVG output
const BTN = `${HEAD}@button 提交 {primary}
  @state hover
    loading: true
  @state active
    loading: true
  @state disabled
    disabled: true`

test('a state body is harvested into the component and does not render', () => {
  const page = parsed(BTN)
  const btn = page.children[0] as { states?: Record<string, unknown>; children: unknown[] }
  assert.deepEqual(Object.keys(btn.states ?? {}), ['hover', 'active', 'disabled'])
  // The scratch holder nodes must be gone, or layout would render them as extra boxes
  assert.equal(btn.children.length, 0)
})

test('state overrides are typed, not strings', () => {
  const page = parsed(BTN)
  const btn = page.children[0] as { states: Record<string, Record<string, unknown>> }
  assert.equal(btn.states.disabled.disabled, true, 'a boolean override must be a boolean')
  assert.equal(btn.states.hover.loading, true)
})

test('applying a state overlays it on the base attributes', () => {
  const page = parsed(BTN)
  applyState(page, 'disabled', [])
  const btn = page.children[0] as { attrs: Record<string, unknown> }
  assert.equal(btn.attrs.disabled, true, 'the state wins')
  assert.equal(btn.attrs.primary, true, 'untouched base attributes survive')
})

test('the base design is unchanged when no state is applied', () => {
  const page = parsed(BTN)
  const btn = page.children[0] as { attrs: Record<string, unknown> }
  assert.equal(btn.attrs.disabled, undefined)
  assert.equal(btn.attrs.primary, true)
})

test('an unknown state warns instead of silently exporting the base', () => {
  // A typo would otherwise look like a successful export of the wrong thing
  const warnings: string[] = []
  applyState(parsed(BTN), 'disbaled', warnings)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /no component declares state "disbaled"/)
})

test('a state applies to every component that declares it', () => {
  const src = `${HEAD}@button A {primary}\n  @state hover\n    loading: true\n@button B {ghost}\n  @state hover\n    loading: true`
  const page = parsed(src)
  applyState(page, 'hover', [])
  for (const child of page.children as { attrs: Record<string, unknown> }[]) {
    assert.equal(child.attrs.loading, true)
  }
})

test('a state only touches components that declare it', () => {
  const src = `${HEAD}@button A {primary}\n  @state hover\n    loading: true\n@text plain`
  const page = parsed(src)
  applyState(page, 'hover', [])
  assert.equal((page.children[0] as { attrs: Record<string, unknown> }).attrs.loading, true)
  assert.equal((page.children[1] as { attrs: Record<string, unknown> }).attrs.loading, undefined)
})

test('collectStates lists every declared state once, in order', () => {
  const src = `${HEAD}@button A {primary}\n  @state hover\n    loading: true\n  @state active\n    loading: true\n@text t\n@button B {ghost}\n  @state hover\n    loading: true`
  assert.deepEqual(collectStates(parsed(src)), ['hover', 'active'])
})

test('a page with no states collects nothing', () => {
  assert.deepEqual(collectStates(parsed(`${HEAD}@text plain`)), [])
})

test('a state must be nested inside a component', () => {
  assert.throws(() => parsed(`${HEAD}@state hover\n  loading: true`), /must be nested inside a component/)
})

test('a duplicate state name is rejected', () => {
  assert.throws(
    () => parsed(`${HEAD}@button x {primary}\n  @state hover\n    loading: true\n  @state hover\n    loading: true`),
    /already defined/,
  )
})

test('an invalid state name is rejected', () => {
  assert.throws(() => parsed(`${HEAD}@button x {primary}\n  @state Hover\n    loading: true`), /invalid state name/)
})

test('a malformed override line is rejected', () => {
  assert.throws(() => parsed(`${HEAD}@button x {primary}\n  @state hover\n    not a pair`), /invalid state override/)
})

test('a non-text line inside a state body is rejected', () => {
  assert.throws(() => parsed(`${HEAD}@button x {primary}\n  @state hover\n    @text nope`), /invalid line inside @state/)
})

test('resolve applies the requested state', () => {
  const page = parsed(BTN)
  const r = resolve(page, { state: 'active' })
  const btn = r.page.children[0] as { attrs: Record<string, unknown> }
  assert.equal(btn.attrs.loading, true)
})

test('resolve without a state keeps the base design', () => {
  const page = parsed(BTN)
  const r = resolve(page)
  const btn = r.page.children[0] as { attrs: Record<string, unknown> }
  assert.equal(btn.attrs.loading, undefined)
})

test('resolve warns on an unknown state', () => {
  const r = resolve(parsed(BTN), { state: 'nope' })
  assert.ok(r.warnings.some((w) => /no component declares state "nope"/.test(w)))
})

test('a state variant renders differently through the SVG backend', () => {
  const basePage = parsed(BTN)
  const base = resolve(basePage)
  const baseSvg = renderSvg(basePage, base.theme, base.canvas)

  const hoverPage = parsed(BTN)
  const hover = resolve(hoverPage, { state: 'disabled' })
  const hoverSvg = renderSvg(hoverPage, hover.theme, hover.canvas)

  assert.notEqual(baseSvg, hoverSvg, 'the disabled variant must actually look different')
  // A disabled button is drawn at 45% opacity
  assert.ok(hoverSvg.includes('opacity="0.45"'), 'the disabled variant must lower opacity')
  assert.ok(!baseSvg.includes('opacity="0.45"'), 'the base design must not')
})

test('a state override survives @define expansion', () => {
  // The template is cloned, so the state map must be cloned too or both instances would share it
  const src = `${HEAD}@define btn\n  @button {{label}} {primary}\n    @state disabled\n      disabled: true\n@btn {label=A}\n@btn {label=B}`
  const page = parsed(src)
  const r = resolve(page)
  const [a, b] = r.page.children as { states?: Record<string, unknown>; attrs: Record<string, unknown> }[]
  assert.deepEqual(Object.keys(a.states ?? {}), ['disabled'])
  assert.deepEqual(Object.keys(b.states ?? {}), ['disabled'])
  applyState(r.page, 'disabled', [])
  assert.equal(a.attrs.disabled, true)
  assert.equal(b.attrs.disabled, true)
})

test('state application is deterministic', () => {
  const a = parsed(BTN)
  const b = parsed(BTN)
  applyState(a, 'hover', [])
  applyState(b, 'hover', [])
  assert.deepEqual(a.children[0], b.children[0])
})
