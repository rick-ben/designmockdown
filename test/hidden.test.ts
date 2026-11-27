import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { renderSvg } from '../src/render/svg.ts'
import type { LayoutBox } from '../src/layout/types.ts'

function root(source: string): LayoutBox {
  const page = parse(source, 'hidden.test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas)
}

const HEAD = '---\nwidth: 300\nheight: 400\n---\n\n@page P\n\n'

test('a hidden child takes no space, so the siblings move up', () => {
  const shown = root(`${HEAD}@box {gap=0}\n  @text One\n  @text Two`).children[0]
  const hidden = root(`${HEAD}@box {gap=0}\n  @text One\n  @text Two {hidden}`).children[0]
  assert.equal(hidden.children.length, 1, 'the hidden child must not be laid out at all')
  assert.ok(hidden.height < shown.height, 'its height must go back to the box')
})

test('hidden removes the node from the drawing, not from the source', () => {
  const source = `${HEAD}@box {gap=0}\n  @text 看得见\n  @text 看不见 {hidden}`
  const page = parse(source, 'hidden.test.dm')
  const { theme, canvas } = resolve(page)
  const svg = renderSvg(page, theme, canvas, {})
  assert.ok(svg.includes('看得见'))
  assert.ok(!svg.includes('看不见'), 'a hidden node must not paint in any backend')
})

test('an unknown attribute would warn, so hidden has to be a known style key', () => {
  const page = parse(`${HEAD}@text 标题 {hidden}`, 'hidden.test.dm')
  const { warnings } = resolve(page)
  assert.deepEqual(warnings, [])
})

test('a hidden table still feeds its chart', () => {
  // The whole point of hide-not-delete: the table is data, the chart is the picture
  const source = [
    HEAD,
    '@table {id=sales, hidden}',
    '  | 月份 | 销量 |',
    '  | 一月 | 12 |',
    '  | 二月 | 18 |',
    '',
    '@chart-bar {from=#sales}',
  ].join('\n')
  const box = root(source)
  assert.equal(box.children.length, 1, 'only the chart is laid out')
  const chart = box.children[0]
  assert.equal(chart.kind, 'chart-bar')
  const data = (chart as LayoutBox & { node?: { chart?: { series: number[][] } } }).node?.chart
  assert.deepEqual(
    data?.series.map((s) => s.values),
    [[12, 18]],
    'the numbers still come from the hidden table',
  )
})

test('a hidden slot child is not measured either', () => {
  const box = root(`${HEAD}@input {w=full}\n  @icon search {slot=append}\n  @icon close {slot=append, hidden}`)
  const input = box.children[0]
  assert.equal(input.slots.append?.length, 1, 'the hidden append icon must not be placed')
})

test('hiding a container hides its subtree', () => {
  const box = root(`${HEAD}@card {hidden}\n  @text 里面的\n@text 外面的`)
  assert.equal(box.children.length, 1, 'the card and everything inside it is gone')
  assert.equal(box.children[0].text, '外面的')
})