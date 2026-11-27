import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorkbench, type Bootstrap } from '../src/workbench/server.ts'

const SOURCE = '@page 首页\n@text 你好\n'

async function start(collab: boolean): Promise<{ base: string; close: () => Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), 'mk-collab-wire-'))
  const file = join(dir, 'page.dm')
  writeFileSync(file, SOURCE, 'utf8')
  const { server } = createWorkbench({ file, port: 0, collab })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  return {
    base: `http://127.0.0.1:${port}`,
    close: async () => {
      await new Promise<void>((done) => server.close(() => done()))
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

test('--collab exposes a room named after the file', async () => {
  const app = await start(true)
  try {
    const boot = (await fetch(`${app.base}/api/bootstrap`).then((r) => r.json())) as Bootstrap
    assert.ok(boot.collab, 'bootstrap must carry the collab endpoint when the flag is on')
    assert.equal(boot.collab!.path, '/__designmockdown/collab')
    assert.match(boot.collab!.room, /^[A-Za-z0-9_-]{12}$/)
    assert.equal(boot.rev, 0)
  } finally {
    await app.close()
  }
})

test('without --collab no room is advertised', async () => {
  const app = await start(false)
  try {
    const boot = (await fetch(`${app.base}/api/bootstrap`).then((r) => r.json())) as Bootstrap
    assert.equal(boot.collab, undefined)
  } finally {
    await app.close()
  }
})

test('a stale whole-document push is rejected; a fresh one is applied', async () => {
  const app = await start(true)
  try {
    const post = (body: unknown): Promise<Response> =>
      fetch(`${app.base}/api/edit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

    // Based on rev 0, which is still current
    const first = await post({ source: '@page 首页\n@text 第一版\n', base: 0 })
    assert.equal(first.status, 200)
    const afterFirst = (await first.json()) as Bootstrap
    assert.equal(afterFirst.rev, 1)

    // Another tab still believes the document is at rev 0: reject, and hand back the truth
    const stale = await post({ source: '@page 首页\n@text 旧内容\n', base: 0 })
    assert.equal(stale.status, 409)
    const rejected = (await stale.json()) as { error: string; rev: number; source: string }
    assert.equal(rejected.error, 'stale')
    assert.equal(rejected.rev, 1)
    assert.match(rejected.source, /第一版/)

    // Rebased on rev 1 it goes through
    const second = await post({ source: '@page 首页\n@text 第二版\n', base: 1 })
    assert.equal(second.status, 200)
    assert.equal(((await second.json()) as Bootstrap).rev, 2)
  } finally {
    await app.close()
  }
})

test('line edits need no base: the server applies them against its own text', async () => {
  const app = await start(true)
  try {
    const res = await fetch(`${app.base}/api/edit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: '@page 首页\n@text 改过\n' }),
    })
    assert.equal(res.status, 200)
  } finally {
    await app.close()
  }
})
