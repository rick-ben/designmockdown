import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyEdit, createWorkbench } from '../src/workbench/server.ts'
import { readAppAsset } from '../src/workbench/app.ts'

// --- applyEdit: the pure half ------------------------------------------------

const SRC = `---
canvas: phone
---
@page T
@col {gap=12, p=16}
  @text 标题
  @button 提交 {primary}
`

test('applyEdit with a whole source replaces the document', () => {
  assert.equal(applyEdit(SRC, { source: '@page 新\n' }), '@page 新\n')
})

test('applyEdit applies a line edit', () => {
  const out = applyEdit(SRC, { lineEdits: [{ line: 7, text: '  @button 立即购买 {primary}' }] })
  assert.match(out, /@button 立即购买/)
})

test('applyEdit inserts lines', () => {
  // Line 6 is `@text 标题`, so the new line lands directly after it
  const out = applyEdit(SRC, { insert: { after: 6, lines: ['@text 新增'], indent: 2 } })
  assert.match(out, /@text 标题\n {2}@text 新增\n {2}@button/)
})

test('applyEdit deletes a range', () => {
  const out = applyEdit(SRC, { delete: { from: 7, to: 7 } })
  assert.ok(!out.includes('@button'))
})

test('applyEdit moves a line', () => {
  const out = applyEdit(SRC, { move: { from: 7, to: 6 } })
  const lines = out.split('\n')
  assert.match(lines[5], /@button/)
  assert.match(lines[6], /@text 标题/)
})

test('applyEdit applies several operations in order', () => {
  const out = applyEdit(SRC, {
    lineEdits: [{ line: 7, text: '  @button 改名 {primary}' }],
    insert: { after: 7, lines: ['@text 追加'], indent: 2 },
  })
  assert.match(out, /@button 改名/)
  assert.match(out, /@text 追加/)
})

test('applyEdit with an empty request is the identity', () => {
  assert.equal(applyEdit(SRC, {}), SRC)
})

// --- the server: the stateful half -------------------------------------------

/** Start a workbench on an ephemeral port and return a fetch helper */
async function withServer(
  source: string,
  fn: (base: string, file: string) => Promise<void>,
  options: { allowSave?: boolean } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'designmockdown-wb-'))
  const file = join(dir, 'page.dm')
  writeFileSync(file, source, 'utf8')
  const { server } = createWorkbench({ file, port: 0, ...options })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  const base = `http://127.0.0.1:${port}`
  try {
    await fn(base, file)
  } finally {
    await new Promise<void>((r) => server.close(() => r()))
    rmSync(dir, { recursive: true, force: true })
  }
}

test('GET / serves the canvas app shell', async () => {
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/')
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /text\/html/)
    const html = await res.text()
    // dist/app is a build artifact: a fresh checkout gets the fallback notice, not a blank page
    assert.match(html, /DesignMockdown|画布应用尚未构建/)
  })
})

test('GET /api/bootstrap returns the document, the SVG and the targets', async () => {
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/api/bootstrap')
    assert.equal(res.status, 200)
    const data = (await res.json()) as Record<string, unknown>
    assert.equal(data.name, 'page.dm')
    assert.match(String(data.source), /@button 提交/)
    assert.match(String(data.svg), /<svg/)
    // Edit mode must be on, otherwise the canvas cannot be clicked
    assert.match(String(data.svg), /data-mk-node="/)
    assert.deepEqual(data.canvas, { width: 375, height: 812 })
    const targets = data.targets as { name?: string; line: number }[]
    assert.ok(targets.some((t) => t.name === 'button'), 'the button must be an editable target')
  })
})

test('GET /api/components lists the registry', async () => {
  await withServer(SRC, async (base) => {
    const data = (await (await fetch(base + '/api/components')).json()) as { components: { name: string }[] }
    assert.ok(data.components.length > 5, 'the panel needs the whole registry')
    assert.ok(data.components.some((c) => c.name === 'button'))
  })
})

test('POST /api/edit applies a line edit and re-renders', async () => {
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/api/edit', {
      method: 'POST',
      body: JSON.stringify({ lineEdits: [{ line: 7, text: '  @button 立即购买 {primary}' }] }),
    })
    const data = (await res.json()) as { ok: boolean; source: string; svg: string | null }
    assert.equal(data.ok, true)
    assert.match(data.source, /@button 立即购买/)
    assert.match(data.svg ?? '', /立即购买/)
  })
})

test('POST /api/edit keeps the source when it does not parse', async () => {
  // The editor must not lose what the user typed just because it is momentarily invalid
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/api/edit', {
      method: 'POST',
      body: JSON.stringify({ source: '---\ncanvas: phone\n---\n\n@page T\n@box {p=\n' }),
    })
    const data = (await res.json()) as { ok: boolean; source: string; svg: string | null; errors: unknown[] }
    assert.equal(data.ok, false)
    assert.match(data.source, /@box \{p=/)
    assert.equal(data.svg, null)
    assert.ok(data.errors.length > 0, 'the error must be reported')
  })
})

test('POST /api/edit rejects a malformed body', async () => {
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/api/edit', { method: 'POST', body: 'not json' })
    assert.equal(res.status, 400)
  })
})

test('POST /api/edit rejects an out-of-range line without changing the document', async () => {
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/api/edit', {
      method: 'POST',
      body: JSON.stringify({ lineEdits: [{ line: 99, text: 'x' }] }),
    })
    assert.equal(res.status, 400)
    const after = (await (await fetch(base + '/api/bootstrap')).json()) as { source: string }
    assert.match(after.source, /@button 提交/, 'the document must be untouched')
  })
})

test('POST /api/save writes the file', async () => {
  await withServer(SRC, async (base, file) => {
    await fetch(base + '/api/edit', {
      method: 'POST',
      body: JSON.stringify({ lineEdits: [{ line: 7, text: '  @button 已保存 {primary}' }] }),
    })
    const res = await fetch(base + '/api/save', { method: 'POST' })
    assert.equal(res.status, 200)
    assert.match(readFileSync(file, 'utf8'), /@button 已保存/)
  })
})

test('POST /api/save refuses to write a document that does not parse', async () => {
  await withServer(SRC, async (base, file) => {
    const before = readFileSync(file, 'utf8')
    await fetch(base + '/api/edit', {
      method: 'POST',
      body: JSON.stringify({ source: '---\ncanvas: phone\n---\n\n@page T\n@box {p=\n' }),
    })
    const res = await fetch(base + '/api/save', { method: 'POST' })
    assert.equal(res.status, 409)
    assert.equal(readFileSync(file, 'utf8'), before, 'the file on disk must be unchanged')
  })
})

test('an unknown path is a 404', async () => {
  await withServer(SRC, async (base) => {
    assert.equal((await fetch(base + '/nope')).status, 404)
  })
})

test('the server survives a file that does not exist yet', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'designmockdown-wb-'))
  const file = join(dir, 'missing.dm')
  try {
    const { server } = createWorkbench({ file, port: 0 })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const addr = server.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0
    const data = (await (await fetch(`http://127.0.0.1:${port}/api/bootstrap`)).json()) as { source: string }
    assert.equal(data.source, '', 'a missing file starts empty rather than crashing')
    await new Promise<void>((r) => server.close(() => r()))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- preview mode: the same canvas, without the write path --------------------

test('preview mode applies in-memory tweaks but refuses to write the file', async () => {
  await withServer(
    SRC,
    async (base, file) => {
      const before = readFileSync(file, 'utf8')
      const boot = (await (await fetch(base + '/api/bootstrap')).json()) as { allowSave: boolean; readonly: boolean }
      assert.equal(boot.allowSave, false)
      assert.equal(boot.readonly, false, 'preview is still editable on screen')
      const op = await fetch(base + '/api/op', {
        method: 'POST',
        body: JSON.stringify({ type: 'attr', line: 7, key: 'size', value: 'xl' }),
      })
      assert.equal(op.status, 200)
      const save = await fetch(base + '/api/save', { method: 'POST' })
      assert.equal(save.status, 403)
      assert.equal(readFileSync(file, 'utf8'), before, 'the review must never touch disk')
    },
    { allowSave: false },
  )
})

test('the app asset route cannot read files outside dist/app', async () => {
  await withServer(SRC, async (base) => {
    // Encoded separators survive fetch's URL normalisation, so the server sees the traversal
    const res = await fetch(base + '/assets/..%2f..%2f..%2fpackage.json')
    assert.equal(res.status, 404)
    assert.equal(readAppAsset('../package.json'), null)
  })
})
