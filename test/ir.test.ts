import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { boxToIr, documentToIr, pageToIr, type IrBox } from '../src/output/ir.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { collectRects } from '../src/workbench/geometry.ts'
import type { LayoutBox } from '../src/layout/types.ts'

function ir(source: string) {
  const page = parse(source, 'ir.dm')
  const result = resolve(page)
  return { ir: pageToIr(result.page, result.theme, result.canvas, 'p'), theme: result.theme, canvas: result.canvas }
}

test('the root box covers the canvas and keeps its kind', () => {
  const { ir: page, canvas } = ir('@page p\n@text 你好')
  assert.equal(page.box.kind, 'page')
  assert.deepEqual(page.box.rect, { x: 0, y: 0, w: canvas.width, h: canvas.height })
  assert.equal(page.key, 'p')
  assert.equal(page.title, 'p')
})

test('rect coordinates follow the LayoutBox convention (relative to the parent content origin)', () => {
  const source = '@page p\n@box {p=20}\n  @text 你好'
  const page = parse(source, 'ir.dm')
  const result = resolve(page)
  const root: LayoutBox = layoutPage(result.page, result.theme, result.canvas)
  const child = root.children[0]
  const irChild = boxToIr(child)
  assert.equal(irChild.rect.x, child.x)
  assert.equal(irChild.rect.y, child.y)
  assert.equal(irChild.rect.w, child.width)
  assert.equal(irChild.rect.h, child.height)
})

test('the IR holds no AST: no node, no rawTail', () => {
  const { ir: page } = ir('@page p\n@card 标题 {p=10}\n  @text 副标题')
  const json = JSON.stringify(page)
  assert.equal(json.includes('"node"'), false)
  assert.equal(json.includes('rawTail'), false)
})

test('slot children stay in their slot', () => {
  const { ir: page } = ir('@page p\n@input 手机号\n  @button 获取验证码 {slot=append}')
  const input = page.box.children.find((b) => b.kind === 'input')
  assert.ok(input, 'expected an input box')
  assert.equal(input.slots?.append?.length, 1)
  assert.equal(input.slots?.append?.[0].tag, 'button')
})

test('table rows are exported', () => {
  const { ir: page } = ir('@page p\n@table {id=sales}\n  | 月份 | 销量 |\n  | 一月 | 12 |')
  const table = page.box.children.find((b) => b.kind === 'table')
  assert.ok(table, 'expected a table box')
  assert.deepEqual(table.rows, [
    ['月份', '销量'],
    ['一月', '12'],
  ])
})

test('absolute positions match the geometry the canvas uses', () => {
  const source = '@page p\n@box {p=16}\n  @col {gap=8}\n    @text 一\n    @text 二'
  const page = parse(source, 'ir.dm')
  const result = resolve(page)
  const root = layoutPage(result.page, result.theme, result.canvas)
  const expected = new Map<string, { x: number; y: number; w: number; h: number; radius?: number }>()
  collectRects(root, 0, 0, expected)
  const irRoot = boxToIr(root)

  const walk = (box: IrBox, ox: number, oy: number): void => {
    const x = ox + box.rect.x
    const y = oy + box.rect.y
    const want = expected.get(box.id)
    assert.ok(want, `missing geometry for ${box.id}`)
    assert.deepEqual({ x, y }, { x: want.x, y: want.y }, `${box.id} sits at the wrong absolute position`)
    for (const child of box.children) walk(child, x, y)
    for (const list of Object.values(box.slots ?? {})) for (const child of list) walk(child, x, y)
  }
  walk(irRoot, 0, 0)
})

test('the IR is deterministic', () => {
  const a = ir('@page p\n@card 标题\n  @text 副标题')
  const b = ir('@page p\n@card 标题\n  @text 副标题')
  assert.equal(JSON.stringify(a.ir), JSON.stringify(b.ir))
})

test('documentToIr stamps the IR version', () => {
  const { ir: page } = ir('@page p\n@text 你好')
  const doc = documentToIr('x.dm', [page])
  assert.equal(doc.irVersion, 1)
  assert.equal(doc.file, 'x.dm')
  assert.equal(doc.pages.length, 1)
})
