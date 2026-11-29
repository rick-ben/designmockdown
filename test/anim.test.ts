import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderDomPage } from '../src/render/dom.ts'
import { emitReact } from '../src/render/react.ts'
import { renderSvg } from '../src/render/svg.ts'
import { ANIMATIONS, animationDecl, animationNames, collectAnims, keyframesCss } from '../src/core/anim.ts'

function parsed(source: string) {
  return parse(source, 'anim.test.dm')
}

const HEAD = `---
width: 400
height: 1200
---
@page P
`

const BOX = `${HEAD}@box {p=24}
  @anim fade-in
    duration: 400ms
    delay: 100ms`

test('an animation body is harvested and does not render', () => {
  const page = parsed(BOX)
  const box = page.children[0] as { anims?: Record<string, unknown>; children: unknown[] }
  assert.deepEqual(Object.keys(box.anims ?? {}), ['fade-in'])
  // The scratch holder must be gone, or layout would render it as an extra box
  assert.equal(box.children.length, 0)
})

test('animation overrides are typed', () => {
  const page = parsed(BOX)
  const box = page.children[0] as { anims: Record<string, Record<string, unknown>> }
  assert.equal(box.anims['fade-in'].duration, '400ms')
  assert.equal(box.anims['fade-in'].delay, '100ms')
})

test('the animation shorthand carries the overrides', () => {
  assert.equal(
    animationDecl('fade-in', { duration: '400ms', delay: '100ms' }),
    'fade-in 400ms ease-out 100ms both',
  )
})

test('the animation shorthand falls back to the built-in defaults', () => {
  assert.equal(animationDecl('fade-in', {}), 'fade-in 300ms ease-out 0ms both')
})

test('an unknown animation name yields no declaration', () => {
  // A typo must not emit a broken animation that silently does nothing in the browser
  assert.equal(animationDecl('fade-inn', {}), undefined)
})

test('every built-in animation has a keyframe body', () => {
  for (const [name, def] of Object.entries(ANIMATIONS)) {
    assert.ok(def.frames.includes('from {'), `${name} needs a from frame`)
    assert.match(def.duration, /^\d+ms$/, `${name} needs a duration in ms`)
  }
})

test('keyframesCss emits only the animations actually used', () => {
  const css = keyframesCss(['fade-in', 'slide-up'])
  assert.ok(css.includes('@keyframes fade-in'))
  assert.ok(css.includes('@keyframes slide-up'))
  assert.ok(!css.includes('@keyframes scale-in'))
})

test('keyframesCss skips unknown names', () => {
  assert.equal(keyframesCss(['nope']), '')
  assert.equal(keyframesCss([]), '')
})

test('collectAnims lists every declared animation once, in order', () => {
  const src = `${HEAD}@box {p=8}\n  @anim fade-in\n    duration: 100ms\n@text t\n@box {p=8}\n  @anim slide-up\n    duration: 100ms\n  @anim fade-in\n    duration: 200ms`
  assert.deepEqual(collectAnims(parsed(src)), ['fade-in', 'slide-up'])
})

test('a page with no animations collects nothing', () => {
  assert.deepEqual(collectAnims(parsed(`${HEAD}@text plain`)), [])
})

test('an animation must be nested inside a component', () => {
  assert.throws(() => parsed(`${HEAD}@anim fade-in\n  duration: 100ms`), /must be nested inside a component/)
})

test('a duplicate animation name is rejected', () => {
  assert.throws(
    () => parsed(`${HEAD}@box {p=8}\n  @anim fade-in\n    duration: 100ms\n  @anim fade-in\n    duration: 200ms`),
    /already defined/,
  )
})

test('an invalid animation name is rejected', () => {
  assert.throws(() => parsed(`${HEAD}@box {p=8}\n  @anim FadeIn\n    duration: 100ms`), /invalid animation name/)
})

test('a malformed override line is rejected', () => {
  assert.throws(() => parsed(`${HEAD}@box {p=8}\n  @anim fade-in\n    not a pair`), /invalid animation override/)
})

test('a non-text line inside an animation body is rejected', () => {
  assert.throws(() => parsed(`${HEAD}@box {p=8}\n  @anim fade-in\n    @text nope`), /invalid line inside @anim/)
})

test('the DOM backend emits the animation and its keyframes', () => {
  const page = parsed(BOX)
  const r = resolve(page)
  const html = renderDomPage(page, r.theme, r.canvas, { baseDir: '.' })
  assert.ok(html.includes('animation:fade-in 400ms ease-out 100ms both'), 'the shorthand must reach the element')
  assert.ok(html.includes('@keyframes fade-in'), 'the keyframes must be in the stylesheet')
})

test('the React backend emits the animation and exports the keyframes', () => {
  const page = parsed(BOX)
  const r = resolve(page)
  const tsx = emitReact(page, r.theme, r.canvas, { baseDir: '.' })
  assert.ok(tsx.includes('animation: "fade-in 400ms ease-out 100ms both"'), 'the shorthand must reach the element')
  assert.ok(tsx.includes('export const keyframesCss'), 'keyframes cannot live in an inline style')
  assert.ok(tsx.includes('@keyframes fade-in'))
})

test('the SVG backend stays a still image unless asked otherwise', () => {
  // A design draft is a still image: the default must not drift, which is what the golden hashes pin
  const page = parsed(BOX)
  const r = resolve(page)
  const svg = renderSvg(page, r.theme, r.canvas)
  assert.ok(!svg.includes('@keyframes'))
  assert.ok(!svg.includes('<animate'))
  assert.equal(renderSvg(page, r.theme, r.canvas, { animate: false }), svg, 'animate:false must be byte-identical')
})

test('animate:true puts the keyframes in the document and the shorthand on an inner group', () => {
  const page = parsed(BOX)
  const r = resolve(page)
  const svg = renderSvg(page, r.theme, r.canvas, { animate: true })
  assert.ok(svg.includes('@keyframes fade-in'), 'the keyframes must reach the document')
  assert.ok(svg.includes('animation:fade-in 400ms ease-out 100ms both'), 'the shorthand must reach the box')
  // The animation wraps the box's content instead of sitting on it, so the CSS transform it
  // interpolates never replaces the layout translate()
  assert.match(svg, /<g transform="translate\([^"]*\)"><g style="animation:/)
  assert.ok(svg.includes('transform-origin:center'))
})

test('animate:true changes nothing on a page without @anim', () => {
  const page = parsed(`${HEAD}@text plain`)
  const r = resolve(page)
  assert.equal(renderSvg(page, r.theme, r.canvas, { animate: true }), renderSvg(page, r.theme, r.canvas))
})

test('a page without animations emits no keyframes', () => {
  const page = parsed(`${HEAD}@text plain`)
  const r = resolve(page)
  const html = renderDomPage(page, r.theme, r.canvas, { baseDir: '.' })
  assert.ok(!html.includes('@keyframes'))
})

test('an unknown animation name emits no declaration', () => {
  const src = `${HEAD}@box {p=8}\n  @anim fade-inn\n    duration: 100ms`
  const page = parsed(src)
  const r = resolve(page)
  const html = renderDomPage(page, r.theme, r.canvas, { baseDir: '.' })
  assert.ok(!html.includes('animation:fade-inn'))
  assert.ok(!html.includes('@keyframes'))
})

test('an animation survives @define expansion', () => {
  // The template is cloned, so the anims map must be cloned too
  const src = `${HEAD}@define card\n  @box {p=16}\n    @anim fade-in\n      duration: 200ms\n@card\n@card`
  const page = parsed(src)
  const r = resolve(page)
  const [a, b] = r.page.children as { anims?: Record<string, unknown> }[]
  assert.deepEqual(Object.keys(a.anims ?? {}), ['fade-in'])
  assert.deepEqual(Object.keys(b.anims ?? {}), ['fade-in'])
})

test('animation output is deterministic', () => {
  const a = parsed(BOX)
  const b = parsed(BOX)
  const ra = resolve(a)
  const rb = resolve(b)
  assert.equal(
    renderDomPage(a, ra.theme, ra.canvas, { baseDir: '.' }),
    renderDomPage(b, rb.theme, rb.canvas, { baseDir: '.' }),
  )
})

test('animationNames covers the documented set', () => {
  assert.ok(animationNames().includes('fade-in'))
  assert.ok(animationNames().includes('slide-up'))
  assert.ok(animationNames().includes('scale-in'))
})
