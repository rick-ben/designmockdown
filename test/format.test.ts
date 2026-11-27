import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { formatAttrInner, formatLine, formatSource, isFormatted } from '../src/core/format.ts'
import { parseDocument } from '../src/core/parser.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

test('attribute blocks get one canonical spelling', () => {
  assert.equal(formatAttrInner('p=16,bg=brand'), 'p=16, bg=brand')
  assert.equal(formatAttrInner(' p = 16 ,  bg = brand '), 'p=16, bg=brand')
  assert.equal(formatAttrInner('primary'), 'primary')
  assert.equal(formatAttrInner('data=1,2'), 'data=1,2', 'a comma inside a value must survive')
  assert.equal(formatAttrInner('label="a, b"'), 'label="a, b"', 'quotes protect their contents')
})

test('the separator before an attribute block is normalised', () => {
  assert.equal(formatLine('@button 提交{primary}'), '@button 提交 {primary}')
  assert.equal(formatLine('@box{p=10}'), '@box {p=10}')
  assert.equal(formatLine('@button 提交 {primary}    // 主按钮'), '@button 提交 {primary} // 主按钮')
})

test('a glued attribute block gets its separator', () => {
  // `{b}` parses as a flag attribute either way (verified against the parser), so moving it off
  // the text changes nothing the renderer sees - only the spelling
  assert.equal(formatLine('@text 你好{b}'), '@text 你好 {b}')
})

test('text lines keep their content and their indentation', () => {
  const source = '@page p\n    @text    你好  \n'
  const out = formatSource(source)
  assert.equal(out, '@page p\n    @text    你好\n', 'inner spacing of content is untouched; indentation stays as written')
})

test('non-component lines are only trimmed', () => {
  assert.equal(formatLine('  @theme'), '  @theme')
  assert.equal(formatLine('    brand: #4F6EF7   '), '    brand: #4F6EF7')
  assert.equal(formatLine('| 月份 | 销量 |  '), '| 月份 | 销量 |')
  assert.equal(formatLine('> 批注  '), '> 批注')
})

test('blank-line runs collapse and the file ends with exactly one newline', () => {
  assert.equal(formatSource('@page p\n\n\n\n@text a\n\n\n'), '@page p\n\n@text a\n')
  assert.equal(formatSource('@page p'), '@page p\n')
})

test('CRLF files keep CRLF', () => {
  const out = formatSource('@page p\r\n@text a\r\n')
  assert.equal(out, '@page p\r\n@text a\r\n')
  assert.equal(out.includes('\n\n'), false)
})

test('formatting is idempotent', () => {
  const source = '@page p\n@box{p=10 ,bg=brand}\n  @text 你好  \n\n\n'
  const once = formatSource(source)
  assert.equal(formatSource(once), once)
  assert.equal(isFormatted(once), true)
  assert.equal(isFormatted(source), false)
})

test('every example file is canonical', () => {
  for (const file of ['login.dm', 'app.dm', 'dashboard.dm', 'settings.dm']) {
    const source = readFileSync(`${root}examples/${file}`, 'utf8')
    const once = formatSource(source)
    assert.equal(formatSource(once), once, `${file}: not idempotent`)
    // Only difference allowed on an already hand-formatted file: a missing final newline
    assert.equal(once, source.endsWith('\n') ? source : `${source}\n`, `${file}: unexpected reformat`)
  }
})

test('formatting does not change the parsed structure', () => {
  // Positions and ids are excluded: ids are generated per parse and must not mask a real change
  const shape = (source: string): string =>
    JSON.stringify(parseDocument(source, 'x.dm'), (key, value) =>
      ['pos', 'startLine', 'endLine', 'id', 'rawTail'].includes(key) ? undefined : value,
    )
  for (const file of ['login.dm', 'app.dm', 'dashboard.dm', 'settings.dm']) {
    const source = readFileSync(`${root}examples/${file}`, 'utf8')
    assert.equal(shape(formatSource(source)), shape(source), `${file}: formatting changed the tree`)
  }
  assert.equal(shape(formatSource('@page p\n@box{p=10,bg=brand}')), shape('@page p\n@box {p=10, bg=brand}'))
})
