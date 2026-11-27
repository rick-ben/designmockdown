import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// fileURLToPath, not URL.pathname: on Windows the latter yields "/W:/..." which execFileSync
// cannot resolve
const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url))

/** Run the CLI and return combined output plus the exit code */
function run(args: string[]): { out: string; code: number } {
  try {
    // stderr is captured too: fail() writes diagnostics there, and a test that only reads stdout
    // would see an empty string and report a confusing mismatch
    const out = execFileSync(process.execPath, [CLI, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { out, code: 0 }
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; status?: number }
    return { out: `${err.stdout ?? ''}${err.stderr ?? ''}`, code: err.status ?? 1 }
  }
}

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'mk-build-'))
}

const GOOD = `---
width: 200
height: 200
---
@page Good
@text hello
`

test('build exports every .dm in the directory', () => {
  const dir = tmp()
  const out = join(dir, 'dist')
  writeFileSync(join(dir, 'a.dm'), GOOD)
  writeFileSync(join(dir, 'b.dm'), GOOD)
  writeFileSync(join(dir, 'notes.txt'), 'not a mock')
  const r = run(['build', dir, '-o', out])
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(readdirSync(out).sort(), ['a.svg', 'b.svg'], 'only .dm files are built')
  rmSync(dir, { recursive: true, force: true })
})

test('build honours each backend flag', () => {
  const dir = tmp()
  writeFileSync(join(dir, 'a.dm'), GOOD)
  for (const [flag, ext] of [['--html', 'html'], ['--dom', 'html'], ['--react', 'tsx']] as const) {
    const out = join(dir, `out-${flag.slice(2)}`)
    const r = run(['build', dir, '-o', out, flag])
    assert.equal(r.code, 0, r.out)
    assert.ok(existsSync(join(out, `a.${ext}`)), `${flag} must produce .${ext}`)
  }
  rmSync(dir, { recursive: true, force: true })
})

test('build defaults to the svg backend', () => {
  const dir = tmp()
  const out = join(dir, 'dist')
  writeFileSync(join(dir, 'a.dm'), GOOD)
  assert.equal(run(['build', dir, '-o', out]).code, 0)
  assert.ok(existsSync(join(out, 'a.svg')))
  rmSync(dir, { recursive: true, force: true })
})

test('a broken draft does not block the rest of the build', () => {
  // One bad file must not cost you the other five artifacts
  const dir = tmp()
  const out = join(dir, 'dist')
  writeFileSync(join(dir, 'good.dm'), GOOD)
  writeFileSync(join(dir, 'bad.dm'), '---\nwidth: 200\n---\n\n@page Bad\n@nope x')
  const r = run(['build', dir, '-o', out])
  assert.equal(r.code, 1, 'a failure must surface in the exit code')
  assert.ok(existsSync(join(out, 'good.svg')), 'the good draft must still be built')
  assert.ok(!existsSync(join(out, 'bad.svg')))
  assert.match(r.out, /FAIL\s+bad\.dm/)
  assert.match(r.out, /Built 1\/2/)
  rmSync(dir, { recursive: true, force: true })
})

test('build reports the failing line number', () => {
  const dir = tmp()
  writeFileSync(join(dir, 'bad.dm'), '---\nwidth: 200\n---\n\n@page Bad\n@nope x')
  const r = run(['build', dir, '-o', join(dir, 'dist')])
  assert.match(r.out, /line \d+/)
  rmSync(dir, { recursive: true, force: true })
})

test('build rejects a path that is not a directory', () => {
  const dir = tmp()
  const f = join(dir, 'a.dm')
  writeFileSync(f, GOOD)
  const r = run(['build', f])
  assert.equal(r.code, 1)
  assert.match(r.out, /not a directory/)
  rmSync(dir, { recursive: true, force: true })
})

test('build on an empty directory is a no-op, not an error', () => {
  const dir = tmp()
  const r = run(['build', dir, '-o', join(dir, 'dist')])
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /No \.dm files/)
  rmSync(dir, { recursive: true, force: true })
})

test('build creates the output directory when it does not exist', () => {
  const dir = tmp()
  const out = join(dir, 'deep', 'nested', 'dist')
  writeFileSync(join(dir, 'a.dm'), GOOD)
  assert.equal(run(['build', dir, '-o', out]).code, 0)
  assert.ok(existsSync(join(out, 'a.svg')))
  rmSync(dir, { recursive: true, force: true })
})

test('build output is byte-identical to a single export', () => {
  // The batch path must not silently diverge from the one-file path
  const dir = tmp()
  writeFileSync(join(dir, 'a.dm'), GOOD)
  const batch = join(dir, 'batch')
  const single = join(dir, 'single.svg')
  run(['build', dir, '-o', batch])
  run(['export', join(dir, 'a.dm'), '-o', single])
  assert.equal(readFileSync(join(batch, 'a.svg'), 'utf8'), readFileSync(single, 'utf8'))
  rmSync(dir, { recursive: true, force: true })
})

test('build is deterministic', () => {
  const dir = tmp()
  writeFileSync(join(dir, 'a.dm'), GOOD)
  const a = join(dir, 'a')
  const b = join(dir, 'b')
  run(['build', dir, '-o', a])
  run(['build', dir, '-o', b])
  assert.equal(readFileSync(join(a, 'a.svg'), 'utf8'), readFileSync(join(b, 'a.svg'), 'utf8'))
  rmSync(dir, { recursive: true, force: true })
})

test('build lists the command in help', () => {
  const r = run(['--help'])
  assert.match(r.out, /designmockdown build\s+<dir>/)
})

test('both bin names ship, and they are one file rather than a copy', () => {
  const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'))
  assert.deepEqual(Object.keys(pkg.bin).sort(), ['designmockdown', 'dmd'])
  const targets = new Set(Object.values(pkg.bin) as string[])
  assert.equal(targets.size, 1, 'dmd is an alias: two names must resolve to the same entry')
  assert.equal([...targets][0], './dist/lib/cli.js')
  // npm runs the bin through a shim, and a missing shebang only shows up on POSIX installs
  assert.ok(readFileSync(CLI, 'utf8').startsWith('#!/usr/bin/env node'), 'src/cli.ts must keep its shebang')
  const distCli = join(dirname(CLI), '..', 'dist', 'lib', 'cli.js')
  if (existsSync(distCli)) assert.ok(readFileSync(distCli, 'utf8').startsWith('#!/usr/bin/env node'))
})

test('help mentions the dmd alias', () => {
  const r = run(['--help'])
  assert.match(r.out, /dmd <command>/)
})

test('dist mirrors src, so a moved module does not ship twice', () => {
  const distLib = join(dirname(CLI), '..', 'dist', 'lib')
  // A fresh clone has no build; CI builds before the tarball, so this never hides a real break
  if (!existsSync(distLib)) return
  for (const [name, layer] of [['parser', 'core'], ['lexer', 'core'], ['docs', 'output'], ['schema', 'output']]) {
    assert.ok(existsSync(join(distLib, layer, `${name}.js`)), `dist/lib/${layer}/${name}.js is missing`)
    assert.ok(!existsSync(join(distLib, `${name}.js`)), `dist/lib/${name}.js is stale: tsc never deletes it, npm run build must`)
  }
  // The entries stay at the root of dist/lib: package.json main/types/bin point there
  for (const entry of ['cli.js', 'index.js', 'paths.js']) assert.ok(existsSync(join(distLib, entry)), entry)
})
