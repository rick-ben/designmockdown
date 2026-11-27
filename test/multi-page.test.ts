import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url))

function run(args: string[], cwd = process.cwd()): { out: string; code: number } {
  try {
    const out = execFileSync(process.execPath, [CLI, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd })
    return { out, code: 0 }
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; status?: number }
    return { out: `${err.stdout ?? ''}${err.stderr ?? ''}`, code: err.status ?? 1 }
  }
}

const MULTI = `@page 首页
@text 你好

@page 详情
@text 世界
`

function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mk-multi-'))
  writeFileSync(join(dir, 'demo.dm'), MULTI)
  return dir
}

test('react export turns a multi-page file into page modules plus an index', () => {
  const dir = fixture()
  const out = join(dir, 'out')
  const r = run(['export', join(dir, 'demo.dm'), '--react', '-o', out])
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(readdirSync(out).sort(), ['demo.index.ts', 'demo.page-1.tsx', 'demo.page-2.tsx'])

  const one = readFileSync(join(out, 'demo.page-1.tsx'), 'utf8')
  assert.match(one, /export default function Page1\(\)/)
  const index = readFileSync(join(out, 'demo.index.ts'), 'utf8')
  assert.match(index, /import Page1 from '\.\/demo\.page-1'/)
  assert.match(index, /import Page2 from '\.\/demo\.page-2'/)
  assert.match(index, /name: "首页"/)
  assert.match(index, /Component: Page2/)
  rmSync(dir, { recursive: true, force: true })
})

test('dom export turns a multi-page file into standalone pages plus a linking index', () => {
  const dir = fixture()
  const out = join(dir, 'out')
  const r = run(['export', join(dir, 'demo.dm'), '--dom', '-o', out])
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(readdirSync(out).sort(), ['demo.index.html', 'demo.page-1.html', 'demo.page-2.html'])

  const page = readFileSync(join(out, 'demo.page-1.html'), 'utf8')
  assert.match(page, /<!doctype html>/i)
  const index = readFileSync(join(out, 'demo.index.html'), 'utf8')
  assert.match(index, /href="\.\/demo\.page-1\.html"/)
  assert.match(index, /详情/)
  rmSync(dir, { recursive: true, force: true })
})

test('a multi-page export refuses a file-like -o instead of overwriting page one', () => {
  const dir = fixture()
  const r = run(['export', join(dir, 'demo.dm'), '--react', '-o', join(dir, 'out.tsx')])
  assert.equal(r.code, 1)
  assert.match(r.out, /-o must be a directory/)
  assert.equal(existsSync(join(dir, 'out.tsx')), false)
  rmSync(dir, { recursive: true, force: true })
})

test('single-page exports keep their old file name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mk-single-'))
  writeFileSync(join(dir, 'one.dm'), '@page 只有一页\n@text 你好\n')
  const out = join(dir, 'one.tsx')
  const r = run(['export', join(dir, 'one.dm'), '--react', '-o', out])
  assert.equal(r.code, 0, r.out)
  assert.equal(existsSync(out), true)
  assert.equal(readdirSync(dir).includes('one.page-1.tsx'), false)
  rmSync(dir, { recursive: true, force: true })
})

test('--page still pins a single page out of a multi-page file', () => {
  const dir = fixture()
  const out = join(dir, 'picked.tsx')
  const r = run(['export', join(dir, 'demo.dm'), '--react', '--page', '详情', '-o', out])
  assert.equal(r.code, 0, r.out)
  assert.equal(existsSync(out), true)
  assert.match(readFileSync(out, 'utf8'), /世界/)
  rmSync(dir, { recursive: true, force: true })
})

test('build writes page modules for a multi-page file without failing the run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mk-build-'))
  const src = join(dir, 'src')
  mkdirSync(src)
  writeFileSync(join(src, 'demo.dm'), MULTI)
  writeFileSync(join(src, 'solo.dm'), '@page 单页\n@text 你好\n')
  const out = join(dir, 'out')
  const r = run(['build', src, '--react', '-o', out])
  assert.equal(r.code, 0, r.out)
  const files = readdirSync(out).sort()
  assert.deepEqual(files, ['demo.index.ts', 'demo.page-1.tsx', 'demo.page-2.tsx', 'solo.tsx'])
  rmSync(dir, { recursive: true, force: true })
})
