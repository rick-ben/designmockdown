/**
 * Charts fed by a table (`@chart-bar {from=#sales}`).
 *
 * The binding is the whole feature: the table is the only place the numbers live, so these tests
 * check that the numbers actually travel - and that a chart never silently falls back to its demo
 * data while claiming to be bound.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { applyOp } from '../src/workbench/server.ts'
import type { ComponentNode } from '../src/core/ast.ts'

function doc(body: string): string {
  return ['---', 'width: 400', 'height: 400', '---', '@page P', body].join('\n')
}

/** The chart node on page 1, by component name */
function chart(src: string, name = 'chart-bar'): ComponentNode {
  const page = parse(src, 't.dm')
  resolve(page)
  const node = page.children.find((n) => n.type === 'component' && n.name === name)
  assert.ok(node, `${name} should be on the page`)
  return node as ComponentNode
}

const TABLE = ['  @table {id=sales}', '    | 月份 | 销量 | 利润 |', '    | 一月 | 12 | 4 |', '    | 二月 | 18 | 7 |'].join('\n')

test('a bound chart takes labels and one series per numeric column', () => {
  const node = chart(doc([TABLE, '  @chart-bar {from=#sales}'].join('\n')))
  assert.deepEqual(node.chart?.labels, ['一月', '二月'])
  assert.deepEqual(node.chart?.series, [
    { name: '销量', values: [12, 18] },
    { name: '利润', values: [4, 7] },
  ])
})

test('every chart kind binds; a pie keeps only the first numeric column', () => {
  for (const name of ['chart-line', 'chart-bar']) {
    const node = chart(doc([TABLE, `  @${name} {from=#sales}`].join('\n')), name)
    assert.equal(node.chart?.series.length, 2, `${name} draws both numeric columns`)
  }
  // A pie answers 'how is the total split' - one series. Extra columns would have to become
  // separate pies, and silently picking column two is worse than saying so.
  const pie = chart(doc([TABLE, '  @chart-pie {from=#sales}'].join('\n')), 'chart-pie')
  assert.deepEqual(pie.chart?.series, [{ name: '销量', values: [12, 18] }])
})

test('derived data never lands in attrs, so the panel cannot edit a value that gets recomputed', () => {
  const node = chart(doc([TABLE, '  @chart-bar {from=#sales}'].join('\n')))
  assert.deepEqual(node.attrs, { from: '#sales' })
})

test('the numbers reach the SVG: a legend names both series', () => {
  const src = doc([TABLE, '  @chart-bar {from=#sales}'].join('\n'))
  const page = parse(src, 't.dm')
  const r = resolve(page)
  const svg = renderSvg(page, r.theme, r.canvas)
  assert.match(svg, /销量/)
  assert.match(svg, /利润/)
  // The demo data has six bars; the table has two categories, so the binding clearly won
  assert.doesNotMatch(svg, />34</)
})

test('editing a cell changes the chart - that is what binding buys', () => {
  const before = doc([TABLE, '  @chart-bar {from=#sales}'].join('\n'))
  const edited = TABLE.replace('| 一月 | 12 | 4 |', '| 一月 | 30 | 4 |')
  const after = doc([edited, '  @chart-bar {from=#sales}'].join('\n'))
  assert.equal(chart(before).chart?.series[0].values[0], 12)
  assert.equal(chart(after).chart?.series[0].values[0], 30, 'the chart follows the table')
  assert.equal(chart(after).chart?.series[1].values[0], 4, 'other columns are untouched')
})

test('a table with no numeric column is an error, not an empty chart', () => {
  const src = doc(['  @table {id=t}', '    | 名称 | 备注 |', '    | a | b |', '  @chart-bar {from=#t}'].join('\n'))
  assert.throws(() => resolve(parse(src, 't.dm')), /没有可作图的数字列/)
})

test('a header-only table is an error too', () => {
  const src = doc(['  @table {id=t}', '    | 月份 | 销量 |', '  @chart-bar {from=#t}'].join('\n'))
  assert.throws(() => resolve(parse(src, 't.dm')), /还没有数据行/)
})

test('binding to a missing id or to a non-table explains itself', () => {
  assert.throws(() => resolve(parse(doc('  @chart-bar {from=#nope}'), 't.dm')), /找不到 id/)
  const notTable = doc(['  @card {id=c}', '  @chart-bar {from=#c}'].join('\n'))
  assert.throws(() => resolve(parse(notTable, 't.dm')), /不是表格/)
})

test('cells tolerate % and thousands separators; blank cells drop the column', () => {
  const src = doc([
    '  @table {id=t}',
    '    | 月 | 增长 | 备注 |',
    '    | 一 | 1,200% | 好 |',
    '    | 二 | 900% | 差 |',
    '  @chart-bar {from=#t}',
  ].join('\n'))
  const node = chart(src)
  assert.deepEqual(node.chart?.series, [{ name: '增长', values: [1200, 900] }])
})

test('id= names a node even when the line has no content to follow a #id', () => {
  const src = doc(['  @table {id=sales}', '    | 月份 | 销量 |', '    | 一月 | 12 |', '  @chart-bar {from=#sales}'].join('\n'))
  const page = parse(src, 't.dm')
  resolve(page)
  assert.equal(page.children[0].id, 'sales', 'the id comes from the attribute')
  const first = page.children[0] as ComponentNode
  assert.equal('id' in first.attrs, false, 'and leaves attrs, so layout never sees it')
})

test('two nodes cannot share a name', () => {
  const src = doc(['  @card {id=dup}', '  @card {id=dup}'].join('\n'))
  assert.throws(() => resolve(parse(src, 't.dm')), /重复/)
})

test('the chart op names the table and inserts a bound chart right below it', () => {
  const src = ['@page 首页', '  @table', '    | 月份 | 销量 |', '    | 一月 | 12 |', '    | 二月 | 18 |', ''].join('\n')
  const out = applyOp(src, { type: 'chart', line: 2, endLine: 5, indent: 2, kind: 'bar' })
  const lines = out.split('\n')
  assert.equal(lines[1], '  @table {id=table1}')
  assert.equal(lines[5], '  @chart-bar {from=#table1}')
  // The result has to parse and actually bind - a correct-looking string is not the goal
  const page = parse(out, 't.dm')
  resolve(page)
  const node = page.children[1] as ComponentNode
  assert.deepEqual(node.chart?.series[0].values, [12, 18])
})

test('the chart op reuses a name the table already has', () => {
  const src = ['@page 首页', '  @table #sales 销量', '    | 月份 | 销量 |', '    | 一月 | 12 |', ''].join('\n')
  const out = applyOp(src, { type: 'chart', line: 2, endLine: 4, indent: 2, kind: 'line' })
  assert.match(out.split('\n')[4], /@chart-line \{from=#sales\}/)
  assert.equal(out.split('\n')[1], '  @table #sales 销量', 'no second name is added')
})

test('the chart op picks a name that is not taken', () => {
  const src = ['@page 首页', '  @table {id=table1}', '    | 月份 | 销量 |', '    | 一月 | 12 |', '  @table', '    | 月份 | 销量 |', '    | 三月 | 5 |', ''].join('\n')
  const out = applyOp(src, { type: 'chart', line: 5, endLine: 7, indent: 2, kind: 'pie' })
  assert.match(out, /@table \{id=table2\}/)
  assert.match(out, /@chart-pie \{from=#table2\}/)
})