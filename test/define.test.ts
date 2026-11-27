import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { allTargets } from '../src/workbench/select.ts'

function resolved(source: string) {
  const page = parse(source, 'define.test.dm')
  return resolve(page)
}

/** Flatten the tree into `type:name:content` strings for structural assertions */
function flat(node: Record<string, unknown>): string[] {
  const out: string[] = [`${node.type}:${node.name ?? ''}:${node.content ?? ''}`]
  for (const c of (node.children ?? []) as Record<string, unknown>[]) out.push(...flat(c))
  return out
}

const HEAD = `---
width: 400
height: 1200
---
@page P
`

test('a definition is collected and does not render itself', () => {
  const page = parse(`${HEAD}@define card\n  @box {p=16}\n    @text hi`, 't.dm')
  assert.deepEqual(Object.keys(page.defs ?? {}), ['card'])
  // The definition must not appear in the page body
  assert.equal(page.children.length, 0)
})

test('a usage expands into the template body', () => {
  const r = resolved(`${HEAD}@define card\n  @box {p=16, bg=bg}\n    @text hello\n@card`)
  const kids = r.page.children
  assert.equal(kids.length, 1)
  assert.equal(kids[0].type, 'component')
  assert.equal((kids[0] as { name: string }).name, 'box')
  assert.equal((kids[0] as { attrs: Record<string, unknown> }).attrs.p, 16)
})

test('the caller attributes reach the template root', () => {
  const r = resolved(`${HEAD}@define card\n  @box {p=16}\n    @text hi\n@card {p=32, bg=surface}`)
  const root = r.page.children[0] as { attrs: Record<string, unknown> }
  assert.equal(root.attrs.p, 32, 'the caller wins over the template default')
  assert.equal(root.attrs.bg, 'surface')
})

test('a {{name}} placeholder becomes the caller text', () => {
  // {{label}} is the template placeholder syntax: the caller's label goes here
  const r = resolved(`${HEAD}@define stat\n  @box {gap=4}\n    @text {{label}} {size=sm}\n    @text {{value}} {size=xxl}\n@stat {label=日活, value=12847}`)
  const box = r.page.children[0] as { children: { content: string }[] }
  assert.equal(box.children[0].content, '日活')
  assert.equal(box.children[1].content, '12847')
})

test('two usages of the same template are independent', () => {
  const r = resolved(
    `${HEAD}@define stat\n  @box {gap=4}\n    @text {{label}} {size=sm}\n    @text {{value}} {size=xxl}\n@stat {label=日活, value=12847}\n@stat {label=留存, value=64}`,
  )
  const [a, b] = r.page.children as { children: { content: string }[] }[]
  assert.equal(a.children[0].content, '日活')
  assert.equal(a.children[1].content, '12847')
  assert.equal(b.children[0].content, '留存')
  assert.equal(b.children[1].content, '64')
})

test('a consumed placeholder does not linger on the root', () => {
  // `label` is not a box attribute; leaving it there would trip the unknown-attribute warning
  const r = resolved(`${HEAD}@define stat\n  @box {gap=4}\n    @text {{label}} {size=sm}\n@stat {label=日活}`)
  const root = r.page.children[0] as { attrs: Record<string, unknown> }
  assert.ok(!('label' in root.attrs), 'the placeholder key must be consumed, not passed through')
  assert.deepEqual(r.warnings, [])
})

test('a real boolean flag still works as a flag', () => {
  // {primary} is a single brace, so it stays an attribute - only {{...}} is a placeholder
  const r = resolved(`${HEAD}@define btn\n  @button {primary} 提交\n@btn`)
  const root = r.page.children[0] as { name: string; attrs: Record<string, unknown> }
  assert.equal(root.name, 'button')
  assert.equal(root.attrs.primary, true)
})

test('a placeholder may sit inside surrounding text', () => {
  const r = resolved(`${HEAD}@define row\n  @text 当前：{{name}} {size=sm}\n@row {name=林韵}`)
  assert.equal((r.page.children[0] as { content: string }).content, '当前：林韵')
})

test('an explicit #id on the usage survives', () => {
  // `#id` is only extracted when the tail has real content besides it (M1 rule), so the usage
  // carries inline text as well
  const r = resolved(`${HEAD}@define card\n  @box {p=16}\n    @text hi\n@card #hero 标题`)
  assert.equal((r.page.children[0] as { id: string }).id, 'hero')
})

test('inline content on the usage replaces the template text', () => {
  const r = resolved(`${HEAD}@define card\n  @box {p=16}\n    @text placeholder\n@card 覆盖文本`)
  const box = r.page.children[0] as { children: { content: string }[] }
  assert.equal(box.children[0].content, '覆盖文本')
})

test('a template may contain control flow', () => {
  const src = `---
width: 400
height: 1200
data:
  rows:
    - 甲
    - 乙
---
@page P
@define list\n  @box {gap=4}\n    @for r in rows\n      @text {{r}}\n@list`
  const r = resolved(src)
  const texts = flat(r.page as never).filter((s) => s.startsWith('component:text'))
  assert.ok(texts.some((t) => t.includes('甲')))
  assert.ok(texts.some((t) => t.includes('乙')))
})

test('a template may reference the data scope', () => {
  const src = `---
width: 400
height: 1200
data:
  user:
    name: 林韵
---
@page P
@define card\n  @box {p=16}\n    @text 当前用户：{user.name}\n@card`
  const page = parse(src, 't.dm')
  const r = resolve(page)
  const svg = renderSvg(page, r.theme, r.canvas)
  assert.ok(svg.includes('林韵'), 'the data reference inside a template must resolve')
})

test('a self-referential definition is rejected', () => {
  assert.throws(() => resolved(`${HEAD}@define loop\n  @loop\n@loop`), /expands into itself/)
})

test('a mutual cycle is rejected', () => {
  assert.throws(() => resolved(`${HEAD}@define a\n  @b\n@define b\n  @a\n@a`), /expands into itself/)
})

test('a duplicate definition is rejected', () => {
  assert.throws(() => resolved(`${HEAD}@define card\n  @box {p=16}\n@define card\n  @box {p=8}`), /already defined/)
})

test('an invalid definition name is rejected', () => {
  assert.throws(() => resolved(`${HEAD}@define Card\n  @box {p=16}`), /invalid component name/)
  assert.throws(() => resolved(`${HEAD}@define 1bad\n  @box {p=16}`), /invalid component name/)
})

test('a page without definitions is untouched', () => {
  const r = resolved(`${HEAD}@text plain`)
  assert.equal(r.page.children.length, 1)
  assert.equal((r.page.children[0] as { content: string }).content, 'plain')
})

test('definitions do not leak between files', () => {
  // Two files in the same process may define the same name
  const a = resolved(`${HEAD}@define card\n  @box {p=16}\n    @text A\n@card`)
  const b = resolved(`${HEAD}@define card\n  @box {p=8}\n    @text B\n@card`)
  assert.equal((a.page.children[0] as { attrs: Record<string, unknown> }).attrs.p, 16)
  assert.equal((b.page.children[0] as { attrs: Record<string, unknown> }).attrs.p, 8)
})

test('a defined component renders through the SVG backend', () => {
  const src = `${HEAD}@define stat\n  @box {p=16, bg=bg, rounded=lg, gap=4}\n    @text {{label}} {size=sm, color=text2}\n    @text {{value}} {size=xxl, weight=700}\n@stat {label=日活, value=12847}\n@stat {label=留存, value=64}`
  const page = parse(src, 't.dm')
  const r = resolve(page)
  const svg = renderSvg(page, r.theme, r.canvas)
  assert.ok(svg.includes('日活'))
  assert.ok(svg.includes('12847'))
  assert.ok(svg.includes('留存'))
  assert.ok(svg.includes('64'))
})

test('expansion is deterministic', () => {
  const src = `${HEAD}@define stat\n  @box {gap=4}\n    @text {{label}} {size=sm}\n@stat {label=日活}`
  assert.deepEqual(flat(resolved(src).page as never), flat(resolved(src).page as never))
})

test('an instance remembers which template it came from', () => {
  // The expanded root wears the template's component name (a feature-card looks like a card), so
  // the workbench cannot tell an instance from a hand-written card without this marker - and the
  // panel uses it to hide "转为组件" for something that already is a component.
  const page = parse(`${HEAD}@define feature-card
  @card {p=16}
    @text 今日精选
@feature-card`, 't.dm')
  const r = resolve(page)
  const target = allTargets(r.page).find((t) => t.define === 'feature-card')
  assert.ok(target, 'the call site must be an editable target')
  assert.equal(target.name, 'card', 'the node keeps the component the template expanded into')
})
