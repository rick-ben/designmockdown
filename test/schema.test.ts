import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolve } from '../src/core/resolver.ts'
import { parseDocument } from '../src/core/parser.ts'
import { renderSvg } from '../src/render/svg.ts'
import { buildSchema, schemaExamples, schemaMarkdown } from '../src/output/schema.ts'
import { renderReference } from '../src/output/docs.ts'
import { componentNames, hasComponent } from '../src/components/registry.ts'

/**
 * Wrap a snippet the way a document would see it.
 *
 * A snippet that already starts a document (`---`, `@define`, `@page`) is used verbatim; anything
 * else becomes the body of a page, which is exactly how the CLI examples read.
 */
function asDocument(snippet: string): string {
  if (/^(---|@define|@page)/.test(snippet)) return snippet
  return ['@page t', ...snippet.split('\n').map((line) => `  ${line}`)].join('\n')
}

test('every example in the schema parses and renders', () => {
  // The previous schema shipped `# Page name` for months after `#` became a comment. Nothing
  // failed - the output was just blank. Executing the examples is the only guard that holds.
  const schema = buildSchema()
  for (const example of schemaExamples(schema)) {
    const doc = parseDocument(asDocument(example.source), 'schema.dm')
    for (const page of doc.pages) {
      const result = resolve(page)
      const svg = renderSvg(result.page, result.theme, result.canvas)
      assert.ok(svg.startsWith('<svg'), `${example.name}: no SVG`)
    }
  }
})

test('the schema covers every registered component exactly once', () => {
  const schema = buildSchema()
  const names = schema.components.map((c) => c.name)
  assert.deepEqual(names.sort(), [...componentNames()].sort())
  for (const c of schema.components) {
    assert.ok(hasComponent(c.name), `${c.name} is not registered`)
    assert.ok(c.example.length > 0, `${c.name} has no example`)
  }
})

test('syntax examples use the current syntax, not the retired one', () => {
  const schema = buildSchema()
  assert.equal(/^@page/.test(schema.syntax.page ?? ''), true, 'a page is @page, never "# name"')
  for (const [name, snippet] of Object.entries(schema.syntax)) {
    // `comment` is the one example that shows a leading # on purpose
    if (name !== 'comment') assert.doesNotMatch(snippet, /^#{1,2} /m, `${name}: leading # is a comment, not a heading`)
    assert.doesNotMatch(snippet, /^#id/m, `${name}: "#id" must not stand alone`)
  }
})

test('attribute metadata is typed', () => {
  const schema = buildSchema()
  const button = schema.components.find((c) => c.name === 'button')
  assert.ok(button)
  const variant = button.attrs.find((a) => a.name === 'variant')
  assert.ok(variant, 'button should expose its variant')
  assert.equal(variant.type, 'enum')
  assert.deepEqual(variant.values, ['primary', 'secondary', 'ghost', 'danger', 'link'])
})

test('schema is JSON-serialisable and stable', () => {
  const a = JSON.stringify(buildSchema())
  const b = JSON.stringify(buildSchema())
  assert.equal(a, b)
  assert.ok(JSON.parse(a).components.length > 0)
})

test('markdown rendering is the same document docs writes', () => {
  // One renderer for the LLM and the reader: two descriptions of one language drift apart
  const md = schemaMarkdown()
  assert.match(md, /^# DesignMockdown 语言参考/m)
  assert.equal(md, renderReference())
  assert.match(md, /## 组件/)
  assert.match(md, /`@button`/)
  assert.doesNotMatch(md, /# Page name/)
})
