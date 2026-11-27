import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { renderSvg } from '../src/render/svg.ts'
import { getComponent, hasComponent } from '../src/components/registry.ts'
import type { LayoutBox } from '../src/layout/types.ts'

const NEW = ['scroll', 'stack', 'sidebar', 'form', 'tabs', 'accordion', 'alert', 'loading', 'svg']

function layout(source: string): LayoutBox {
  const page = parse(source, 'extra.test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas)
}

function render(source: string): string {
  const page = parse(source, 'extra.test.dm')
  const { theme, canvas } = resolve(page)
  return renderSvg(page, theme, canvas)
}

const HEAD = '---\nwidth: 400\nheight: 1200\n---\n\n@page P\n\n'

test('every component from the plan is registered', () => {
  for (const name of NEW) {
    assert.ok(hasComponent(name), `@${name} must be registered`)
  }
})

test('@scroll has a fixed height and clips its content', () => {
  const b = layout(`${HEAD}@scroll {h=80}\n  @text one\n  @text two\n  @text three\n  @text four`).children[0]
  assert.equal(b.height, 80)
  assert.equal(b.style.overflow, 'hidden')
  const svg = render(`${HEAD}@scroll {h=80}\n  @text one\n  @text two\n  @text three\n  @text four`)
  assert.ok(svg.includes(`clip-path="url(#cl-${b.id})"`), 'overflow=hidden must emit a clip-path')
})

test('@stack overlaps its children', () => {
  const b = layout(`${HEAD}@stack {w=200, h=120}\n  @card {p=12} bottom\n  @card {p=12} top`).children[0]
  assert.equal(b.children.length, 2)
  assert.equal(b.children[0].x, b.children[1].x)
  assert.equal(b.children[0].y, b.children[1].y)
})

test('@sidebar splits into a panel and a main area', () => {
  const b = layout(
    `${HEAD}@sidebar {panel=200}\n  @text Nav one\n  @box {slot=main, p=16}\n    @text Main area`,
  ).children[0]
  const nav = b.children.find((c) => c.kind === 'text')
  const main = b.children.find((c) => c.kind === 'box')
  assert.ok(nav && main)
  assert.equal(nav.x, 12, 'panel content starts at the panel padding')
  assert.equal(main.x, 200, 'the main area starts at the panel edge')
  assert.ok(main.width > 0, 'the main area must get the remaining width, not 0')
})

test('@form reserves space above labelled fields', () => {
  const b = layout(`${HEAD}@form {gap=12}\n  @input {label=手机号}\n  @input {label=验证码}\n  @button Go`).children[0]
  const [first, second, third] = b.children
  assert.equal(first.style.extra.labelH, 19)
  assert.equal(first.y, 19, 'the first field starts below its caption')
  assert.equal(second.y, 19 + first.height + 12 + 19)
  assert.equal(third.style.extra.labelH, undefined, 'a field without label= earns no caption space')
  const svg = render(`${HEAD}@form {gap=12}\n  @input {label=手机号}`)
  assert.ok(svg.includes('手机号'), 'the caption must be drawn')
})

test('@tabs underlines the active item', () => {
  const svg = render(`${HEAD}@tabs {items=概览|详情|设置, active=1, w=full}`)
  assert.ok(svg.includes('概览') && svg.includes('详情') && svg.includes('设置'))
  const b = layout(`${HEAD}@tabs {items=概览|详情|设置, active=1, w=full}`).children[0]
  assert.equal(b.height, 40)
})

test('@accordion gives the open item a taller row', () => {
  const b = layout(`${HEAD}@accordion {items=第一节|第二节, open=0, w=full}`).children[0]
  // intrinsic is the content height (44 collapsed + 76 expanded); the engine adds the 12px padding
  assert.equal(b.height, 44 + 76 + 24, 'one collapsed row plus one expanded row plus padding')
  const svg = render(`${HEAD}@accordion {items=第一节|第二节, open=0, w=full}`)
  assert.ok(svg.includes('第一节'))
})

test('@alert renders a tone and places its close slot', () => {
  const source = `${HEAD}@alert 保存成功 {tone=success}\n  @icon-button {slot=close, icon=x, w=24, h=24}`
  const page = parse(source, 'extra.test.dm')
  const { theme, canvas } = resolve(page)
  const b = layoutPage(page, theme, canvas).children[0]
  assert.equal(b.kind, 'alert')
  const close = b.slots.close?.[0]
  assert.ok(close, 'the close slot must be measured')
  // Slots are positioned by the component's render function, so drive it directly
  getComponent('alert')!.render(b, { theme, defs: [], uid: (p) => p, interactive: false, editMode: false, baseDir: process.cwd() })
  assert.ok(close.x > 300, 'the close button hugs the right edge of a 400px canvas')
  assert.ok(render(source).includes('保存成功'))
})

test('@loading renders a spinner and caption', () => {
  const b = layout(`${HEAD}@loading 加载中`).children[0]
  assert.equal(b.kind, 'loading')
  assert.ok(b.width > 0, 'the caption must contribute to the intrinsic width')
  const svg = render(`${HEAD}@loading 加载中`)
  assert.ok(svg.includes('animateTransform'), 'the spinner must actually spin')
  assert.ok(svg.includes('加载中'))
})

test('@svg takes its natural size from the viewBox and scales to w/h', () => {
  const src = `${HEAD}@svg {w=48, h=48, color=brand} <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L2 22h20L12 2z"/></svg>`
  const b = layout(src).children[0]
  assert.equal(b.width, 48)
  assert.equal(b.height, 48)
  const svg = render(src)
  assert.ok(svg.includes('M12 2L2 22h20L12 2z'), 'the raw markup must be inlined')
  assert.match(svg, /scale\(2\)/, 'a 48px box around a 24px viewBox scales by 2')
})

test('@svg without w/h falls back to the viewBox size', () => {
  // Intrinsic size applies where children hug their content: rows, slots and abs positioning
  const b = layout(`${HEAD}@row\n  @svg <svg viewBox="0 0 32 16"><rect width="32" height="16"/></svg>`).children[0].children[0]
  assert.equal(b.width, 32)
  assert.equal(b.height, 16)
})

test('every new component renders without throwing', () => {
  const source = `${HEAD}@scroll {h=60}\n  @text a
@stack {w=120, h=60}
  @card {p=8} x
@sidebar {panel=160}
  @text nav
  @box {slot=main} main
@form
  @input {label=L}
@tabs {items=A|B}
@accordion {items=A|B}
@alert hi {tone=warning}
@loading busy
@svg {w=16, h=16} <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/></svg>`
  const svg = render(source)
  assert.match(svg, /^<svg xmlns/)
  assert.match(svg, /<\/svg>$/)
})

test('a container keeps its inline title even with no explicit children', () => {
  // Regression: `@card 标题` took the leaf path (childNodes.length === 0), which returned before the
  // synthesized text box was created, so the title was dropped silently
  const b = layout(`${HEAD}@card 卡片标题 {p=16}`).children[0]
  assert.equal(b.children.length, 1, 'the inline title must become a text child')
  assert.equal(b.children[0].text, '卡片标题')
  assert.ok(b.children[0].height > 0, 'the title must be measured or it renders nothing')
  assert.ok(b.height > 32, 'the title must contribute to the card height')
  assert.ok(render(`${HEAD}@card 卡片标题 {p=16}`).includes('卡片标题'))
})

test('a component that draws its own text is not duplicated', () => {
  // textAsChild is opt-in; button/stat/navbar read box.text themselves
  for (const [src, label] of [
    [`@button 按钮文字`, '按钮文字'],
    [`@stat 指标 {value=1}`, '指标'],
    [`@navbar 导航`, '导航'],
    [`@badge 9`, '9'],
  ] as const) {
    const svg = render(`${HEAD}${src}`)
    const count = svg.split(`>${label}<`).length - 1
    assert.equal(count, 1, `${src} must draw its label exactly once, got ${count}`)
  }
})

test('page and section titles never take layout space', () => {
  // They are grouping markers the renderer does not draw, so they must not earn a gap either
  const root = layout(`${HEAD}@section 空标题\n\n@text body`).children[0]
  assert.equal(root.kind, 'section')
  assert.equal(root.children.length, 1, 'the section title must not become a child')
  assert.equal(root.children[0].y, 0)
})

test('@calendar draws every day of the month it is told about', () => {
  // A fixed five-week grid silently dropped the 29th-31st: the calendar looked complete while
  // losing days, and 30-day months still showed a stray 31st.
  const long = render(`${HEAD}@calendar {w=343, days=31}`)
  assert.ok(long.includes('>31</text>'), 'a 31-day month must show the 31st')
  const short = render(`${HEAD}@calendar {w=343, days=30}`)
  assert.ok(short.includes('>30</text>'), 'a 30-day month must show the 30th')
  assert.ok(!short.includes('>31</text>'), 'a 30-day month must not show a 31st')
})

test('@calendar needs a tall box to fit six weeks', () => {
  // The day cells run in whole weeks: a short box must not clip a row in half
  const b = layout(`${HEAD}@calendar {w=343, h=260}`).children[0]
  const svg = render(`${HEAD}@calendar {w=343, h=260}`)
  const lines = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*>(\d+)<\/text>/g)].map((m) => Number(m[1]))
  assert.ok(Math.max(...lines) <= b.height, 'no day may be drawn outside the box')
})

test('@menu marks the active item', () => {
  // Without it a menu is indistinguishable from a plain list
  const svg = render(`${HEAD}@menu {items=概览|订单|设置, active=0}`)
  assert.ok(svg.includes('font-weight="600"'), 'the active label must be emphasised')
  const none = render(`${HEAD}@menu {items=概览|订单|设置}`)
  assert.ok(!none.includes('font-weight="600"'), 'no active index means no emphasis')
})

test('@icon centres its glyph inside a stretched box', () => {
  // A column stretches children to the content width, so an icon routinely lands in a box wider
  // than itself. Drawing from the box origin pinned the glyph to the left edge: the login logo and
  // the sidebar mark both looked broken that way.
  const wide = render(`${HEAD}@box {w=56, h=56}\n  @icon {name=star, size=28}`)
  assert.ok(wide.includes('translate(14,0)'), 'a 28px glyph in a 56px box must shift 14px')
  // In a row the icon keeps its intrinsic width, so there is nothing to compensate
  const exact = render(`${HEAD}@row {gap=8}\n  @icon {name=star, size=20}`)
  assert.ok(exact.includes('translate(0,0)"><g transform="scale('), 'a fitted icon must not be shifted')
})

