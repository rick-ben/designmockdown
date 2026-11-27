/**
 * Golden hashes: a one-line answer to "did rendering change?".
 *
 * Every page of every example is rendered and hashed. A single changed byte in the SVG output - font
 * metrics, an attribute order, a stray whitespace - changes the hash, so a refactor that was not
 * supposed to touch rendering cannot slip through with an innocent-looking green suite.
 *
 * Regenerate on purpose: `node tools/golden.ts` (writes golden/hashes.json), then read the diff.
 */

import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseDocument } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { clearAssetCache } from '../src/render/assets.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const examplesDir = join(root, 'examples')
const goldenFile = join(root, 'golden', 'hashes.json')

export interface GoldenEntry {
  file: string
  pages: string[]
}

function dmFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...dmFiles(full))
    else if (entry.name.endsWith('.dm')) out.push(full)
  }
  return out.sort()
}

/** Render every page of one file and hash each SVG. Pure: same input, same hashes. */
export function hashFile(file: string): string[] {
  const source = readFileSync(file, 'utf8')
  const doc = parseDocument(source, basename(file))
  const baseDir = dirname(file)
  return doc.pages.map((page) => {
    clearAssetCache()
    const result = resolve(page)
    const svg = renderSvg(result.page, result.theme, result.canvas, { baseDir })
    return createHash('sha256').update(svg).digest('hex').slice(0, 16)
  })
}

export function collect(): GoldenEntry[] {
  // examples/plugins/** is skipped: those documents do not parse without their plugin registered, and
  // these hashes are about the built-in renderer staying byte-stable with no plugins loaded at all.
  // The plugin output has its own coverage in test/plugin.test.ts.
  const files = dmFiles(examplesDir).filter((file) => !relative(examplesDir, file).startsWith(`plugins${sep}`))
  return files.map((file) => ({ file: relative(root, file).replace(/\\/g, '/'), pages: hashFile(file) }))
}

function main(): void {
  const entries = collect()
  const payload = { version: 1, entries }
  mkdirSync(dirname(goldenFile), { recursive: true })
  writeFileSync(goldenFile, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  const pages = entries.reduce((n, e) => n + e.pages.length, 0)
  process.stdout.write(`wrote ${relative(root, goldenFile)}: ${entries.length} files, ${pages} pages\n`)
}

// Run as a script (node tools/golden.ts) but stay importable from tests
if (process.argv[1] && existsSync(process.argv[1]) && process.argv[1].endsWith('golden.ts')) main()
