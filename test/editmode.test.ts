import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'

function render(source: string, opts: { editMode?: boolean; interactive?: boolean } = {}) {
  const page = parse(source)
  const { result } = { result: resolve(page) }
  return renderSvg(result.page, result.theme, result.canvas, opts)
}

const SRC = `---
canvas: phone
---
@page T
@col {gap=12, p=16}
  @text 标题
  @button 提交 {primary}
`

test('editMode tags every box with its AST node id', () => {
  const svg = render(SRC, { editMode: true })
  const ids = [...svg.matchAll(/data-mk-node="([^"]+)"/g)].map((m) => m[1])
  assert.ok(ids.length >= 3, `expected the page, col, text and button to be tagged, got ${ids.length}`)
  // Ids must be unique, otherwise a click could resolve to the wrong node
  assert.equal(new Set(ids).size, ids.length)
})

test('the default output carries no editing hooks', () => {
  // A design draft delivered as SVG must stay clean; this is the regression guard for that
  const svg = render(SRC)
  assert.ok(!svg.includes('data-mk-node'), 'static export must not carry node ids')
})

test('editMode adds only hooks, never geometry', () => {
  // Everything edit mode adds is removable: the node ids and the invisible hit areas. Stripping
  // both must leave the static export byte for byte, so an editing canvas and a delivered SVG
  // can never disagree about where something is.
  const withMode = render(SRC, { editMode: true })
  const stripped = withMode
    .replace(/ data-mk-node="[^"]*"/g, '')
    .replace(/<rect width="[\d.]+" height="[\d.]+" fill="none" pointer-events="all"\/>/g, '')
  assert.equal(stripped, render(SRC))
})

test('every editable box gets an invisible hit area in edit mode', () => {
  // SVG hit-tests paint, not boxes: without this a container's padding swallows the click and
  // the canvas reads it as "clicked nothing", which silently cleared the selection.
  const edit = render(SRC, { editMode: true })
  const stat = render(SRC)
  const hits = (svg: string) => svg.match(/pointer-events="all"/g)?.length ?? 0
  assert.ok(hits(edit) >= 3, `expected a hit area per box, got ${hits(edit)}`)
  assert.equal(hits(stat), 0, 'a delivered SVG must not carry hit areas')
})

test('editMode tags a node whose id contains characters needing escaping', () => {
  const svg = render(`---
canvas: phone
---
@page T
@box #a-b_c 内容
`, { editMode: true })
  assert.match(svg, /data-mk-node="a-b_c"/)
})

test('editMode works alongside interactive mode', () => {
  const svg = render(`---
canvas: phone
---
@page T
@button 去 {onclick=goto:other}
`, { editMode: true, interactive: true })
  assert.match(svg, /data-mk-node="/)
  assert.match(svg, /data-mk-onclick="goto:other"/)
})

test('a node id resolves back to a real AST node', () => {
  // The whole point of the attribute: the id must be one the AST actually uses
  const page = parse(SRC)
  const { result } = { result: resolve(page) }
  const svg = renderSvg(result.page, result.theme, result.canvas, { editMode: true })
  const ids = [...svg.matchAll(/data-mk-node="([^"]+)"/g)].map((m) => m[1])

  const seen = new Set<string>()
  const walk = (n: any) => {
    if (n?.id) seen.add(n.id)
    for (const c of n?.children ?? []) walk(c)
    for (const s of Object.values(n?.slots ?? {}) as any[][]) for (const x of s) walk(x)
  }
  walk(result.page)
  for (const id of ids) assert.ok(seen.has(id), `node id ${id} is not in the AST`)
})
