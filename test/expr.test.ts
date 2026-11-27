import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluate, display } from '../src/core/expr.ts'

const S = {
  user: { name: '林韵', age: 28, address: { city: '杭州' }, tags: ['设计', '前端'] },
  count: 3,
  zero: 0,
  empty: '',
  flag: true,
  off: false,
  nothing: null,
  list: [10, 20, 30],
  nested: [{ id: 1 }, { id: 2 }],
}

const ev = (e: string) => evaluate(e, S)

test('paths resolve through objects, arrays and indexes', () => {
  assert.equal(ev('user.name'), '林韵')
  assert.equal(ev('user.address.city'), '杭州')
  assert.equal(ev('user.tags[0]'), '设计')
  assert.equal(ev('list[2]'), 30)
  assert.equal(ev('nested[1].id'), 2)
  assert.equal(ev('count'), 3)
})

test('literals and operators', () => {
  assert.equal(ev('1 + 2 * 3'), 7)
  assert.equal(ev('(1 + 2) * 3'), 9)
  assert.equal(ev('10 - 4 - 3'), 3)
  assert.equal(ev('"a" + "b"'), 'ab')
  assert.equal(ev('count * 2'), 6)
  assert.equal(ev('-count'), -3)
  assert.equal(ev('!off'), true)
  assert.equal(ev('!flag'), false)
})

test('comparison and logic', () => {
  assert.equal(ev('count == 3'), true)
  assert.equal(ev('count != 3'), false)
  assert.equal(ev('count > 2'), true)
  assert.equal(ev('count >= 3'), true)
  assert.equal(ev('count < 2'), false)
  assert.equal(ev('count <= 3'), true)
  assert.equal(ev('flag && count > 0'), true)
  assert.equal(ev('off || count > 0'), true)
  assert.equal(ev('user.name == "林韵"'), true)
})

test('operator precedence: or < and < cmp < add < mul < unary', () => {
  assert.equal(ev('1 + 2 == 3'), true)
  assert.equal(ev('2 > 1 && 3 > 2'), true)
  assert.equal(ev('off || off && flag'), false, '&& binds tighter than ||')
  assert.equal(ev('!off && flag'), true, '! binds tighter than &&')
})

test('truthiness follows the design-draft rules', () => {
  assert.equal(ev('zero'), 0)
  assert.equal(ev('empty'), '')
  assert.equal(ev('nothing'), null)
  assert.equal(ev('zero || "fallback"'), 'fallback')
  assert.equal(ev('empty || "fallback"'), 'fallback')
  assert.equal(ev('nothing || "fallback"'), 'fallback')
  assert.equal(ev('count || "fallback"'), 3)
})

test('missing variables and bad expressions return undefined, never throw', () => {
  // A half-finished design draft must still render; the caller keeps the original text
  assert.equal(ev('nope'), undefined)
  assert.equal(ev('user.nope'), undefined)
  assert.equal(ev('user.nope.deep'), undefined)
  assert.equal(ev('list[99]'), undefined)
  assert.equal(ev('1 +'), undefined)
  assert.equal(ev('(1 + 2'), undefined)
  assert.equal(ev('@#$'), undefined)
  assert.equal(ev(''), undefined)
})

test('division by zero yields null rather than Infinity', () => {
  assert.equal(ev('1 / 0'), null)
  assert.equal(ev('count / 0'), null)
  assert.equal(display(ev('1 / 0')), '')
})

test('arithmetic on non-numbers degrades instead of producing NaN', () => {
  assert.equal(ev('user.name * 2'), null)
  assert.equal(ev('user.name + 1'), '林韵1', 'string concatenation is supported')
  assert.equal(ev('nothing + 1'), null)
})

test('display renders values for text and attributes', () => {
  assert.equal(display('林韵'), '林韵')
  assert.equal(display(28), '28')
  assert.equal(display(true), 'true')
  assert.equal(display(false), 'false')
  assert.equal(display(null), '')
  assert.equal(display(undefined), '')
  assert.equal(display([1, 2]), '[1,2]')
})

test('evaluation is deterministic and side-effect free', () => {
  const before = JSON.stringify(S)
  for (let i = 0; i < 3; i++) {
    assert.equal(ev('user.tags[1]'), '前端')
    assert.equal(ev('count * 3'), 9)
  }
  assert.equal(JSON.stringify(S), before, 'the scope must not be mutated')
})
