import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import type { AnyNode, ComponentNode, PageNode } from '../src/core/ast.ts'

function page(source: string): PageNode {
  return parse(source, 'cf.test.dm')
}

function resolved(source: string) {
  return resolve(page(source))
}

/** Every node in the expanded tree, depth-first */
function flat(root: AnyNode): AnyNode[] {
  const out: AnyNode[] = []
  const walk = (n: AnyNode): void => {
    out.push(n)
    if (n.type === 'page' || n.type === 'section' || n.type === 'component' || n.type === 'if' || n.type === 'for') {
      for (const c of n.children) walk(c)
      for (const list of Object.values(n.slots)) for (const c of list) walk(c)
    }
  }
  walk(root)
  return out
}

function comps(root: AnyNode, name: string): ComponentNode[] {
  return flat(root).filter((n): n is ComponentNode => n.type === 'component' && n.name === name)
}

/** `@text` is a component, not a TextNode - filter by name, not by node type */
function texts(root: AnyNode): string[] {
  return comps(root, 'text').map((n) => n.content)
}

const HEAD = `---
width: 400
height: 1200
data:
  user:
    name: 林韵
    active: true
    age: 28
  metrics:
    - label: 日活
      value: 12847
    - label: 新增
      value: 342
    - label: 留存
      value: 68
  tags:
    - 设计
    - 前端
  empty: []
---
@page P
`

test('the data block parses into the page scope', () => {
  const data = page(HEAD).meta.data as {
    user: { name: string; age: number; active: boolean }
    metrics: unknown[]
    tags: string[]
  }
  assert.equal(data.user.name, '林韵')
  assert.equal(data.user.age, 28)
  assert.equal(data.user.active, true)
  assert.equal(data.metrics.length, 3)
  assert.deepEqual(data.tags, ['设计', '前端'])
})

test('{} interpolation works in text and attributes', () => {
  const svg = renderSvg(...svgArgs(`${HEAD}@text 你好，{user.name}\n@text 年龄 {user.age}`))
  assert.ok(svg.includes('你好，林韵'))
  assert.ok(svg.includes('年龄 28'))
})

test('a single-reference attribute keeps its numeric type', () => {
  // value={m.value} must stay a number, otherwise components comparing it numerically break
  const r = resolved(`${HEAD}@for m in metrics\n  @stat {label=m.label, value=m.value}`)
  const stats = comps(r.page, 'stat')
  assert.equal(stats.length, 3)
  assert.equal(stats[0].attrs.value, 12847)
  assert.equal(typeof stats[0].attrs.value, 'number')
})

test('@for expands one clone per item', () => {
  const r = resolved(`${HEAD}@for m in metrics\n  @stat {label=m.label, value=m.value}`)
  const stats = comps(r.page, 'stat')
  assert.equal(stats.length, 3)
  assert.deepEqual(
    stats.map((s) => String(s.attrs.label)),
    ['日活', '新增', '留存'],
  )
})

test('@for clones get unique, deterministic ids', () => {
  // Ids anchor animation targets, event binding, test selectors and presence - a collision is a bug
  const r = resolved(`${HEAD}@for m in metrics\n  @stat {label=m.label}`)
  const ids = flat(r.page).map((n) => n.id)
  assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids.join(', ')}`)
  assert.ok(ids.some((id) => /^stat-\d+-m-0$/.test(id)), `expected a m-0 clone, got ${ids.join(', ')}`)
  assert.ok(ids.some((id) => /^stat-\d+-m-2$/.test(id)), `expected a m-2 clone, got ${ids.join(', ')}`)
})

test('@for over an empty list renders nothing', () => {
  const r = resolved(`${HEAD}@for x in empty\n  @text never`)
  assert.equal(texts(r.page).length, 0)
})

test('@for over a delimited string splits into items', () => {
  const r = resolved(`${HEAD}@for t in "设计|前端|协作"\n  @text {t}`)
  assert.deepEqual(texts(r.page), ['设计', '前端', '协作'])
})

test('@if keeps the branch when the condition is truthy', () => {
  const r = resolved(`${HEAD}@if {user.active}\n  @text 已激活`)
  assert.deepEqual(texts(r.page), ['已激活'])
})

test('@if drops the whole subtree when the condition is falsy', () => {
  const r = resolved(`${HEAD}@if {user.age > 100}\n  @text 不该出现\n  @text 也不该出现`)
  assert.deepEqual(texts(r.page), [])
})

test('@if supports comparisons and logic', () => {
  const truthy = [`user.age > 18`, `user.age >= 28`, `user.age == 28`, `user.active && user.age > 18`, `user.name == "林韵"`]
  const falsy = [`user.age < 18`, `user.age != 28`, `!user.active`, `user.active && user.age > 100`]
  for (const cond of truthy) {
    const r = resolved(`${HEAD}@if {${cond}}\n  @text x`)
    assert.equal(texts(r.page).length, 1, `${cond} should be truthy`)
  }
  for (const cond of falsy) {
    const r = resolved(`${HEAD}@if {${cond}}\n  @text x`)
    assert.equal(texts(r.page).length, 0, `${cond} should be falsy`)
  }
})

test('nested @for inside @for', () => {
  const src = `${HEAD}@for m in metrics\n  @text {m.label}\n  @for t in tags\n    @text {m.label}-{t}`
  const r = resolved(src)
  const all = texts(r.page)
  assert.equal(all.length, 3 + 3 * 2)
  assert.ok(all.includes('日活-设计'))
  assert.ok(all.includes('留存-前端'))
})

test('@for inside a slot still expands', () => {
  const src = `${HEAD}@input {ph=搜索}\n  @for t in tags\n    @button {slot=append} {t}`
  const r = resolved(src)
  const input = flat(r.page).find((n) => n.type === 'component' && n.name === 'input')
  assert.ok(input && input.type === 'component')
  assert.equal(input.slots.append?.length, 2, 'the slot must hold one button per tag')
})

test('a missing variable keeps the original text and warns', () => {
  // A half-finished draft must still render
  const r = resolved(`${HEAD}@text 你好，{user.nope}\n@text {also.missing}`)
  assert.deepEqual(texts(r.page), ['你好，{user.nope}', '{also.missing}'])
  assert.equal(r.warnings.length, 2)
  assert.match(r.warnings[0], /could not be evaluated/)
})

test('a missing @for collection renders nothing and warns', () => {
  const r = resolved(`${HEAD}@for x in nope\n  @text x`)
  assert.equal(texts(r.page).length, 0)
  assert.equal(r.warnings.length, 1)
})

test('a non-list @for collection warns instead of crashing', () => {
  const r = resolved(`${HEAD}@for x in user.age\n  @text x`)
  assert.equal(texts(r.page).length, 0)
  assert.match(r.warnings[0] ?? '', /is not a list/)
})

test('|| provides a fallback for missing values', () => {
  const svg = renderSvg(...svgArgs(`${HEAD}@text {user.nope || "匿名"}`))
  assert.ok(svg.includes('匿名'))
})

test('control flow renders end to end', () => {
  const src = `${HEAD}@if {user.active}\n  @text 活跃用户\n@for m in metrics\n  @stat {label=m.label, value=m.value}`
  const svg = renderSvg(...svgArgs(src))
  assert.match(svg, /^<svg xmlns/)
  assert.ok(svg.includes('活跃用户'))
  assert.ok(svg.includes('日活') && svg.includes('留存'))
})

test('a hyphenated literal is not mistaken for a subtraction', () => {
  // Regression: `looksLikePath` allowed hyphens, but the expression parser treats `-` as an
  // operator, so `name=chevron-right` evaluated as `chevron - right` -> null and the attribute
  // was silently blanked. Every icon in settings.dm rendered as the "?" fallback because of it.
  const r = resolved(`${HEAD}@icon {name=chevron-right, size=20, color=text3}`)
  const icon = comps(r.page, 'icon')[0]
  assert.equal(icon.attrs.name, 'chevron-right')
  assert.equal(icon.attrs.color, 'text3')
})

test('literals that merely look like paths survive untouched', () => {
  // A bare path is shorthand for a data reference, but only when it actually resolves
  const r = resolved(`${HEAD}@box {bg=surface, color=text2, ph=Search, tone=neutral}`)
  const box = comps(r.page, 'box')[0]
  assert.equal(box.attrs.bg, 'surface')
  assert.equal(box.attrs.color, 'text2')
  assert.equal(box.attrs.ph, 'Search')
  assert.equal(box.attrs.tone, 'neutral')
})

test('a bare path still resolves when the name exists in the scope', () => {
  const src = `---
width: 400
height: 1200
data:
  metrics:
    - label: 日活
      value: 12847
---
@page P
@for m in metrics
  @stat {label=m.label, value=m.value}`
  const r = resolved(src)
  const stat = comps(r.page, 'stat')[0]
  assert.equal(stat.attrs.label, '日活')
  assert.equal(stat.attrs.value, 12847)
})

test('expansion is idempotent for a page without control flow', () => {
  const src = `${HEAD}@text plain`
  const a = resolved(src)
  const b = resolve(a.page)
  assert.equal(texts(b.page).length, 1)
  assert.equal(b.warnings.length, 0)
})

function svgArgs(source: string): [PageNode, Parameters<typeof renderSvg>[1], { width: number; height: number }] {
  const p = page(source)
  const { theme, canvas } = resolve(p)
  return [p, theme, canvas]
}
