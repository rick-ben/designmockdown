import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import {
  createPlayground,
  decodeShare,
  encodeShare,
  PLAYGROUND_EXAMPLES,
  playgroundDocument,
  playgroundHtml,
  renderPlayground,
} from '../src/playground/index.ts'

const LOGIN = PLAYGROUND_EXAMPLES[0].source

test('every built-in example renders cleanly', () => {
  assert.ok(PLAYGROUND_EXAMPLES.length >= 8, 'the gallery should show a representative spread')
  const names = new Set<string>()
  for (const example of PLAYGROUND_EXAMPLES) {
    names.add(example.name)
    const out = renderPlayground(example.source)
    assert.equal(out.ok, true, `${example.name}: ${out.diagnostics.map((d) => d.message).join(', ')}`)
    assert.equal(
      out.diagnostics.filter((d) => d.severity === 'error').length,
      0,
      `${example.name} must not ship an error diagnostic`
    )
    assert.ok(out.pages.length > 0)
    assert.match(out.pages[0].svg, /^<svg/)
  }
  assert.equal(names.size, PLAYGROUND_EXAMPLES.length, 'example names double as picker labels and must be unique')
})

test('a broken document comes back as a diagnostic, not an exception', () => {
  const out = renderPlayground('@page p\n@nope x')
  assert.equal(out.ok, false)
  assert.equal(out.pages.length, 0)
  assert.equal(out.diagnostics[0].severity, 'error')
  assert.equal(out.diagnostics[0].pos?.line, 2)
})

test('rendering is pure: the same source twice gives the same SVG', () => {
  assert.equal(renderPlayground(LOGIN).pages[0].svg, renderPlayground(LOGIN).pages[0].svg)
})

test('the HTML export contains one frame per page', () => {
  // Pick the multi-page example by shape, not by index: the gallery is meant to grow and reorder
  const multi = PLAYGROUND_EXAMPLES.find((e) => renderPlayground(e.source).pages.length > 1)!
  const count = renderPlayground(multi.source).pages.length
  const html = playgroundHtml(multi.source)
  assert.match(html, /<!doctype html>/i)
  assert.equal((html.match(/class="frame"/g) ?? []).length, count)
})

test('the served page bootstraps the editor with the initial source', async () => {
  const { server } = createPlayground({ source: LOGIN, port: 0 })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  const base = `http://127.0.0.1:${port}`
  try {
    const page = await fetch(`${base}/`)
    assert.equal(page.status, 200)
    const html = await page.text()
    assert.match(html, /<textarea id="source"/)
    assert.equal(html.includes(JSON.stringify(LOGIN).slice(1, 20)), true, 'initial source must be embedded')

    const examples = (await fetch(`${base}/api/examples`).then((r) => r.json())) as { examples: unknown[] }
    assert.equal(examples.examples.length, PLAYGROUND_EXAMPLES.length)

    const rendered = (await fetch(`${base}/api/render`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: '@page p\n@text 你好' }),
    }).then((r) => r.json())) as { ok: boolean; pages: { svg: string }[] }
    assert.equal(rendered.ok, true)
    assert.match(rendered.pages[0].svg, /你好/)

    const bad = await fetch(`${base}/api/render`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    })
    assert.equal(bad.status, 400)

    const svg = await fetch(`${base}/api/export`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: LOGIN, format: 'svg' }),
    })
    assert.equal(svg.status, 200)
    assert.match(svg.headers.get('content-disposition') ?? '', /designmockdown\.svg/)
    assert.match(await svg.text(), /^<svg/)
  } finally {
    await new Promise<void>((done) => server.close(() => done()))
  }
})


test('share payloads round-trip and stay URL-safe', () => {
  for (const example of PLAYGROUND_EXAMPLES) {
    const hash = encodeShare(example.source)
    assert.equal(decodeShare(hash), example.source, `${example.name} must survive the round trip`)
    assert.match(hash, /^[A-Za-z0-9_-]+$/, 'base64url, so a link survives every chat client')
  }
  // A truncated link is a user error: the decoder reports null instead of throwing
  assert.equal(decodeShare('definitely-not-deflate'), null)
  // Cut a real payload in half: the deflate stream is incomplete and must be reported, not guessed
  const long = encodeShare(PLAYGROUND_EXAMPLES[1].source)
  assert.equal(decodeShare(long.slice(0, Math.floor(long.length / 2))), null)
})

test('share links beat percent-encoding by a wide margin', () => {
  // The point of compressing is a pasteable URL; if this ever regresses, a link becomes a wall of %
  const source = PLAYGROUND_EXAMPLES[1].source
  assert.ok(encodeShare(source).length < encodeURIComponent(source).length / 2)
})

test('the share endpoints encode and decode, and reject junk', async () => {
  const { server } = createPlayground({ source: LOGIN, port: 0 })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  const base = `http://127.0.0.1:${port}`
  try {
    const shared = (await fetch(`${base}/api/share`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: LOGIN }),
    }).then((r) => r.json())) as { hash: string }
    assert.equal(decodeShare(shared.hash), LOGIN)

    const back = (await fetch(`${base}/api/unshare`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hash: shared.hash }),
    }).then((r) => r.json())) as { source: string }
    assert.equal(back.source, LOGIN)

    const bad = await fetch(`${base}/api/unshare`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hash: 'garbage' }),
    })
    assert.equal(bad.status, 400)
  } finally {
    await new Promise<void>((done) => server.close(() => done()))
  }
})

test('the page carries the draft, the share button and the inline confirm', () => {
  const html = playgroundDocument(LOGIN)
  for (const marker of ['id="share"', 'localStorage', 'DRAFT_KEY', 'confirmWith', '#s=', 'ask-yes']) {
    assert.ok(html.includes(marker), `the playground page is missing ${marker}`)
  }
  // Native dialogs are noisy and some webviews swallow them; the page confirms in place
  assert.equal(html.includes('window.confirm('), false)
})

test('the inline script is valid JavaScript', () => {
  // A stray backtick in the template string would only show up as a blank page, so parse it here
  const html = playgroundDocument(LOGIN)
  const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? ''
  assert.ok(script.length > 1000)
  assert.doesNotThrow(() => new Function(script))
})
test('the playground page never writes to disk', () => {
  // The module reads nothing but the examples embedded in it, so a write would be a bug by design
  const source = readFileSync(new URL('../src/playground/index.ts', import.meta.url), 'utf8')
  for (const forbidden of ['writeFileSync', 'mkdirSync', 'rmSync', 'unlinkSync']) {
    assert.equal(source.includes(forbidden), false, `playground must not call ${forbidden}`)
  }
})
