import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyLineEdits,
  contentOnLine,
  componentNameOnLine,
  deleteLines,
  findAttrBlock,
  getAttrOnLine,
  insertLines,
  moveLine,
  parseAttrSpans,
  removeAttrOnLine,
  setAttrOnLine,
  setContentOnLine,
} from '../src/workbench/source.ts'

// --- line-level operations ---------------------------------------------------

test('applyLineEdits replaces only the named lines', () => {
  const src = '@page T\n@box {p=16}\n@text 说明\n'
  const out = applyLineEdits(src, [{ line: 2, text: '@box {p=24}' }])
  assert.equal(out, '@page T\n@box {p=24}\n@text 说明\n')
})

test('applyLineEdits preserves a trailing newline', () => {
  assert.equal(applyLineEdits('a\nb\n', [{ line: 1, text: 'x' }]), 'x\nb\n')
  assert.equal(applyLineEdits('a\nb', [{ line: 1, text: 'x' }]), 'x\nb')
})

test('applyLineEdits rejects an out-of-range line', () => {
  assert.throws(() => applyLineEdits('a\nb\n', [{ line: 9, text: 'x' }]), RangeError)
})

test('applyLineEdits with no edits is the identity', () => {
  const src = 'a\nb\n'
  assert.equal(applyLineEdits(src, []), src)
})

test('insertLines adds lines with the requested indent', () => {
  const src = '@col\n  @text 一\n'
  const out = insertLines(src, 1, ['@text 二', '@text 三'], 2)
  assert.equal(out, '@col\n  @text 二\n  @text 三\n  @text 一\n')
})

test('insertLines at 0 puts lines at the top', () => {
  assert.equal(insertLines('a\nb\n', 0, ['x'], 0), 'x\na\nb\n')
})

test('deleteLines removes an inclusive range', () => {
  assert.equal(deleteLines('a\nb\nc\nd\n', 2, 3), 'a\nd\n')
})

test('deleteLines rejects an inverted range', () => {
  assert.throws(() => deleteLines('a\nb\n', 2, 1), RangeError)
})

test('moveLine moves a line down', () => {
  assert.equal(moveLine('a\nb\nc\n', 1, 3), 'b\nc\na\n')
})

test('moveLine moves a line up', () => {
  assert.equal(moveLine('a\nb\nc\n', 3, 1), 'c\na\nb\n')
})

test('moveLine to itself is the identity', () => {
  const src = 'a\nb\nc\n'
  assert.equal(moveLine(src, 2, 2), src)
})

test('moveLine carries a whole block, so a table keeps its rows', () => {
  const src = ['@table', '  | a |', '  | b |', '@text 后面'].join('\n') + '\n'
  // Moving the table (lines 1-3) after the text: its rows travel with it
  assert.equal(moveLine(src, 1, 4, 3), ['@text 后面', '@table', '  | a |', '  | b |'].join('\n') + '\n')
})

test('moveLine carries a block upward', () => {
  const src = ['@text 前', '@card', '  @text 子'].join('\n') + '\n'
  assert.equal(moveLine(src, 2, 1, 3), ['@card', '  @text 子', '@text 前'].join('\n') + '\n')
})

test('moveLine into its own block is the identity', () => {
  const src = ['@card', '  @text 子', '@text 后'].join('\n') + '\n'
  assert.equal(moveLine(src, 1, 2, 2), src)
})

// --- attribute block location ------------------------------------------------

test('findAttrBlock finds a block after the content', () => {
  const b = findAttrBlock('@button 提交 {primary, size=sm}')
  assert.ok(b)
  assert.equal(b.inner, 'primary, size=sm')
})

test('findAttrBlock finds a block before the content', () => {
  const b = findAttrBlock('@button {primary} 提交')
  assert.ok(b)
  assert.equal(b.inner, 'primary')
})

test('findAttrBlock returns null when there is no block', () => {
  assert.equal(findAttrBlock('@button 提交'), null)
})

test('findAttrBlock skips a data reference and finds the real block', () => {
  // `{user.name}` is interpolation, not attributes; the block after it is the real one
  const b = findAttrBlock('@text {user.name} {size=lg}')
  assert.ok(b)
  assert.equal(b.inner, 'size=lg')
})

test('findAttrBlock respects quotes when matching braces', () => {
  const b = findAttrBlock('@box {style="a{b}c"}')
  assert.ok(b)
  assert.equal(b.inner, 'style="a{b}c"')
})

// --- reading attributes ------------------------------------------------------

test('parseAttrSpans reports ranges that address the real line', () => {
  const line = '@button 提交 {primary, size=sm}'
  const spans = parseAttrSpans(line)
  assert.equal(spans.length, 2)
  assert.equal(line.slice(spans[0].start, spans[0].end), 'primary')
  assert.equal(line.slice(spans[1].start, spans[1].end), 'size=sm')
})

test('parseAttrSpans keeps a quoted value with commas in one piece', () => {
  // Pitfall #3: the comma rule must not split inside a quoted value
  const line = '@box {style="padding:16px;background:brand", gap=8}'
  const spans = parseAttrSpans(line)
  assert.equal(spans.length, 2)
  assert.equal(spans[0].value, 'padding:16px;background:brand')
  assert.equal(spans[1].value, 8)
})

test('parseAttrSpans keeps a list value in one piece', () => {
  const spans = parseAttrSpans('@chart {data=1,2,3}')
  assert.equal(spans.length, 1)
  assert.equal(spans[0].value, '1,2,3')
})

test('parseAttrSpans coerces numbers and booleans', () => {
  const spans = parseAttrSpans('@box {p=16, primary, op=0.5}')
  assert.deepEqual(
    spans.map((s) => [s.key, s.value]),
    [
      ['p', 16],
      ['primary', true],
      ['op', 0.5],
    ],
  )
})

test('getAttrOnLine reads a value and returns undefined when absent', () => {
  const line = '@box {p=16, gap=8}'
  assert.equal(getAttrOnLine(line, 'gap'), 8)
  assert.equal(getAttrOnLine(line, 'bg'), undefined)
})

// --- setting attributes ------------------------------------------------------

test('setAttrOnLine replaces an existing value', () => {
  assert.equal(setAttrOnLine('@box {p=16}', 'p', 24), '@box {p=24}')
})

test('setAttrOnLine appends to an existing block', () => {
  assert.equal(setAttrOnLine('@button 提交 {primary, size=sm}', 'bg', 'brand'), '@button 提交 {primary, size=sm, bg=brand}')
})

test('setAttrOnLine creates a block when there is none', () => {
  assert.equal(setAttrOnLine('@button 提交', 'bg', 'brand'), '@button 提交 {bg=brand}')
})

test('setAttrOnLine writes a bare flag for true', () => {
  assert.equal(setAttrOnLine('@button 提交', 'primary', true), '@button 提交 {primary}')
})

test('setAttrOnLine writes false explicitly', () => {
  assert.equal(setAttrOnLine('@button 提交 {primary}', 'primary', false), '@button 提交 {primary=false}')
})

test('setAttrOnLine quotes a value containing spaces', () => {
  assert.equal(setAttrOnLine('@input', 'ph', 'hello world'), '@input {ph="hello world"}')
})

test('setAttrOnLine leaves an unquoted Chinese value alone', () => {
  assert.equal(setAttrOnLine('@input', 'ph', '输入关键词'), '@input {ph=输入关键词}')
})

test('setAttrOnLine preserves a trailing comment', () => {
  assert.equal(setAttrOnLine('@box {p=16} // 说明', 'gap', 8), '@box {p=16, gap=8} // 说明')
})

test('setAttrOnLine adds a block before a trailing comment', () => {
  assert.equal(setAttrOnLine('@box // 说明', 'p', 16), '@box {p=16} // 说明')
})

test('setAttrOnLine collapses duplicate keys', () => {
  assert.equal(setAttrOnLine('@box {p=16, p=24}', 'p', 32), '@box {p=32}')
})

test('setAttrOnLine works when the block precedes the content', () => {
  assert.equal(setAttrOnLine('@button {primary} 提交', 'size', 'sm'), '@button {primary, size=sm} 提交')
})

test('setAttrOnLine round-trips through the parser', () => {
  // The strongest check: whatever we write must read back as the same value
  const line = setAttrOnLine('@box {p=16}', 'style', 'padding:8px;color:red')
  assert.equal(getAttrOnLine(line, 'style'), 'padding:8px;color:red')
  assert.equal(getAttrOnLine(line, 'p'), 16)
})

// --- removing attributes -----------------------------------------------------

test('removeAttrOnLine drops the attribute and its separator', () => {
  assert.equal(removeAttrOnLine('@box {p=16, gap=8}', 'gap'), '@box {p=16}')
})

test('removeAttrOnLine drops the first attribute cleanly', () => {
  assert.equal(removeAttrOnLine('@box {p=16, gap=8}', 'p'), '@box {gap=8}')
})

test('removeAttrOnLine drops the block when it becomes empty', () => {
  assert.equal(removeAttrOnLine('@box {p=16}', 'p'), '@box')
})

test('removeAttrOnLine leaves the line alone when the key is absent', () => {
  const line = '@box {p=16}'
  assert.equal(removeAttrOnLine(line, 'bg'), line)
})

test('removeAttrOnLine keeps a trailing comment', () => {
  assert.equal(removeAttrOnLine('@box {p=16, gap=8} // 说明', 'gap'), '@box {p=16} // 说明')
})

// --- content -----------------------------------------------------------------

test('setContentOnLine replaces the content and keeps the block', () => {
  assert.equal(setContentOnLine('@button 提交 {primary}', '立即购买'), '@button 立即购买 {primary}')
})

test('setContentOnLine keeps a trailing #id', () => {
  // Pitfall #29: the id belongs to the node, not the content
  assert.equal(setContentOnLine('@card #hero 标题', '新标题'), '@card #hero 新标题')
})

test('setContentOnLine adds content to a bare component', () => {
  assert.equal(setContentOnLine('@divider', '分隔'), '@divider 分隔')
})

test('setContentOnLine can clear the content', () => {
  assert.equal(setContentOnLine('@button 提交 {primary}', ''), '@button {primary}')
})

test('setContentOnLine preserves indentation', () => {
  assert.equal(setContentOnLine('  @text 旧', '新'), '  @text 新')
})

test('setContentOnLine leaves a non-component line alone', () => {
  assert.equal(setContentOnLine('普通文本', '新'), '普通文本')
})

test('contentOnLine reads the content back', () => {
  assert.equal(contentOnLine('@button 提交 {primary}'), '提交')
  assert.equal(contentOnLine('@card #hero 标题'), '标题')
  assert.equal(contentOnLine('@divider'), '')
})

test('componentNameOnLine reads the name', () => {
  assert.equal(componentNameOnLine('  @button 提交'), 'button')
  assert.equal(componentNameOnLine('普通文本'), null)
})

// --- round-trip against the real parser --------------------------------------

test('every edit produces source the real parser accepts', async () => {
  // The point of the whole module: edits must never produce source that fails to parse
  const { parse } = await import('../src/core/parser.ts')
  const cases = [
    setAttrOnLine('@button 提交', 'bg', 'brand'),
    setAttrOnLine('@button 提交 {primary}', 'size', 'sm'),
    setAttrOnLine('@box {p=16}', 'style', 'padding:8px;color:red'),
    setAttrOnLine('@input', 'ph', 'hello world'),
    removeAttrOnLine('@box {p=16, gap=8}', 'gap'),
    removeAttrOnLine('@box {p=16}', 'p'),
    setContentOnLine('@card #hero 标题', '新标题'),
    setContentOnLine('@button 提交 {primary}', '立即购买'),
  ]
  for (const line of cases) {
    const src = `---\ncanvas: phone\n---\n\n@page T\n${line}\n`
    assert.doesNotThrow(() => parse(src), `produced unparseable source: ${line}`)
  }
})
