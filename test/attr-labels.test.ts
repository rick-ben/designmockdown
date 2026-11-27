import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STYLE_KEYS } from '../src/layout/engine.ts'
import { ATTRIBUTE_LABELS, attrGroup, attrLabel, groupedKeys } from '../app/src/attr-labels.ts'

test('every global style key has a readable name', () => {
  // A key without a label means the panel silently falls back to `bg`, which is the bug this guards
  const missing = [...STYLE_KEYS].filter((key) => !ATTRIBUTE_LABELS[key])
  assert.deepEqual(missing, [])
})

test('the mapping is presentation only: it never renames the key', () => {
  assert.equal(attrLabel('bg'), 'background')
  assert.equal(attrLabel('w'), 'width')
  assert.equal(attrLabel('ph'), 'placeholder')
  // Unknown keys stay as they are: guessing would invent attributes that do not exist
  assert.equal(attrLabel('variant'), 'variant')
  assert.equal(attrLabel('not-a-key'), 'not-a-key')
})

test('readable names never collide, so two rows cannot look identical', () => {
  const seen = new Map<string, string>()
  for (const [key, label] of Object.entries(ATTRIBUTE_LABELS)) {
    const other = seen.get(label)
    assert.equal(other, undefined, `"${key}" and "${other}" both display as "${label}"`)
    seen.set(label, key)
  }
})

test('grouping keeps every key and a stable order', () => {
  const keys = ['bg', 'w', 'p', 'size', 'onclick', 'mystery']
  const groups = groupedKeys(keys)

  assert.deepEqual(
    groups.map((g) => g.group),
    ['布局', '间距', '外观', '文字', '交互 / 数据', '其他'],
  )
  assert.deepEqual(groups.flatMap((g) => g.keys).sort(), [...keys].sort())
  assert.equal(attrGroup('mystery'), '其他')
})