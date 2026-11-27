import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { allTargets, editableKeysFor, findTarget } from '../src/workbench/select.ts'

function page(src: string) {
  return resolve(parse(src)).page
}

const SRC = `---
canvas: phone
---
@page T
@col {gap=12, p=16}
  @text 标题
  @button 提交 {primary, size=sm}
  @input {ph=搜索}
    @icon 搜索 {slot=append}
`

test('findTarget resolves a node id to its source line', () => {
  const p = page(SRC)
  const targets = allTargets(p)
  const button = targets.find((t) => t.name === 'button')
  assert.ok(button, 'the button must be reachable')
  assert.equal(button.line, 7)
  assert.equal(button.content, '提交')
  assert.deepEqual(button.attrs, { primary: true, size: 'sm' })
})

test('findTarget returns null for an unknown id', () => {
  assert.equal(findTarget(page(SRC), 'nope'), null)
})

test('the target line points at the component in the real source', () => {
  // The whole module exists to answer "which line do I rewrite"; check it against the text
  const p = page(SRC)
  const lines = SRC.split('\n')
  for (const t of allTargets(p)) {
    if (!t.name) continue
    assert.match(lines[t.line - 1], new RegExp(`^\\s*@${t.name}\\b`), `line ${t.line} is not the ${t.name} line`)
  }
})

test('editableKeys includes the component defaults and the global style keys', () => {
  const keys = editableKeysFor('button')
  assert.ok(keys.includes('bg'), 'a global style key must be offered')
  assert.ok(keys.includes('variant'), 'the component default must be offered')
})

test('editableKeys puts the common keys first', () => {
  const keys = editableKeysFor('box')
  assert.equal(keys[0], 'bg')
  assert.ok(keys.indexOf('p') < keys.indexOf('line'), 'layout keys come before typography keys')
})

test('editableKeys has no duplicates', () => {
  const keys = editableKeysFor('button')
  assert.equal(new Set(keys).size, keys.length)
})

test('sibling lines cover the whole flow, ascending', () => {
  const p = page(SRC)
  const targets = allTargets(p)
  const text = targets.find((t) => t.content === '标题')
  assert.ok(text)
  assert.deepEqual(text.siblingLines, [6, 7, 8])
  assert.equal(text.reorderable, true)
})

test('a slot child reorders against its slot siblings', () => {
  const p = page(SRC)
  const icon = allTargets(p).find((t) => t.name === 'icon')
  assert.ok(icon)
  assert.equal(icon.line, 9)
  // It is the only child of its slot, so there is nothing to reorder against
  assert.equal(icon.reorderable, false)
})

test('allTargets is sorted by source line', () => {
  const lines = allTargets(page(SRC)).map((t) => t.line)
  assert.deepEqual([...lines].sort((a, b) => a - b), lines)
})

test('every target line is inside the source', () => {
  const src = SRC
  const total = src.split('\n').length
  for (const t of allTargets(page(src))) {
    assert.ok(t.line >= 1 && t.line <= total, `line ${t.line} out of range`)
  }
})

test('a page-level target has no component name', () => {
  const p = page(SRC)
  const root = allTargets(p)[0]
  assert.equal(root.name, undefined)
  assert.equal(root.line, p.pos.line)
})
