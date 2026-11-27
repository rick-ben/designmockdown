import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/**
 * A broken link is the cheapest way for documentation to rot: nobody notices until a reader
 * clicks it. The tutorial now spans a dozen files, so the links are checked instead of trusted.
 */

const DOC_FILES = [
  'README.md',
  'README.zh-CN.md',
  'CONTRIBUTING.md',
  'AGENTS.md',
  'PITFALLS.md',
  ...readdirSync('docs')
    .filter((f) => f.endsWith('.md'))
    .map((f) => `docs/${f}`),
  // The skill is read by agents that cannot follow repository conventions: broken links hurt more
  ...readdirSync('skills/designmockdown')
    .filter((f) => f.endsWith('.md'))
    .map((f) => `skills/designmockdown/${f}`),
]

const MARKDOWN_LINK = /\[[^\]]*\]\(([^)\s]+)\)/g
const HTML_ATTR = /<(?:img|a)\s[^>]*(?:src|href)="([^"]+)"/g

/** Fenced examples contain @box {bg=./x.png} and <img src="…"> that are not links we ship */
function prose(text: string): string {
  return text.replace(/```[\s\S]*?```/g, '')
}

function targets(text: string): string[] {
  const body = prose(text)
  return [...body.matchAll(MARKDOWN_LINK), ...body.matchAll(HTML_ATTR)].map((m) => m[1])
}

test('every relative link in the docs points at a file that exists', () => {
  const broken: string[] = []
  for (const file of DOC_FILES) {
    for (const raw of targets(readFileSync(file, 'utf8'))) {
      if (/^(https?:|mailto:|#)/.test(raw)) continue
      const path = raw.split('#')[0]
      if (path === '') continue
      if (!existsSync(resolve(dirname(file), path))) broken.push(`${file} → ${raw}`)
    }
  }
  assert.deepEqual(broken.sort(), [])
})

test('absolute links back into this repository point at files that exist', () => {
  // Screenshots and the LICENSE badge are absolute so they render on the npm page too, where README is
  // served from the tarball and the screenshots are deliberately absent. Absolute links escape the
  // relative check above, so they are resolved back to local paths here — otherwise a moved file
  // would only show up as a broken image on npm.
  const SELF = /^https:\/\/(?:raw\.githubusercontent\.com\/rick-ben\/designmockdown|github\.com\/rick-ben\/designmockdown\/(?:blob|raw))\/main\/(.+)$/
  const missing: string[] = []
  for (const file of DOC_FILES) {
    for (const raw of targets(readFileSync(file, 'utf8'))) {
      const m = SELF.exec(raw)
      if (!m) continue
      if (!existsSync(m[1].split('#')[0])) missing.push(`${file} → ${raw}`)
    }
  }
  assert.deepEqual(missing.sort(), [])
})

test('the tutorial index links every chapter it claims to have', () => {
  const index = readFileSync('docs/README.md', 'utf8')
  for (const chapter of ['getting-started', 'language', 'layout', 'data', 'workbench', 'export', 'plugins']) {
    assert.ok(index.includes(`${chapter}.md`), `docs/README.md should link ${chapter}.md`)
  }
  // Reference material must stay reachable from the index too
  for (const ref of ['reference.md', 'syntax.md', 'cheatsheet.md', 'cli.md']) {
    assert.ok(index.includes(ref), `docs/README.md should link ${ref}`)
  }
})

test('both READMEs stay front pages, not manuals', () => {
  // README.md is the English front page (and the one npm renders); the Chinese one keeps the same
  // shape. The old README grew to ~500 lines and duplicated the language spec - the tutorial owns that
  const pages = [
    { file: 'README.md', sections: ['Quick start', 'Docs', 'License'], other: 'README.zh-CN.md' },
    { file: 'README.zh-CN.md', sections: ['30 秒跑起来', '文档', 'License'], other: 'README.md' },
  ]
  for (const page of pages) {
    const text = readFileSync(page.file, 'utf8')
    assert.ok(text.split(/\r?\n/).length < 200, `${page.file} should stay under 200 lines`)
    for (const section of page.sections) {
      assert.ok(text.includes(section), `${page.file} should keep the "${section}" section`)
    }
    // Reaching the other language relies on this link: npm only renders README.md
    assert.ok(text.includes(`(${page.other})`), `${page.file} should point at ${page.other}`)
  }
})
