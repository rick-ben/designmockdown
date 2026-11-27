import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { interactionAttrs, resolvePageTarget, runtimeScript } from '../src/runtime/proto.ts'

function svgOf(source: string, interactive: boolean): string {
  const page = parse(source, 'proto.test.dm')
  const { theme, canvas } = resolve(page)
  return renderSvg(page, theme, canvas, { interactive })
}

const HEAD = `---
width: 400
height: 1200
---
@page P
`

test('a static export carries no interaction hooks', () => {
  // A design draft delivered as SVG must not carry dead event handlers
  const svg = svgOf(`${HEAD}@button 登录 {onclick=goto:home}`, false)
  assert.ok(!svg.includes('data-mk-onclick'), 'static output must be clean')
  assert.ok(!svg.includes('role="button"'))
})

test('interactive mode tags clickable boxes', () => {
  const svg = svgOf(`${HEAD}@button 登录 {onclick=goto:home}`, true)
  assert.match(svg, /data-mk-onclick="goto:home"/)
  // role + tabindex make the box reachable by keyboard; without them Enter/Space never fire
  assert.match(svg, /role="button"/)
  assert.match(svg, /tabindex="0"/)
})

test('a box without onclick stays untagged even in interactive mode', () => {
  const svg = svgOf(`${HEAD}@button 登录`, true)
  assert.ok(!svg.includes('data-mk-onclick'))
})

test('the action value is escaped, so it cannot break out of the attribute', () => {
  const attrs = interactionAttrs('goto:x" onload="alert(1)')
  assert.ok(!/onload="alert/.test(attrs.replace(/&quot;/g, '')), 'the quote must be escaped')
})

test('an empty or missing action produces no attributes at all', () => {
  assert.equal(interactionAttrs(undefined), '')
  assert.equal(interactionAttrs(''), '')
  assert.equal(interactionAttrs(null), '')
})

test('the runtime script is self-contained and dependency-free', () => {
  const js = runtimeScript()
  assert.match(js, /^\(function \(\) \{/)
  assert.match(js, /\}\)\(\);$/)
  // No imports, no fetch of external assets: the preview must work offline
  assert.ok(!/\bimport\b|\brequire\b|https?:\/\//.test(js), 'the runtime must not reach the network')
  // Event delegation, so re-rendered boxes need no re-wiring
  assert.match(js, /document\.addEventListener\('click'/)
  assert.match(js, /closest\('\[data-mk-onclick\]'\)/)
})

test('the runtime handles every documented action', () => {
  const js = runtimeScript()
  assert.match(js, /goto:/)
  assert.match(js, /'back'/)
  assert.match(js, /toggle:/)
  assert.match(js, /link:/)
})

test('the runtime is keyboard reachable', () => {
  // A prototype is reviewed by people; a mouse-only runtime is not reviewable
  const js = runtimeScript()
  assert.match(js, /keydown/)
  assert.match(js, /e\.key !== 'Enter' && e\.key !== ' '/)
})

test('the runtime is deterministic', () => {
  assert.equal(runtimeScript(), runtimeScript())
})

test('a goto target resolves to a sibling .dm file', () => {
  assert.equal(resolvePageTarget('home', 'W:/AI/design-fast/examples'), 'W:/AI/design-fast/examples/home.dm')
  assert.equal(resolvePageTarget('sign-up', 'W:/AI/design-fast/examples'), 'W:/AI/design-fast/examples/sign-up.dm')
})

test('a goto target cannot escape its directory', () => {
  // Otherwise the preview server becomes an arbitrary file reader
  assert.equal(resolvePageTarget('../../etc/passwd', 'W:/AI/design-fast/examples'), null)
  assert.equal(resolvePageTarget('/etc/passwd', 'W:/AI/design-fast/examples'), null)
  assert.equal(resolvePageTarget('..', 'W:/AI/design-fast/examples'), null)
  assert.equal(resolvePageTarget('a/b', 'W:/AI/design-fast/examples'), null)
  assert.equal(resolvePageTarget('', 'W:/AI/design-fast/examples'), null)
  assert.equal(resolvePageTarget('home.dm', 'W:/AI/design-fast/examples'), null, 'the extension is added, not supplied')
})

test('the login example wires up its navigation', () => {
  // The example is the integration check: a real draft with real goto: targets
  const svg = svgOf(
    [
      '---',
      'canvas: phone',
      '---',

      '@page Login',
      '@button 登录 {primary, onclick=goto:home}',
      '@button 注册 {ghost, onclick=goto:signup}',
    ].join('\n'),
    true,
  )
  assert.match(svg, /data-mk-onclick="goto:home"/)
  assert.match(svg, /data-mk-onclick="goto:signup"/)
})
