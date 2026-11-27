import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse, groupSlots } from '../src/core/parser.ts'
import { DesignMockdownError } from '../src/core/errors.ts'
import type { ComponentNode, SectionNode } from '../src/core/ast.ts'

function ok(src: string) {
  return parse(src, 'test.dm')
}

function fails(src: string): DesignMockdownError {
  try {
    parse(src, 'test.dm')
  } catch (e) {
    assert.ok(e instanceof DesignMockdownError, `expected DesignMockdownError, got ${e}`)
    return e
  }
  throw new Error('expected parse to throw')
}

const asComponents = (nodes: unknown[]) => nodes as ComponentNode[]
const asSections = (nodes: unknown[]) => nodes as SectionNode[]

test('parses a minimal page', () => {
  const page = ok('@page Login\n\n@text Hello')
  assert.equal(page.title, 'Login')
  assert.equal(page.children.length, 1)
  assert.equal(page.children[0].type, 'component')
  assert.equal(asComponents(page.children)[0].name, 'text')
  assert.equal(asComponents(page.children)[0].content, 'Hello')
})

test('parses front-matter', () => {
  const page = ok('---\ncanvas: phone\ntheme: dark\n---\n\n@page Home\n')
  assert.equal(page.meta.canvas, 'phone')
  assert.equal(page.meta.theme, 'dark')
})

test('attribute block may come before or after content', () => {
  const page = ok('@page p\n@text {size=sm, color=text2} Title\n@button Login {primary, w=full}')
  const a = asComponents(page.children)[0]
  const b = asComponents(page.children)[1]
  assert.deepEqual(a.attrs, { size: 'sm', color: 'text2' })
  assert.equal(a.content, 'Title')
  assert.equal(b.attrs.primary, true)
  assert.equal(b.attrs.w, 'full')
  assert.equal(b.content, 'Login')
})

test('coerces attribute value types', () => {
  const page = ok('@page p\n@box {h=44, op=0.5, on=true, off=false, q="a, b", raw=#fff}')
  const box = asComponents(page.children)[0]
  assert.equal(box.attrs.h, 44)
  assert.equal(box.attrs.op, 0.5)
  assert.equal(box.attrs.on, true)
  assert.equal(box.attrs.off, false)
  assert.equal(box.attrs.q, 'a, b')
  assert.equal(box.attrs.raw, '#fff')
})

test('nested children and slots', () => {
  const src = ['@page p', '@input Phone', '  @button Get code {slot=append}', '@row {between}', '  @checkbox Remember me', '  @link Forgot'].join('\n')
  const page = ok(src)
  // Slot grouping runs in the resolver (after L2 expansion), not during parse
  groupSlots(page)
  const input = asComponents(page.children)[0]
  assert.equal(input.children.length, 0)
  assert.equal(input.slots.append.length, 1)
  const row = asComponents(page.children)[1]
  assert.equal(row.children.length, 2)
})

test('groups consecutive table rows into an implicit table', () => {
  const src = ['@page p', '@card', '  | A | B |', '  | 1 | 2 |', '  | 3 | 4 |'].join('\n')
  const page = ok(src)
  const card = asComponents(page.children)[0]
  assert.equal(card.children.length, 1)
  assert.equal(asComponents(card.children)[0].name, 'table')
  assert.deepEqual(asComponents(card.children)[0].rows, [['A', 'B'], ['1', '2'], ['3', '4']])
})

test('explicit @table collects following rows', () => {
  const src = ['@page p', '@table', '  | A |', '  | B |'].join('\n')
  const page = ok(src)
  const t = asComponents(page.children)[0]
  assert.equal(t.name, 'table')
  assert.deepEqual(t.rows, [['A'], ['B']])
})

test('@theme block becomes tokens', () => {
  const src = ['@page p', '@theme', '  brand: #4F6EF7', '  // 注释', '  radius: 8'].join('\n')
  const page = ok(src)
  const theme = asComponents(page.children)[0]
  assert.deepEqual(theme.tokens, { brand: '#4F6EF7', radius: '8' })
  assert.equal(theme.children.length, 0)
})

test('assigns ids, honours explicit #id, rejects duplicates', () => {
  const page = ok('@page p\n@button Login #submit\n@text hi')
  assert.equal(asComponents(page.children)[0].id, 'submit')
  assert.match(asComponents(page.children)[1].id, /^text-\d+$/)
  const err = fails('@page p\n@button a #x\n@button b #x')
  assert.match(err.message, /duplicate id/)
})

test('#id right after the component name also works', () => {
  const page = ok('@page p\n@button #go Login')
  const btn = asComponents(page.children)[0]
  assert.equal(btn.id, 'go')
  assert.equal(btn.content, 'Login')
})

test('a lone #token stays content, not an id', () => {
  const page = ok('@page p\n@text #fff')
  const t = asComponents(page.children)[0]
  assert.equal(t.content, '#fff')
  assert.match(t.id, /^text-\d+$/)
})

test('rejects tabs, unclosed braces, bad directives', () => {
  assert.match(fails('@page p\n\t@text x').message, /tab indentation/)
  assert.match(fails('@page p\n@text x {size=sm').message, /unclosed/)
  // @define shipped in M3; a name that is not a valid identifier is still rejected
  assert.match(fails('@page p\n@define Card').message, /invalid component name/)
})

test('rejects structural mistakes', () => {
  assert.match(fails('@text no title here').message, /missing @page/)
  assert.match(fails('@page a\n@page b\n@page a').message, /duplicate page/)
  assert.match(fails('@page p\nplain text\n  @text unexpected indent').message, /unexpected indentation/)
  assert.match(fails('---\nfoo: bar\n---\n@page p').message, /unknown front-matter key/)
  assert.match(fails('---\ncanvas: phone\n@page p').message, /unclosed front-matter/)
})

test('error carries position', () => {
  const err = fails('@page p\n\n@text x {size=sm')
  assert.equal(err.pos?.line, 3)
  assert.ok((err.pos?.col ?? 0) >= 1)
})

test('a section owns same-indent lines that follow it', () => {
  // Regression: lines after ## need no extra indent, and children belong to the section, not as its siblings
  const src = ['@page p', '@section Form', '@input Phone', '@button Login', '@section Other', '@text Note'].join('\n')
  const page = ok(src)
  const sections = asSections(page.children.filter((c) => c.type === 'section'))
  assert.equal(sections.length, 2)
  assert.equal(page.children.length, 2, 'nothing should leak to page level')
  assert.deepEqual(
    sections[0].children.map((c) => (c as ComponentNode).name),
    ['input', 'button'],
  )
  assert.equal(sections[1].children.length, 1)
})

test('same-indent components stay siblings, not nested', () => {
  const src = ['@page p', '@row {between}', '  @checkbox a', '  @checkbox b', 'after'].join('\n')
  const page = ok(src)
  assert.equal(page.children.length, 2)
  const row = asComponents(page.children)[0]
  assert.equal(row.children.length, 2)
  assert.equal(page.children[1].type, 'text')
})

test('indenting a subsection nests it under its parent section', () => {
  const src = ['@page p', '@section A', '  @section B', '  @text in-b', 'in-a'].join('\n')
  const page = ok(src)
  const a = asSections(page.children)[0]
  assert.equal(a.children.length, 2)
  const b = asSections(a.children)[0]
  assert.equal(b.title, 'B')
  assert.equal(b.children.length, 1)
  assert.equal(a.children[1].type, 'text')
})

test('parses the login example end to end', () => {
  const src = [
    '---',
    'canvas: phone',
    '---',
    '',
    '@page Login',
    '@section Brand',
    '@image logo {w=96, h=96, rounded=full}',
    'Welcome back',
    '',
    '@section Login form',
    '@input Phone {ph=Enter your phone, icon=phone}',
    '@input Code {ph=Enter the code}',
    '  @button Get code {slot=append, size=sm}',
    '@row {between}',
    '  @checkbox Remember me {checked}',
    '  @link Forgot password?',
    '@button Login #submit {primary, w=full, h=44, onclick=goto:home}',
    '',
    '@section Other ways',
    '@divider Other login methods',
    '@row {center, gap=24}',
    '  @button WeChat {ghost, icon=wechat, circle}',
    '',
    '@section Footer',
    '@row {center, gap=4}',
    '  No account yet?',
    '  @link Sign up {onclick=goto:signup}',
  ].join('\n')
  const page = ok(src)
  assert.equal(page.title, 'Login')
  assert.equal(page.meta.canvas, 'phone')

  const sections = asSections(page.children.filter((c) => c.type === 'section'))
  assert.equal(sections.length, 4)
  assert.deepEqual(sections.map((s) => s.title), ['Brand', 'Login form', 'Other ways', 'Footer'])

  const form = sections[1]
  const submit = asComponents(form.children).find((c) => c.id === 'submit')
  assert.ok(submit, 'submit button should live in the Login form section')
  assert.equal(submit.attrs.onclick, 'goto:home')
  assert.equal(submit.attrs.primary, true)

  const codeInput = asComponents(form.children)[1]
  // Slot grouping happens in the resolver, after L2 expansion
  groupSlots(page)
  assert.equal(codeInput.slots.append.length, 1)
})
