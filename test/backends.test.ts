import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BACKENDS, BACKEND_NAMES, isRasterFlag, pickBackend } from '../src/render/backends.ts'

test('every backend has a unique extension and a consistent multi-page style', () => {
  assert.deepEqual(BACKEND_NAMES.sort(), ['dom', 'html', 'react', 'svg'])
  assert.equal(BACKENDS.svg.ext, 'svg')
  assert.equal(BACKENDS.html.ext, 'html')
  assert.equal(BACKENDS.dom.ext, 'html')
  assert.equal(BACKENDS.react.ext, 'tsx')
  // svg is the default and therefore has no flag of its own
  assert.equal(BACKENDS.svg.flag, '')
  assert.equal(BACKENDS.svg.multiPage, 'files')
  assert.equal(BACKENDS.html.multiPage, 'document')
  assert.equal(BACKENDS.dom.multiPage, 'pages-dir')
  assert.equal(BACKENDS.react.multiPage, 'pages-dir')
})

test('the most specific flag wins', () => {
  assert.equal(pickBackend({}).name, 'svg')
  assert.equal(pickBackend({ html: true }).name, 'html')
  assert.equal(pickBackend({ dom: true }).name, 'dom')
  assert.equal(pickBackend({ react: true }).name, 'react')
  // React wins over DOM: emitting a component is never what --dom asked for
  assert.equal(pickBackend({ html: true, dom: true, react: true }).name, 'react')
})

test('raster formats are post-steps, not backends', () => {
  assert.equal(isRasterFlag({}), undefined)
  assert.equal(isRasterFlag({ png: true }), 'png')
  assert.equal(isRasterFlag({ pdf: true }), 'pdf')
  assert.equal(BACKEND_NAMES.includes('png' as never), false)
})

test('labels state the trade-off instead of repeating the flag', () => {
  for (const name of BACKEND_NAMES) {
    const label = BACKENDS[name].label
    assert.ok(label.length > 10, `${name}: label too terse`)
    assert.equal(label.startsWith(`${name} `), true, `${name}: label should lead with the backend name`)
  }
})
