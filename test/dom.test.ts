import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderDomPage } from '../src/render/dom.ts'
import { buildTheme } from '../src/core/tokens.ts'

function dom(source: string, baseDir?: string): string {
  const page = parse(source, 'dom.test.dm')
  const { theme, canvas } = resolve(page)
  return renderDomPage(page, theme, canvas, baseDir ? { baseDir } : {})
}

const HEAD = `---
width: 400
height: 1200
---
@page P
`

test('the output is a well-formed HTML document', () => {
  const html = dom(`${HEAD}@text hello`)
  assert.match(html, /^<!doctype html>/)
  assert.match(html, /<html lang="zh-CN">/)
  assert.match(html, /<meta charset="utf-8">/)
  assert.match(html, /<title>P<\/title>/)
  assert.match(html, /<\/html>$/)
  // Tags must balance - a broken document is useless in a browser
  for (const tag of ['html', 'head', 'body', 'style', 'div']) {
    const open = (html.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length
    const close = (html.match(new RegExp(`</${tag}>`, 'g')) ?? []).length
    assert.equal(open, close, `<${tag}> opened ${open} times but closed ${close}`)
  }
})

test('the root carries the canvas size and the theme background', () => {
  const html = dom(`${HEAD}@text x`)
  assert.match(html, /class="mk-page"/)
  assert.match(html, /width:400px/)
  assert.match(html, /min-height:1200px/)
  assert.match(html, /background:#FFFFFF/)
})

test('layout uses flexbox, never absolute coordinates', () => {
  // The DOM backend is semantic on purpose: pixel reproduction is the SVG backend's job
  const html = dom(`${HEAD}@row {gap=12, justify=between}\n  @text a\n  @text b`)
  assert.match(html, /display:flex/)
  assert.match(html, /flex-direction:row/)
  assert.match(html, /gap:12px/)
  assert.match(html, /justify-content:space-between/)
  assert.ok(!/position:absolute/.test(html), 'no box may be absolutely positioned')
})

test('text renders as a span with its typography', () => {
  const html = dom(`${HEAD}@text 你好 {size=lg, weight=600, color=text2}`)
  assert.match(html, /class="mk-text"/)
  assert.match(html, /white-space:pre-wrap/)
  assert.match(html, /font-size:16px/)
  assert.match(html, /font-weight:600/)
  assert.ok(html.includes('你好'))
})

test('every box carries a stable id for test selectors', () => {
  // Ids are the anchor for test selectors and (later) event binding.
  // Note: `#id` needs other content on the line - a lone `#xxx` is the content itself (M1 rule).
  const html = dom(`${HEAD}@box #hero 标题 {p=16}\n  @text inside`)
  assert.match(html, /data-mk-id="hero"/)
  assert.match(html, /data-mk-kind="box"/)
})

test('a button becomes a real button element', () => {
  const html = dom(`${HEAD}@button 提交 {primary}`)
  assert.match(html, /<button class="mk-button" type="button"/)
  assert.ok(html.includes('提交'))
  assert.match(html, /cursor:pointer/)
})

test('an input becomes a real input with its placeholder', () => {
  const html = dom(`${HEAD}@input {ph=请输入手机号}`)
  assert.match(html, /<input class="mk-input" type="text" placeholder="请输入手机号"/)
})

test('a checkbox reflects its checked state', () => {
  assert.match(dom(`${HEAD}@checkbox 记住我 {checked}`), /<input class="mk-checkbox" type="checkbox" checked>/)
  assert.ok(!/checked/.test(dom(`${HEAD}@checkbox 记住我`)), 'an unchecked box must not carry the attribute')
})

test('a switch reflects its on state', () => {
  assert.match(dom(`${HEAD}@switch {on}`), /<input class="mk-switch" type="checkbox" checked>/)
})

test('a progress bar renders a filled track', () => {
  const html = dom(`${HEAD}@progress {value=72}`)
  assert.match(html, /class="mk-progress"/)
  assert.match(html, /width:72%/)
})

test('a table becomes a real table with a header row', () => {
  const html = dom(`${HEAD}@table\n  | 姓名 | 分数 |\n  | 甲 | 92 |\n  | 乙 | 85 |`)
  assert.match(html, /<table class="mk-table"/)
  assert.match(html, /<thead><tr><th[^>]*>姓名<\/th>/)
  assert.match(html, /<td[^>]*>92<\/td>/)
})

test('a divider keeps its label', () => {
  // The SVG backend paints the label between two rules; dropping it would lose the only text
  const html = dom(`${HEAD}@divider 其他登录方式`)
  assert.match(html, /class="mk-divider"/)
  assert.ok(html.includes('其他登录方式'))
  assert.match(html, /height:1px/, 'the rules must still be drawn')
})

test('an image becomes an img with the resolved asset', () => {
  // Local files are inlined as base64 so the export is self-contained
  const html = dom(`${HEAD}@image {src=./logo.png, w=120, h=80}`, process.cwd())
  assert.match(html, /<img class="mk-img"/)
  assert.match(html, /object-fit:cover/)
})

test('an http image url passes through untouched', () => {
  const html = dom(`${HEAD}@image {src=https://example.com/a.png, w=10, h=10}`)
  assert.match(html, /src="https:\/\/example\.com\/a\.png"/)
})

test('control flow is expanded before the DOM is built', () => {
  const src = `---
width: 400
height: 1200
data:
  tags:
    - 设计
    - 前端
---
@page P
@for t in tags
  @text {t}`
  const html = dom(src)
  assert.ok(html.includes('设计'))
  assert.ok(html.includes('前端'))
})

test('a false @if leaves nothing in the DOM', () => {
  const src = `---
width: 400
height: 1200
data:
  on: false
---
@page P
@if {on}
  @text 不该出现`
  assert.ok(!dom(src).includes('不该出现'))
})

test('a stat renders its label, value and delta', () => {
  // Regression: @stat draws its own text, so the generic box path left it completely empty
  const html = dom(`${HEAD}@stat {label=日活, value=12847, delta=+12.4}`)
  assert.match(html, /class="mk-stat"/)
  assert.ok(html.includes('日活'), 'the label must be rendered')
  assert.ok(html.includes('12847'), 'the value must be rendered')
  assert.ok(html.includes('+12.4'), 'the delta must be rendered')
  assert.match(html, /font-weight:700/, 'the value is the visual focus')
})

test('a negative stat delta uses the danger color', () => {
  const html = dom(`${HEAD}@stat {label=新增, value=342, delta=-3.1}`)
  assert.ok(html.includes('-3.1'))
  const t = buildTheme('light', {}).tokens
  assert.ok(html.includes(t.danger), `a falling metric must read as danger (${t.danger})`)
})

test('a tag renders as a pill with its tone', () => {
  const html = dom(`${HEAD}@tag 已完成 {tone=success}`)
  assert.match(html, /border-radius:999px/)
  assert.ok(html.includes('已完成'))
  // The tone colors must come from the theme, not from hardcoded values
  const t = buildTheme('light', {}).tokens
  assert.ok(html.includes(t['success-soft']), `expected the theme's success-soft (${t['success-soft']})`)
  assert.ok(html.includes(t.success), `expected the theme's success (${t.success})`)
})

test('an alert renders its message with its tone', () => {
  const html = dom(`${HEAD}@alert 保存成功 {tone=success}`)
  assert.ok(html.includes('保存成功'))
  assert.match(html, /class="mk-alert"/)
})

test('a badge renders its count', () => {
  const html = dom(`${HEAD}@badge 9`)
  assert.ok(html.includes('>9<'))
})

test('a navbar renders its title', () => {
  const html = dom(`${HEAD}@navbar 消息中心`)
  assert.ok(html.includes('消息中心'))
})

test('the DOM output carries every text the SVG output carries', async () => {
  // The two backends are not pixel-identical, but no content may silently disappear
  const { readFile } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  const { renderSvg } = await import('../src/render/svg.ts')
  for (const name of ['login', 'dashboard', 'settings', 'layout', 'data']) {
    const source = await readFile(fileURLToPath(new URL(`../examples/${name}.dm`, import.meta.url)), 'utf8')
    const page = parse(source, `${name}.dm`)
    const { theme, canvas } = resolve(page)
    const svg = renderSvg(page, theme, canvas)
    const html = renderDomPage(page, theme, canvas, { baseDir: fileURLToPath(new URL('../examples/', import.meta.url)) })

    // Text nodes in the SVG are <text> elements; compare their content against the DOM body.
    // Attribute values count too: an input's placeholder lives in an attribute, not in text.
    // Backticks are normalized away: the SVG backend strips them as inline-code markers while the
    // DOM keeps them, which is a formatting difference, not missing content.
    const norm = (s: string): string => s.replace(/`/g, '')
    const svgTexts = [...svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map((m) => norm(m[1].trim())).filter(Boolean)
    const body = html.slice(html.indexOf('<body')).replace(/<style[\s\S]*?<\/style>/g, '')
    const domTexts = [
      ...body.split(/<[^>]+>/).map((s) => norm(s.trim())),
      ...[...body.matchAll(/="([^"]*)"/g)].map((m) => norm(m[1].trim())),
    ].filter(Boolean)
    const missing = svgTexts.filter((s) => !domTexts.some((d) => d.includes(s)))
    assert.deepEqual(missing, [], `${name}: text present in SVG but missing from the DOM output`)
  }
})

test('html in content is escaped, not injected', () => {
  // A design draft is user input; emitting it raw would be an XSS hole in the preview server
  const html = dom(`${HEAD}@text <script>alert(1)</script>`)
  assert.ok(!html.includes('<script>alert(1)</script>'))
  assert.ok(html.includes('&lt;script&gt;'))
})

test('quotes in content cannot break out of an attribute', () => {
  const html = dom(`${HEAD}@text a" onload="alert(1)`)
  assert.ok(!/onload="alert/.test(html.replace(/&quot;/g, '')), 'the quote must be escaped')
})

test('the output is deterministic', () => {
  const src = `${HEAD}@box {p=16}\n  @text a\n  @text b`
  assert.equal(dom(src), dom(src))
})

test('the dark theme changes the page background', () => {
  const html = dom(`---\nwidth: 400\nheight: 800\ntheme: dark\n---\n\n@page P\n@text x`)
  assert.ok(!/background:#FFFFFF/.test(html), 'a dark page must not keep the light background')
})

test('every example renders without throwing', async () => {
  const { readFile } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  for (const name of ['login', 'dashboard', 'settings', 'assets', 'layout', 'data']) {
    const source = await readFile(fileURLToPath(new URL(`../examples/${name}.dm`, import.meta.url)), 'utf8')
    const page = parse(source, `${name}.dm`)
    const { theme, canvas } = resolve(page)
    const html = renderDomPage(page, theme, canvas, { baseDir: fileURLToPath(new URL('../examples/', import.meta.url)) })
    assert.match(html, /^<!doctype html>/, `${name} must produce a document`)
    assert.match(html, /<\/html>$/, `${name} must be closed`)
    // No unescaped user text may survive into the markup
    assert.ok(!/<script>alert/.test(html), `${name} must not inject raw script tags`)
  }
})

test('the theme font stack is shared with the SVG backend', () => {
  const html = dom(`${HEAD}@text x`)
  assert.match(html, /PingFang SC/)
  assert.match(html, /Microsoft YaHei/)
  // No double quotes inside the value: it is emitted inside a double-quoted style attribute
  assert.ok(!/font-family:[^;"]*"[^;]*"/.test(html), 'the font stack must not contain double quotes')
})

test('buildTheme is re-exported for callers that only need tokens', () => {
  // Sanity: the module surface used by the CLI stays importable
  assert.equal(typeof buildTheme, 'function')
})
