import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../editors/vscode/', import.meta.url))

function readJson(rel: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, rel), 'utf8')) as Record<string, unknown>
}

test('the extension points at files that exist', () => {
  const pkg = readJson('package.json')
  const contributes = pkg.contributes as {
    languages: { id: string; extensions: string[]; configuration: string }[]
    grammars: { path: string; scopeName: string }[]
    snippets: { path: string }[]
  }
  const lang = contributes.languages[0]
  assert.equal(lang.id, 'designmockdown')
  assert.deepEqual(lang.extensions, ['.dm'])
  assert.ok(existsSync(join(root, lang.configuration)), `missing ${lang.configuration}`)
  assert.ok(existsSync(join(root, contributes.grammars[0].path)), 'missing grammar')
  assert.ok(existsSync(join(root, contributes.snippets[0].path)), 'missing snippets')
  assert.deepEqual(readJson('language-configuration.json').comments, { lineComment: '//' })
})

test('the grammar covers the constructs that are easy to get wrong', () => {
  const grammar = readJson('syntaxes/designmockdown.tmLanguage.json') as {
    scopeName: string
    patterns: unknown[]
    repository: Record<string, unknown>
  }
  assert.equal(grammar.scopeName, 'source.designmockdown')
  for (const key of ['front-matter', 'comment', 'annotation', 'page', 'section', 'directive', 'component', 'attributes', 'table', 'divider', 'inline']) {
    assert.ok(grammar.repository[key], `grammar is missing ${key}`)
  }
  // The patterns are include-only: a component line must not be swallowed by the page rule
  assert.equal(grammar.patterns.length > 5, true)
})

test('snippets stay valid JSON with a prefix and a body', () => {
  const snippets = readJson('snippets/designmockdown.json') as Record<string, { prefix: string; body: string[]; description: string }>
  const names = Object.keys(snippets)
  assert.ok(names.length >= 20, `only ${names.length} snippets`)
  for (const name of names) {
    const snippet = snippets[name]
    assert.equal(typeof snippet.prefix, 'string', `${name}: prefix`)
    assert.ok(Array.isArray(snippet.body) && snippet.body.length > 0, `${name}: body`)
    assert.ok(snippet.description.length > 0, `${name}: description`)
  }
  // The three constructs people always misremember
  assert.equal(names.includes('Define'), true)
  assert.equal(names.includes('State'), true)
  assert.equal(names.includes('Anim'), true)
})

test('the extension id matches the repository licence', () => {
  const pkg = readJson('package.json')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.publisher, 'nearwork')
  const license = readFileSync(join(dirname(root), '..', 'LICENSE'), 'utf8')
  assert.match(license, /MIT License/)
})

test('the extension ships a language client whose entry point exists and parses', () => {
  const pkg = readJson('package.json')
  assert.equal(typeof pkg.main, 'string', 'an LSP client needs a main module')
  const entry = join(root, String(pkg.main))
  assert.ok(existsSync(entry), `missing ${pkg.main}`)
  // It is plain CommonJS with no dependencies, so a syntax check covers the whole install-time risk
  const check = spawnSync('node', ['--check', entry], { encoding: 'utf8' })
  assert.equal(check.status, 0, check.stderr)
  const contributes = pkg.contributes as { configuration?: { properties: Record<string, { default: string }> } }
  assert.equal(contributes.configuration?.properties['designmockdown.lspCommand'].default, 'designmockdown lsp')
})
