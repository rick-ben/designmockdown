/**
 * Chart sources: `@chart-bar {from=#sales}` reads its numbers from another node.
 *
 * The point of a chart in a text-first tool is that the numbers already exist somewhere - usually
 * a `@table` written with pipe rows. Copying them into the chart would create two versions of the
 * same data that drift apart the moment someone edits one, so a bound chart keeps no data of its
 * own: this pass derives labels and series from the referenced node at resolve time.
 *
 * Derived data lands on the node (`chart` field), not in `attrs`: attributes are what the author
 * wrote and what the inspector edits, and writing computed numbers there would make them look
 * editable and then silently overwrite the edit on the next resolve.
 */

import type { AnyNode, ComponentNode, PageNode } from './ast.ts'
import { isContainer } from './ast.ts'
import { DesignMockdownError } from './errors.ts'

/** One column of numbers, with the header cell that names it */
export interface ChartSeries {
  name: string
  values: number[]
}

export interface ChartData {
  labels: string[]
  series: ChartSeries[]
}

/** Components that can be fed by a table */
const CHART_NAMES = new Set(['chart-line', 'chart-bar', 'chart-pie'])

/** Strip the `#` an author writes in front of a node id */
function refId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const id = raw.trim().replace(/^#/, '')
  return id.length > 0 ? id : null
}

/** Walk the page, handing back every node by id */
function indexById(page: PageNode): Map<string, AnyNode> {
  const out = new Map<string, AnyNode>()
  const visit = (node: AnyNode): void => {
    out.set(node.id, node)
    if (!isContainer(node)) return
    for (const child of node.children) visit(child)
    for (const list of Object.values(node.slots)) for (const child of list) visit(child)
  }
  visit(page)
  return out
}

/** A cell that holds a number, tolerating thousands separators and a trailing unit */
function cellNumber(cell: string): number | null {
  const text = cell.replace(/[\s,_]/g, '').replace(/[%]$/, '')
  if (text === '') return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

/**
 * Turn table rows into labels plus one series per numeric column.
 *
 * Row 0 is the header. The first column is always treated as the category (月份 / 渠道 / ...) and
 * every other column whose body is entirely numeric becomes a series. A table with no numeric
 * column is an error rather than an empty chart: a blank rectangle tells the reader nothing.
 */
export function tableToChart(rows: string[][], kind: string, line: number): ChartData {
  if (rows.length < 2) {
    throw new DesignMockdownError(
      '图表引用的表格还没有数据行',
      { line, col: 1 },
      '表格第一行是表头，下面至少写一行数字，例如 | 一月 | 12 |',
    )
  }
  const header = rows[0]
  const body = rows.slice(1)
  const labels = body.map((r) => (r[0] ?? '').trim())
  const series: ChartSeries[] = []

  const width = Math.max(...rows.map((r) => r.length))
  for (let col = 1; col < width; col++) {
    // A cell that is blank on a short row counts as missing, not as zero
    const cells = body.map((r) => (r[col] ?? '').trim())
    if (cells.some((c) => c === '')) continue
    const values = cells.map(cellNumber)
    if (values.some((v) => v === null)) continue
    series.push({ name: (header[col] ?? '').trim(), values: values as number[] })
  }

  if (series.length === 0) {
    throw new DesignMockdownError(
      '表格里没有可作图的数字列',
      { line, col: 1 },
      `${kind} 用第一列做标签，其余列必须整列都是数字（可以带 % 或千分位分隔符）`,
    )
  }
  if (kind === 'chart-pie' && series.length > 1) {
    // A pie answers "how is the total split" - one series. Extra columns would have to become
    // separate pies, which is a layout decision, not a silent pick of column two.
    series.length = 1
  }
  return { labels, series }
}

/**
 * Fill in `node.chart` for every bound chart on the page.
 *
 * Runs before validation and layout, so both see a plain node that happens to carry derived data.
 */
export function bindChartSources(page: PageNode): void {
  const byId = indexById(page)
  const visit = (node: AnyNode): void => {
    if (node.type === 'component') {
      const comp = node as ComponentNode
      if (CHART_NAMES.has(comp.name) && comp.attrs.from !== undefined && comp.attrs.from !== true) {
        const id = refId(comp.attrs.from)
        if (!id) {
          throw new DesignMockdownError(
            'from 要写表格的 id',
            { line: comp.pos.line, col: 1 },
            '例如 from=#sales，#sales 是 @table 后面写的 id',
          )
        }
        const target = byId.get(id)
        if (!target) {
          // The most likely cause is not a typo: `@table #sales` looks right but the lexer reads a
          // lone `#token` as content, so the table never got that name. Say so, do not just say 'not found'.
          const asText = [...byId.values()].some(
            (n) => n.type === 'component' && String(n.content ?? '').includes(`#${id}`),
          )
          throw new DesignMockdownError(
            `找不到 id 为 #${id} 的节点`,
            { line: comp.pos.line, col: 1 },
            asText
              ? `@table #${id} 后面没有内容时，#${id} 会被当成文字；改写成 @table {id=${id}}`
              : '写一个本页存在的 id，或者用面板里的「画成图表」自动生成',
          )
        }
        if (target.type !== 'component' || (target as ComponentNode).name !== 'table') {
          throw new DesignMockdownError(
            `#${id} 不是表格`,
            { line: comp.pos.line, col: 1 },
            '只有 @table 的管道行数据能被画成图表',
          )
        }
        const rows = (target as ComponentNode).rows ?? []
        comp.chart = tableToChart(rows, comp.name, (target as ComponentNode).pos.line)
      }
    }
    if (isContainer(node)) {
      for (const child of node.children) visit(child)
      for (const list of Object.values(node.slots)) for (const child of list) visit(child)
    }
  }
  visit(page)
}