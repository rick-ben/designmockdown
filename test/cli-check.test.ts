import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// fileURLToPath, not URL.pathname: on Windows the latter yields "/W:/..." which execFileSync
// cannot resolve
const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url))

function run(args: string[], cwd = process.cwd()): { out: string; code: number } {
  try {
    const out = execFileSync(process.execPath, [CLI, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      cwd,
    })
    return { out, code: 0 }
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; status?: number }
    return { out: `${err.stdout ?? ''}${err.stderr ?? ''}`, code: err.status ?? 1 }
  }
}

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'mk-check-'))
}

const GOOD = `@page 首页
@text 你好
`

const WARN = `@page 首页
@text 你好 {size=huge}
`

const BROKEN = `@page 首页
@nope 什么
`

test('check accepts a valid file', () => {
  const dir = tmp()
  const f = join(dir, 'good.dm')
  writeFileSync(f, GOOD)
  const r = run(['check', f])
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /OK good\.dm parsed \(1 page\)/)
  rmSync(dir, { recursive: true, force: true })
})

test('check --json reports errors with a code and a position', () => {
  const dir = tmp()
  const f = join(dir, 'broken.dm')
  writeFileSync(f, BROKEN)
  const r = run(['check', f, '--json'])
  assert.equal(r.code, 1)
  const json = JSON.parse(r.out)
  assert.equal(json.ok, false)
  assert.equal(json.summary.errors, 1)
  const d = json.files[0].diagnostics[0]
  assert.equal(d.severity, 'error')
  assert.equal(d.code, 'DM1002')
  assert.equal(d.pos.line, 2)
  assert.match(d.message, /unknown component/)
  rmSync(dir, { recursive: true, force: true })
})

test('check walks a directory recursively and skips build output', () => {
  const dir = tmp()
  mkdirSync(join(dir, 'nested'))
  mkdirSync(join(dir, 'node_modules'))
  writeFileSync(join(dir, 'a.dm'), GOOD)
  writeFileSync(join(dir, 'nested', 'b.dm'), GOOD)
  writeFileSync(join(dir, 'node_modules', 'c.dm'), BROKEN)
  const r = run(['check', dir, '--json'])
  assert.equal(r.code, 0, r.out)
  const json = JSON.parse(r.out)
  assert.deepEqual(
    json.files.map((f: { file: string }) => f.file.split(/[\\/]/).pop()),
    ['a.dm', 'b.dm'],
  )
  assert.equal(json.summary.files, 2)
  rmSync(dir, { recursive: true, force: true })
})

test('check without a target is a usage error', () => {
  const r = run(['check'])
  assert.equal(r.code, 2)
  assert.match(r.out, /check needs a \.dm file/)
})

test('--max-warnings turns a warning into a failing gate', () => {
  const dir = tmp()
  const f = join(dir, 'warn.dm')
  writeFileSync(f, WARN)
  assert.equal(run(['check', f]).code, 0, 'a warning alone is not a failure')
  const strict = run(['check', f, '--max-warnings', '0'])
  assert.equal(strict.code, 1)
  rmSync(dir, { recursive: true, force: true })
})

test('--quiet keeps the exit code but drops the text', () => {
  const dir = tmp()
  const f = join(dir, 'warn.dm')
  writeFileSync(f, WARN)
  const r = run(['check', f, '--quiet'])
  assert.equal(r.code, 0)
  assert.equal(r.out.trim(), '')
  rmSync(dir, { recursive: true, force: true })
})

test('the JSON diagnostics carry the page title', () => {
  const dir = tmp()
  const f = join(dir, 'warn.dm')
  writeFileSync(f, WARN)
  const json = JSON.parse(run(['check', f, '--json']).out)
  assert.equal(json.files[0].pages[0].diagnostics[0].page, '首页')
  assert.equal(json.files[0].pages[0].diagnostics[0].code, 'DM3001')
  rmSync(dir, { recursive: true, force: true })
})

test('fmt --check reports, fmt writes, and the second check passes', () => {
  const dir = tmp()
  const f = join(dir, 'messy.dm')
  writeFileSync(f, '@page 首页\n@box{p=10,bg=brand}\n  @text 你好   \n\n\n')
  const before = run(['fmt', f, '--check'])
  assert.equal(before.code, 1)
  assert.match(before.out, /need formatting/)

  const write = run(['fmt', f])
  assert.equal(write.code, 0, write.out)
  const formatted = readFileSync(f, 'utf8')
  assert.equal(formatted, '@page 首页\n@box {p=10, bg=brand}\n  @text 你好\n')

  const after = run(['fmt', f, '--check'])
  assert.equal(after.code, 0, after.out)
  rmSync(dir, { recursive: true, force: true })
})

test('ir writes a JSON document with the layout tree', () => {
  const dir = tmp()
  const f = join(dir, 'page.dm')
  const out = join(dir, 'page.ir.json')
  writeFileSync(f, GOOD)
  const r = run(['ir', f, '-o', out])
  assert.equal(r.code, 0, r.out)
  const doc = JSON.parse(readFileSync(out, 'utf8'))
  assert.equal(doc.irVersion, 1)
  assert.equal(doc.pages.length, 1)
  assert.equal(doc.pages[0].box.children.length, 1)
  rmSync(dir, { recursive: true, force: true })
})

test('schema --format=markdown renders the same reference as docs', () => {
  const r = run(['schema', '--format=markdown'])
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /^# DesignMockdown 语言参考/)
  assert.match(r.out, /## 组件/)
})

test('docs --check passes on a fresh checkout and fails loudly when stale', () => {
  const ok = run(['docs', '--check'])
  assert.equal(ok.code, 0, ok.out)
  assert.match(ok.out, /docs[\\/]reference\.md is up to date/)
})

test('help lists the new commands', () => {
  const r = run(['--help'])
  assert.match(r.out, /designmockdown fmt\s+<file\|dir>/)
  assert.match(r.out, /designmockdown ir\s+<file\.dm>/)
  assert.match(r.out, /designmockdown check\s+<file\|dir>/)
})

test('--version prints the version npm installed, wherever it is called from', () => {
  const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'))
  // One source of truth: a hardcoded string in the CLI would go stale on the first version bump
  for (const args of [['--version'], ['-v'], ['check', '--version']]) {
    const r = run(args)
    assert.equal(r.code, 0, r.out)
    assert.equal(r.out.trim(), pkg.version, `designmockdown ${args.join(' ')}`)
  }
})

test('docs --check looks at the package, not at the current directory', () => {
  // Consumers run this from their own project, where no docs/ exists. Resolving against cwd made the
  // shipped reference look stale — and 'fixing' it would have written a docs/ into their repo.
  const dir = tmp()
  try {
    const r = run(['docs', '--check'], dir)
    assert.equal(r.code, 0, r.out)
    assert.match(r.out, /is up to date/)
    assert.equal(existsSync(join(dir, 'docs')), false, 'must not create docs/ in the caller directory')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
