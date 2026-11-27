import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { CODES, formatDiagnostic, fromLegacyWarning } from '../src/core/diagnostics.ts'
import { DesignMockdownError } from '../src/core/errors.ts'

test('an enum warning carries a code, a position and its page', () => {
  const page = parse('@page 首页\n@text 你好 {size=huge}')
  const result = resolve(page)
  assert.equal(result.diagnostics.length, 1)
  const d = result.diagnostics[0]
  assert.equal(d.severity, 'warning')
  assert.equal(d.code, CODES.enumValue)
  assert.equal(d.pos?.line, 2)
  assert.equal(d.page, '首页')
})

test('the text form of a warning is unchanged from the string era', () => {
  // The workbench and the CLI print `warnings`; changing their text is a user-visible regression
  const page = parse('@page p\n@text hi {size=huge}')
  const { warnings } = resolve(page)
  assert.deepEqual(warnings, [
    'line 2: @text size="huge" is not one of (xs / sm / md / base / lg / xl / xxl / xxxl); using the default',
  ])
})

test('a bad span gets the cell-span code', () => {
  const page = parse('@page p\n@grid {cols=2}\n  @card 甲 {span=0}')
  const result = resolve(page)
  const d = result.diagnostics.find((x) => x.code === CODES.cellSpan)
  assert.ok(d, 'expected a span diagnostic')
  assert.equal(d.pos?.line, 3)
})

test('an unknown component is an error with its own code', () => {
  const page = parse('@page p\n@nope x')
  assert.throws(
    () => resolve(page),
    (e: unknown) => e instanceof DesignMockdownError && e.code === CODES.unknownComponent && e.pos?.line === 2,
  )
})

test('a duplicate id is an error with its own code', () => {
  // The parser owns id uniqueness (it sees the whole page before the resolver does), so the
  // error must carry its code from there
  assert.throws(
    () => parse('@page p\n@card #hero 一\n@card #hero 二'),
    (e: unknown) => e instanceof DesignMockdownError && e.code === CODES.duplicateId && e.pos?.line === 3,
  )
})

test('a missing @state is a warning diagnostic, not a string-only leftover', () => {
  const page = parse('@page p\n@button 提交 {primary}')
  const result = resolve(page, { state: 'nope' })
  const d = result.diagnostics.find((x) => x.code === CODES.state)
  assert.ok(d, 'expected a state diagnostic')
  assert.match(d.message, /no component declares state "nope"/)
  assert.equal(d.pos, undefined, 'a page-level warning has no line to point at')
})

test('a failed @if keeps the branch and reports the expansion code', () => {
  const page = parse('@page p\n@if {missing.flag}\n  @text 有')
  const result = resolve(page)
  const d = result.diagnostics.find((x) => x.code === CODES.expansion)
  assert.ok(d, 'expected an expansion diagnostic')
  assert.equal(d.pos?.line, 2)
  assert.equal(d.message.startsWith('line '), false, 'the prefix lives in the position, not the message')
})

test('fromLegacyWarning upgrades the old text form', () => {
  const d = fromLegacyWarning('line 12: @for collection "x" is not a list; rendering nothing', CODES.expansion)
  assert.deepEqual(d.pos, { line: 12, col: 1 })
  assert.equal(d.message.startsWith('@for'), true)
  assert.equal(formatDiagnostic(d), 'line 12: @for collection "x" is not a list; rendering nothing')
})

test('a warning without a line keeps its full text', () => {
  const d = fromLegacyWarning('no component declares state "x"; exported the base design', CODES.state)
  assert.equal(d.pos, undefined)
  assert.equal(formatDiagnostic(d), 'no component declares state "x"; exported the base design')
})
