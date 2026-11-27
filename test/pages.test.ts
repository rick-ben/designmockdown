import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse, parseDocument } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { DesignMockdownError } from '../src/core/errors.ts'

function fails(source: string): DesignMockdownError {
  try {
    parseDocument(source, 'pages.test.dm')
  } catch (e) {
    assert.ok(e instanceof DesignMockdownError, `expected DesignMockdownError, got ${String(e)}`)
    return e
  }
  assert.fail('expected the source to fail')
}

const DOC = `---
canvas: phone
theme: light
---

@theme
  brand: #F0602A

@page 首页 {x=0, y=0}

@text 第一页

@page 详情 {canvas=desktop, x=460}

@text 第二页
`

test('@page starts a new page and keeps source lines', () => {
  const doc = parseDocument(DOC)
  assert.equal(doc.pages.length, 2)
  assert.equal(doc.pages[0].title, '首页')
  assert.equal(doc.pages[1].title, '详情')
  assert.equal(doc.pages[0].key, '首页')
  assert.equal(doc.pages[0].startLine, 9)
  assert.equal(doc.pages[0].endLine, 12)
  assert.equal(doc.pages[1].startLine, 13)
  assert.equal(doc.pages[1].endLine, 16)
})

test('page attributes override the file defaults', () => {
  const doc = parseDocument(DOC)
  assert.equal(doc.pages[0].meta.canvas, 'phone')
  assert.equal(doc.pages[1].meta.canvas, 'desktop')
  assert.equal(doc.pages[0].x, 0)
  assert.equal(doc.pages[1].x, 460)
  assert.equal(doc.pages[0].y, 0)
  assert.equal(doc.pages[1].y, undefined)
})

test('file-level @theme tokens reach every page', () => {
  const doc = parseDocument(DOC)
  for (const page of doc.pages) {
    const result = resolve(page)
    assert.equal(result.theme.tokens.brand, '#F0602A')
  }
})

test('a page @theme overrides the file-level token', () => {
  const doc = parseDocument(`@theme
  brand: #111111

@page A
@theme
  brand: #222222

@page B
`)
  assert.equal(resolve(doc.pages[0]).theme.tokens.brand, '#222222')
  assert.equal(resolve(doc.pages[1]).theme.tokens.brand, '#111111')
})

test('each page resolves its own canvas and renders independently', () => {
  const doc = parseDocument(DOC)
  const first = resolve(doc.pages[0])
  const second = resolve(doc.pages[1])
  assert.deepEqual(first.canvas, { width: 375, height: 812 })
  assert.deepEqual(second.canvas, { width: 1440, height: 900 })
  const svg = renderSvg(first.page, first.theme, first.canvas)
  assert.match(svg, /width="375" height="812"/)
})

test('# is the comment marker now, not a page title', () => {
  const doc = parseDocument('# 登录页\n@page 首页\n@text hi')
  assert.equal(doc.pages.length, 1)
  assert.equal(doc.pages[0].title, '首页')
  // The comment is dropped, so the page holds exactly the text node
  assert.equal(doc.pages[0].children.length, 1)
})

test('a file without @page errors', () => {
  assert.match(fails('@text hi').message, /missing @page/)
})

test('content before the first @page is rejected', () => {
  const err = fails('@box {p=8}\n@page A\n')
  assert.match(err.message, /content must be inside a @page/)
  assert.equal(err.pos?.line, 1)
})

test('@page must sit at column 1', () => {
  assert.match(fails('@page A\n  @page B').message, /must start at column 1/)
})

test('@page needs a name', () => {
  assert.match(fails('@page\n@text hi').message, /needs a name/)
})

test('duplicate page names are rejected', () => {
  assert.match(fails('@page A\n@page A').message, /duplicate page/)
})

test('parse() refuses a multi-page document', () => {
  assert.throws(() => parse(DOC), /has 2 pages/)
})

test('@define templates are shared by every page', () => {
  const doc = parseDocument(`@define badge
  @text {{label}}

@page A
@badge {label=one}

@page B
@badge {label=two}
`)
  for (const page of doc.pages) {
    const result = resolve(page)
    const texts: string[] = []
    const visit = (n: { type: string; name?: string; content?: string; children?: unknown[] }) => {
      if (n.type === 'component' && n.name === 'text') texts.push(n.content ?? '')
      for (const c of (n.children ?? []) as typeof n[]) visit(c)
    }
    visit(result.page as never)
    assert.equal(texts.length, 1, 'the template must expand on both pages')
  }
})

test('section headings still work inside a page', () => {
  const doc = parseDocument('@page A\n@section 表单\n@text hi')
  assert.equal(doc.pages[0].children[0].type, 'section')
})