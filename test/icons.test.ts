import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { packageRootOf } from '../src/paths.ts'
import { hasIcon, iconCount, iconSvg, iconsDirInfo } from '../src/components/icons.ts'

/**
 * Two shapes, one icon set.
 *
 * A checkout resolves icons from node_modules/bootstrap-icons; a published package must resolve them
 * from its own `dist/icons` copy, because there the dependency is not installed at all. The copy is
 * made by `scripts/sync-icons.mjs` during the build, so the test checks both: the resolver reports
 * which shape answered, and the sync script leaves a full, repeatable copy behind.
 *
 * The sync test writes into a temp dir on purpose: rewriting `dist/icons` while other test processes
 * read it would hand them a half-copied set.
 */

const root = packageRootOf(import.meta.url)
const packed = join(root, 'dist', 'icons')
const syncScript = join(root, 'scripts', 'sync-icons.mjs')

function sourceDir(): string | null {
  try {
    const req = createRequire(import.meta.url)
    const dir = join(dirname(req.resolve('bootstrap-icons/package.json')), 'icons')
    return existsSync(dir) ? dir : null
  } catch {
    return null
  }
}

function countSvg(dir: string): number {
  return readdirSync(dir).filter((f) => f.endsWith('.svg')).length
}

test('icons resolve, and the reported count is the real one', () => {
  const info = iconsDirInfo()
  assert.notEqual(info.form, 'none', 'the icon set must resolve in either shape')
  assert.equal(info.count, iconCount())
  assert.ok(info.count >= 2000, `only ${info.count} icons resolved from ${info.dir}`)
  assert.ok(hasIcon('house'), 'a known icon name must load')
  assert.ok(iconSvg('house', 16, '#123456')?.includes('fill="#123456"'), 'the icon body must be inlined')
})

test('the packed copy holds the same icons as the install', () => {
  // A stale copy is what this catches: the copy is an artifact, the install is the truth
  const source = sourceDir()
  if (!source || !existsSync(packed)) return
  assert.equal(countSvg(packed), countSvg(source), 'dist/icons must hold exactly what bootstrap-icons holds')
})

test('the icon sync script is idempotent and checkable', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'dm-icons-')), 'icons')
  try {
    const run = (...args: string[]) => spawnSync(process.execPath, [syncScript, ...args], { encoding: 'utf8' })

    const first = run('--out', out)
    assert.equal(first.status, 0, first.stderr)
    const count = countSvg(out)
    assert.ok(count >= 2000, 'a short copy must fail the build, not ship')

    const second = run('--out', out)
    assert.equal(second.status, 0, second.stderr)
    assert.equal(countSvg(out), count, 'a second run must leave the same set behind')

    const check = run('--check', '--out', out)
    assert.equal(check.status, 0, check.stderr)

    rmSync(join(out, 'house.svg'))
    const broken = run('--check', '--out', out)
    assert.notEqual(broken.status, 0, 'a missing icon must fail the check')
    assert.match(broken.stderr, /out of date/)
  } finally {
    rmSync(dirname(out), { recursive: true, force: true })
  }
})
