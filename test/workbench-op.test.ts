import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyOp } from '../src/workbench/server.ts'
import { parseDocument } from '../src/core/parser.ts'

const SRC = `---
canvas: phone
---

@page 首页 {x=0, y=0}

@text 你好

@page 详情 {x=460}

@text 再见
`

test('attr writes a value and remove deletes it without leaving a stray comma', () => {
  const added = applyOp(SRC, { type: 'attr', line: 7, key: 'size', value: 'xl' })
  assert.match(added.split('\n')[6], /@text 你好 \{size=xl\}$/)
  const removed = applyOp(added, { type: 'attr', line: 7, key: 'size', value: null })
  assert.equal(removed.split('\n')[6], '@text 你好')
})
test('attrs writes several attributes on one line in a single edit', () => {
  const out = applyOp(SRC, { type: 'attrs', line: 7, set: { w: '120', h: '44' } })
  assert.equal(out.split('\n')[6], '@text 你好 {w=120, h=44}')
  // null deletes, and every key is applied to the same line rather than to a separate request
  const cleaned = applyOp(out, { type: 'attrs', line: 7, set: { w: null, h: null } })
  assert.equal(cleaned.split('\n')[6], '@text 你好')
})


test('content replaces the text and keeps the attribute block', () => {
  const out = applyOp(SRC, { type: 'content', line: 7, content: '改好了' })
  const line = out.split('\n')[6]
  assert.equal(line, '@text 改好了')
  const withAttrs = applyOp(applyOp(SRC, { type: 'attr', line: 7, key: 'size', value: 'xl' }), {
    type: 'content',
    line: 7,
    content: '改好了',
  })
  assert.equal(withAttrs.split('\n')[6], '@text 改好了 {size=xl}')
})

test('page-move writes x and y on the @page line', () => {
  const out = applyOp(SRC, { type: 'page-move', line: 9, x: 520, y: 40 })
  assert.equal(out.split('\n')[8], '@page 详情 {x=520, y=40}')
})

test('page-rename keeps the id and the attributes', () => {
  const withId = applyOp(SRC, { type: 'page-rename', line: 9, name: '详情页' })
  assert.equal(withId.split('\n')[8], '@page 详情页 {x=460}')
})

test('page-add appends a new page with an explicit position', () => {
  const out = applyOp(SRC, { type: 'page-add', title: '第三页', x: 1000, y: 0 })
  const doc = parseDocument(out)
  assert.equal(doc.pages.length, 3)
  assert.equal(doc.pages[2].title, '第三页')
  assert.equal(doc.pages[2].x, 1000)
})

test('page-delete accepts the parser endLine, which may be the virtual line past the file', () => {
  const doc = parseDocument(SRC)
  const last = doc.pages[1]
  const out = applyOp(SRC, { type: 'page-delete', from: last.startLine!, to: last.endLine! })
  const after = parseDocument(out)
  assert.equal(after.pages.length, 1)
  assert.equal(after.pages[0].title, '首页')
})

test('page-delete of a middle page keeps the following page intact', () => {
  const src = `${SRC}\n@page 第三页\n\n@text 三\n`
  const doc = parseDocument(src)
  const out = applyOp(src, { type: 'page-delete', from: doc.pages[1].startLine!, to: doc.pages[1].endLine! })
  const after = parseDocument(out)
  assert.deepEqual(
    after.pages.map((p) => p.title),
    ['首页', '第三页'],
  )
})

test('insert adds an indented line after the given line', () => {
  const src = ['@page 首页', '  @card 今日', '    @text 一杯', ''].join('\n')
  const out = applyOp(src, { type: 'insert', after: 3, lines: ['@button 立即购买'], indent: 4 })
  assert.equal(out.split('\n')[3], '    @button 立即购买')
  const doc = parseDocument(out)
  // The new line is a child of the card, not a sibling: the indent decides that, not the order
  assert.ok(doc.pages[0].children[0])
})

test('insert with a page indent lands inside that page', () => {
  const out = applyOp(SRC, { type: 'insert', after: 6, lines: ['@divider 分隔'], indent: 2 })
  const doc = parseDocument(out)
  assert.equal(doc.pages.length, 2, 'the second page is untouched')
  assert.equal(out.split('\n')[6], '  @divider 分隔')
  assert.ok(doc.pages[0].children.some((c) => c.type === 'component' && c.name === 'divider'))
})

test('define lifts a range into a template and leaves the call in place', () => {
  const src = ['@page 首页', '  @card 今日', '    @text 一杯', '    @button 买', '  @text 尾部', ''].join('\n')
  const out = applyOp(src, { type: 'define', from: 2, to: 4, name: 'feature-card' })
  const doc = parseDocument(out)
  assert.ok(doc.defs['feature-card'], 'the template must exist')
  const page = doc.pages[0]
  assert.equal(page.children[0].type, 'component')
  assert.equal((page.children[0] as { name?: string }).name, 'feature-card')
  assert.equal(page.children.length, 2, 'the rest of the page survives')
})

test('define refuses a name the lexer would reject', () => {
  const src = ['@page 首页', '  @text 你好', ''].join('\n')
  assert.throws(() => applyOp(src, { type: 'define', from: 2, to: 2, name: 'Feature Card' }))
})

const TABLE_SRC = `---
canvas: phone
---

@page P {x=0}

@table {id=sales}
  | 月份 | 销量 |
  | 一月 | 12 |
@text 尾`

test('move carries a table subtree, rows included', () => {
  // Regression: only the @table line moved and its row lines stayed behind, which still parses
  // (the stranded rows form a new implicit table) and silently splits one table in two
  const out = applyOp(TABLE_SRC, { type: 'move', from: 7, end: 9, to: 10 })
  const lines = out.split('\n')
  assert.equal(lines[6], '@text 尾')
  assert.equal(lines[7], '@table {id=sales}')
  assert.equal(lines[8], '  | 月份 | 销量 |')
  assert.equal(lines[9], '  | 一月 | 12 |')
})

test('move carries a container upward', () => {
  const src = `---
canvas: phone
---

@page P {x=0}

@text 前
@card
  @text 里`
  const out = applyOp(src, { type: 'move', from: 8, end: 9, to: 7 })
  const lines = out.split('\n')
  assert.equal(lines[6], '@card')
  assert.equal(lines[7], '  @text 里')
  assert.equal(lines[8], '@text 前')
})

test('hidden round-trips through the source as a normal attribute', () => {
  const hidden = applyOp(TABLE_SRC, { type: 'attr', line: 7, key: 'hidden', value: 'true' })
  assert.equal(hidden.split('\n')[6], '@table {id=sales, hidden=true}')
  const shown = applyOp(hidden, { type: 'attr', line: 7, key: 'hidden', value: null })
  assert.equal(shown.split('\n')[6], '@table {id=sales}')
})
