import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { parseDocument } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { ENUMS } from '../src/core/resolver.ts'
import { STYLE_KEYS } from '../src/layout/engine.ts'
import { componentSummaries, getComponent } from '../src/components/registry.ts'
import {
  EXTRA_ATTR_DOCS,
  FRONTMATTER_DOCS,
  PAGE_ATTR_DOCS,
  STYLE_ATTR_DOCS,
  SYNTAX,
  aliasPairs,
  componentAttrs,
} from '../src/core/spec.ts'
import { REFERENCE_PATH, renderReference } from '../src/output/docs.ts'
import { ATTR_ALIASES } from '../src/core/tokens.ts'

/**
 * These guards are the reason a "single source of truth" stays one.
 *
 * Generation alone would still let a new attribute arrive undocumented, or a retired one keep its
 * sentence forever. Both are failures here, in the direction that matters: the docs can only be
 * incomplete or stale, never silently wrong about which keys exist.
 */

test('every style key is documented exactly once', () => {
  const documented = STYLE_ATTR_DOCS.map((d) => d.key)
  assert.deepEqual([...documented].sort(), [...STYLE_KEYS].sort())
  assert.equal(new Set(documented).size, documented.length, 'a key is documented twice')
})

test('non-style attributes stay out of the style table', () => {
  for (const doc of EXTRA_ATTR_DOCS) {
    assert.ok(!STYLE_KEYS.has(doc.key), `${doc.key} is a style key and belongs in STYLE_ATTR_DOCS`)
  }
})

test('every enum in the code is reachable from a documented attribute', () => {
  const documented = new Set(STYLE_ATTR_DOCS.filter((d) => d.values === 'enum').map((d) => d.key))
  for (const summary of componentSummaries()) {
    for (const key of Object.keys(getComponent(summary.name)?.defaults ?? {})) documented.add(key)
  }
  const orphans = Object.keys(ENUMS).filter((key) => !documented.has(key))
  assert.deepEqual(orphans, [], 'an enum nothing can reach is either a dead value list or an undocumented attribute')
})

test('every entry in ENUMS is exposed with values on its row', () => {
  for (const doc of STYLE_ATTR_DOCS) {
    if (!ENUMS[doc.key]) continue
    assert.equal(doc.values, 'enum', `${doc.key} has an enum in the code but the row does not say so`)
  }
})

test('front-matter and page attributes are documented and nothing more', () => {
  assert.deepEqual(FRONTMATTER_DOCS.map((d) => d.key).sort(), ['bg', 'canvas', 'data', 'height', 'theme', 'title', 'width'])
  assert.deepEqual(PAGE_ATTR_DOCS.map((d) => d.key).sort(), ['bg', 'canvas', 'height', 'theme', 'width', 'x', 'y'])
})

test('alias documentation is generated, so it cannot fall behind', () => {
  const md = renderReference()
  for (const [long, short] of aliasPairs()) {
    assert.ok(md.includes(`\`${long}\`→\`${short}\``), `${long}→${short} is missing from the reference`)
  }
  assert.equal(aliasPairs().length, Object.entries(ATTR_ALIASES).filter(([k, v]) => k !== v).length)
})

test('the committed reference is exactly what the generator produces', () => {
  // This is `docs --check` in-process, so the guard also protects people who run only the tests
  const committed = readFileSync(REFERENCE_PATH, 'utf8')
  assert.equal(committed, renderReference(), 'docs/reference.md is stale: run "node src/cli.ts docs"')
})

test('the reference mentions every builtin component and every style key', () => {
  const md = renderReference()
  for (const summary of componentSummaries()) {
    if (summary.origin !== 'builtin') continue
    assert.ok(md.includes(`#### \`@${summary.name}\``), `@${summary.name} is missing from the reference`)
  }
  for (const key of STYLE_KEYS) assert.ok(md.includes(`| \`${key}\` |`), `${key} has no row`)
})

test('every example in the reference parses and renders', () => {
  // Executing the snippets is what caught the retired "# Page name" syntax once; fences in a
  // generated file can rot the same way when a component's preview is wrong.
  const fences = [...renderReference().matchAll(/```designmockdown\n([\s\S]*?)\n```/g)].map((m) => m[1])
  assert.ok(fences.length >= Object.keys(SYNTAX).length, 'the reference keeps its examples')

  const asDocument = (snippet: string): string => {
    if (/^@page/m.test(snippet)) return snippet
    // A front-matter example is only half a document; the parser wants a page after it
    if (snippet.startsWith('---')) return `${snippet}\n\n@page t`
    return ['@page t', ...snippet.split('\n').map((l) => `  ${l}`)].join('\n')
  }

  for (const snippet of fences) {
    const doc = parseDocument(asDocument(snippet), 'reference.dm')
    for (const page of doc.pages) {
      const result = resolve(page)
      assert.ok(renderSvg(result.page, result.theme, result.canvas).startsWith('<svg'), snippet)
    }
  }
})

test('component attribute rows are typed from the component defaults', () => {
  const search = getComponent('search')
  assert.ok(search)
  const attrs = componentAttrs(search.defaults)
  const ph = attrs.find((a) => a.key === 'ph')
  assert.ok(ph, 'search should expose its placeholder')
  assert.equal(ph.type, '文本')
})

test('the hand-written docs point at the generated one', () => {
  // Without this, someone adds a fresh copy of the tables and the drift starts over
  const docs = [
    'README.md',
    'AGENTS.md',
    ...readdirSync('docs')
      .filter((f) => f.endsWith('.md') && f !== 'reference.md' && f !== 'roadmap.md')
      .map((f) => `docs/${f}`),
  ]
  for (const path of docs) {
    const text = readFileSync(path, 'utf8')
    assert.match(text, /reference\.md/, `${path} should link to the generated reference`)
  }
})
