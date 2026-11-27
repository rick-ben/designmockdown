/**
 * The palette: what the client is told about the components, and the thumbnails it draws.
 *
 * Both are server-side: the client has no copy of the registry and no renderer, so these two
 * endpoints are the whole of what "drag a component onto the page" needs to look right.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorkbench } from '../src/workbench/server.ts'
import { componentSummaries, componentGroups } from '../src/components/registry.ts'

const SRC = [
  '---',
  'canvas: phone',
  '---',
  "@define feature-card",
  '  @card 今日 {p=12}',
  '    @text 一杯好咖啡',
  '    @button 立即购买',
  '',
  '@page 首页',
  '  @feature-card',
  '  @text 尾部',
  '',
].join('\n')

async function withServer(source: string, fn: (base: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'designmockdown-pal-'))
  const file = join(dir, 'page.dm')
  writeFileSync(file, source, 'utf8')
  const { server } = createWorkbench({ file, port: 0 })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  try {
    await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise<void>((r) => server.close(() => r()))
    rmSync(dir, { recursive: true, force: true })
  }
}

test('the palette metadata carries a group, a sample and a container flag', () => {
  const rows = componentSummaries()
  const card = rows.find((r) => r.name === 'card')
  const text = rows.find((r) => r.name === 'text')
  assert.equal(card?.container, true)
  // A text is a leaf: dropping onto it means "beside it", which needs the flag to be false
  assert.equal(text?.container, false)
  assert.ok(card?.sample, 'the thumbnail needs something to draw')
  // Groups come from the registry, in display order, and the client must not have to guess
  const labels = componentGroups().map((g) => g.label)
  assert.deepEqual(
    rows.every((r) => labels.includes(r.group)),
    true,
  )
})

test('GET /api/bootstrap tells the client about built-ins and user-defined components', async () => {
  await withServer(SRC, async (base) => {
    const data = (await (await fetch(base + '/api/bootstrap')).json()) as {
      components: { name: string; container: boolean }[]
      componentGroups: { label: string }[]
      defines: { name: string; sample: string }[]
    }
    assert.ok(data.components.length > 30)
    assert.ok(data.components.some((c) => c.container))
    assert.ok(data.componentGroups.length > 0)
    assert.deepEqual(
      data.defines.map((d) => d.name),
      ['feature-card'],
    )
  })
})

test('GET /api/thumb renders a built-in component as an svg', async () => {
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/api/thumb?name=card&theme=light&v=1')
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /image\/svg\+xml/)
    const svg = await res.text()
    assert.match(svg, /^<svg/)
    // The thumbnail page is the documented 288x132, which the palette box keeps as its ratio
    assert.match(svg, /width="288"/)
    assert.match(svg, /height="132"/)
  })
})

test('GET /api/thumb renders a user-defined component from the live source', async () => {
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/api/thumb?name=feature-card&define=1&theme=light&v=1')
    assert.equal(res.status, 200)
    const svg = await res.text()
    // The template's own content is what proves this is not an empty box
    assert.match(svg, /一杯好咖啡/)
  })
})

test('GET /api/thumb answers 404 for a component that does not exist', async () => {
  await withServer(SRC, async (base) => {
    const res = await fetch(base + '/api/thumb?name=nope&theme=light')
    assert.equal(res.status, 404)
  })
})

test('GET /api/thumb follows the theme it is asked for', async () => {
  await withServer(SRC, async (base) => {
    const light = await (await fetch(base + '/api/thumb?name=card&theme=light&v=1')).text()
    const dark = await (await fetch(base + '/api/thumb?name=card&theme=dark&v=1')).text()
    assert.notEqual(light, dark, 'a dark thumbnail on a light canvas would read as broken')
  })
})