import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { collect } from '../tools/golden.ts'

interface Golden {
  version: number
  entries: { file: string; pages: string[] }[]
}

const goldenPath = fileURLToPath(new URL('../golden/hashes.json', import.meta.url))

test('every example still renders exactly as it did', () => {
  const golden = JSON.parse(readFileSync(goldenPath, 'utf8')) as Golden
  assert.equal(golden.version, 1)

  const actual = collect()
  const expected = new Map(golden.entries.map((e) => [e.file, e.pages]))
  const problems: string[] = []

  for (const entry of actual) {
    const want = expected.get(entry.file)
    if (!want) {
      problems.push(`${entry.file}: new file, not in golden/hashes.json`)
      continue
    }
    if (want.length !== entry.pages.length) {
      problems.push(`${entry.file}: ${want.length} page(s) in golden, ${entry.pages.length} now`)
      continue
    }
    for (let i = 0; i < entry.pages.length; i++) {
      if (want[i] !== entry.pages[i]) problems.push(`${entry.file} page ${i + 1}: ${want[i]} -> ${entry.pages[i]}`)
    }
  }
  for (const file of expected.keys()) {
    if (!actual.some((e) => e.file === file)) problems.push(`${file}: in golden but no longer in examples/`)
  }

  assert.deepEqual(
    problems,
    [],
    `rendering changed:\n  ${problems.join('\n  ')}\nIf the change is intended, run "node tools/golden.ts" and review the diff.`,
  )
})
