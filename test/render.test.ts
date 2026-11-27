import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { layoutPage } from '../src/layout/engine.ts'
import type { LayoutBox } from '../src/layout/types.ts'

function render(source: string): string {
  const page = parse(source, 'test.dm')
  const { theme, canvas } = resolve(page)
  return renderSvg(page, theme, canvas)
}

function boxes(source: string): LayoutBox {
  const page = parse(source, 'test.dm')
  const { theme, canvas } = resolve(page)
  return layoutPage(page, theme, canvas)
}

/** Collect every box with its absolute coordinates */
function flatten(root: LayoutBox): Array<{ box: LayoutBox; ax: number; ay: number }> {
  const out: Array<{ box: LayoutBox; ax: number; ay: number }> = []
  const walk = (b: LayoutBox, ax: number, ay: number): void => {
    out.push({ box: b, ax, ay })
    for (const c of b.children) walk(c, ax + c.x, ay + c.y)
    for (const list of Object.values(b.slots)) for (const c of list) walk(c, ax + c.x, ay + c.y)
  }
  walk(root, 0, 0)
  return out
}

test('renders a minimal page to valid SVG', () => {
  const svg = render('@page Test\n\n@button Submit')
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.match(svg, /<\/svg>$/)
  assert.match(svg, /<title>Test<\/title>/)
  assert.ok(svg.includes('Submit'), 'the button label must appear in the output')
})

test('every box is wrapped in its own translate group', () => {
  // Regression: the renderer once forgot to accumulate translations, stacking every child at (0,0)
  const svg = render('@page Page\n\n@box {gap=10}\n  @text First line\n  @text Second line')
  const translates = [...svg.matchAll(/translate\(([-\d.]+),([-\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])])
  assert.ok(translates.length >= 3, `expected at least the page plus two text translates, got ${translates.length}`)
  const ys = translates.map(([, y]) => y)
  assert.ok(new Set(ys).size > 1, 'boxes at different depths must have different y translates')
})

test('column layout stacks children without overlap', () => {
  const root = boxes('@page Page\n\n@box {gap=12}\n  @text First line\n  @text Second line\n  @text Third line')
  const texts = flatten(root).filter((n) => n.box.kind === 'text' && n.box.text)
  assert.equal(texts.length, 3)
  const sorted = [...texts].sort((a, b) => a.ay - b.ay)
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]
    const cur = sorted[i]
    assert.ok(
      cur.ay >= prev.ay + prev.box.height,
      `line ${i} overlaps the previous one: ${prev.ay}+${prev.box.height} > ${cur.ay}`,
    )
  }
})

test('row layout gives flex children the remaining width', () => {
  const root = boxes('@page Page\n\n@row {gap=0}\n  @box {w=100, h=20}\n  @box {flex=1, h=20}')
  const row = flatten(root).find((n) => n.box.kind === 'row')
  assert.ok(row, 'the row container must exist')
  const [fixed, grown] = row.box.children
  assert.equal(fixed.width, 100)
  assert.ok(grown.width > 0, 'a flex=1 child must receive the leftover width')
  assert.ok(Math.abs(fixed.width + grown.width - row.box.width) < 0.01, 'the two children should fill the row')
})

test('grid lays out equal cells row-major', () => {
  const root = boxes('@page Page\n\n@grid {cols=2, gap=0}\n  @box {h=20}\n  @box {h=20}\n  @box {h=20}')
  const grid = flatten(root).find((n) => n.box.kind === 'grid')
  assert.ok(grid)
  const [a, b, c] = grid.box.children
  assert.equal(a.x, 0)
  assert.ok(b.x > a.x, 'the second cell should sit to the right')
  assert.equal(c.x, 0, 'the third cell should wrap')
  assert.ok(c.y > a.y, 'the third cell should be on the next row')
  assert.ok(Math.abs(a.width - b.width) < 0.01, 'cells should be equal width')
})

test('table rows get real height, not collapsed', () => {
  // Regression: intrinsic once could not read the row data, so row height collapsed to 7px
  const root = boxes('@page Page\n\n@table\n  | A | B |\n  | 1 | 2 |\n  | 3 | 4 |')
  const table = flatten(root).find((n) => n.box.kind === 'table')
  assert.ok(table)
  assert.ok(table.box.height > 60, `the table height should fit 3 rows, got ${table.box.height}`)
})

test('chart labels stay inside the chart box', () => {
  // Regression: X axis labels were once drawn outside the box and overlapped the content below
  const root = boxes('@page Page\n\n@chart-line {w=300, h=150, data=1,2,3,4, labels=Q1|Q2|Q3|Q4}')
  const chart = flatten(root).find((n) => n.box.kind === 'chart-line')
  assert.ok(chart)
  const svg = render('@page Page\n\n@chart-line {w=300, h=150, data=1,2,3,4, labels=Q1|Q2|Q3|Q4}')
  const labelY = [...svg.matchAll(/<text[^>]*y="([\d.]+)"[^>]*>Q1<\/text>/g)].map((m) => Number(m[1]))
  assert.ok(labelY.length === 1, 'exactly one X axis label should render')
  assert.ok(labelY[0] < chart.box.height, `label y=${labelY[0]} must be below the chart height ${chart.box.height}`)
})

test('slot children are measured but not flowed', () => {
  const root = boxes('@page Page\n\n@input Phone\n  @button Get code {slot=append}')
  const input = flatten(root).find((n) => n.box.kind === 'input')
  assert.ok(input)
  assert.equal(input.box.children.length, 0, 'slot children must not enter the flow layout')
  const append = input.box.slots.append ?? []
  assert.equal(append.length, 1)
  assert.ok(append[0].width < input.box.width, 'the slot button should be measured at its intrinsic width, not stretched')
})

test('icon fill color is always explicit', () => {
  // bootstrap-icons are filled icons and fill comes from the outer <g>;
  // omitting it falls back to SVG's default black, so every icon group must carry fill explicitly
  const svg = render('@page Page\n\n@icon-button {icon=bell}\n@icon {name=search, size=24, color=brand}')
  const groups = [...svg.matchAll(/<g transform="scale\([\d.]+\)" fill="([^"]+)">/g)].map((m) => m[1])
  assert.ok(groups.length >= 2, `expected at least two icon groups, got ${groups.length}`)
  for (const fill of groups) {
    assert.ok(fill.length > 0 && fill !== '#000000', `the icon fill must be explicit and not default black: ${fill}`)
  }
  // An inlined path must not carry its own fill; color is controlled by the group
  const paths = [...svg.matchAll(/<path[^>]*>/g)].map((m) => m[0])
  assert.ok(paths.length > 0)
  for (const p of paths) {
    assert.ok(!/\sfill="/.test(p), `an inlined path must not carry its own fill: ${p}`)
  }
})

test('a container child in a row gets its max-content width, not zero', () => {
  // Regression: measuring a row child's intrinsic width goes through inline measurement,
  // and containers such as @col have no intrinsic and no inline text, so they measured 0 wide
  // and their text broke per character (that is how the "Edit profile" row in settings.dm broke)
  const root = boxes('@page Page\n\n@row {justify=between}\n  @col {gap=2}\n    @text Edit profile\n    @text Avatar and name\n  @icon {name=chevron-right, size=20}')
  const row = flatten(root).find((n) => n.box.kind === 'row')
  assert.ok(row, 'the row container must exist')
  const [col, icon] = row.box.children
  assert.ok(col.width > 100, `@col should get enough width, got ${col.width}`)
  assert.ok(icon.width > 0, 'the icon should have a width')
  assert.ok(col.width + icon.width <= row.box.width, 'the two children should not overflow the row')

  // Text must not be split into single characters
  const svg = render('@page Page\n\n@row {justify=between}\n  @col {gap=2}\n    @text Edit profile\n    @text Avatar and name\n  @icon {name=chevron-right, size=20}')
  assert.ok(svg.includes('Edit profile'), 'the title should stay on one line')
  assert.ok(svg.includes('Avatar and name'), 'the subtitle should stay on one line, not break per character')
})

test('align=center centers children on the cross axis', () => {
  // Regression: arrangeColumn once implemented no alignItems at all, pinning children to the left edge
  const root = boxes('@page Page\n\n@box {align=center}\n  @avatar {w=64, h=64}\n  @text Welcome back')
  const box = flatten(root).find((n) => n.box.kind === 'box')
  assert.ok(box)
  const [avatar, text] = box.box.children
  // Canvas 1200, box has no padding, avatar is 64 wide -> centered at (1200-64)/2 = 568
  assert.ok(Math.abs(avatar.x - 568) < 1, `the avatar should be horizontally centered, got x=${avatar.x}`)
  // Text inherits textAlign=center, so the render anchor lands in the middle
  assert.equal(text.style.textAlign, 'center')
})

test('justify=center / between distribute a row', () => {
  // Regression: arrangeRow once implemented no justifyContent at all, stacking children from the left edge
  const centered = boxes('@page Page\n\n@row {justify=center, gap=24}\n  @icon-button {icon=bell, w=44, h=44}\n  @icon-button {icon=search, w=44, h=44}\n  @icon-button {icon=mail, w=44, h=44}')
  const row = flatten(centered).find((n) => n.box.kind === 'row')
  assert.ok(row)
  const first = row.box.children[0]
  const last = row.box.children[2]
  // 3x44 + 2x24 = 180, canvas 1200 -> start at (1200-180)/2 = 510
  assert.ok(Math.abs(first.x - 510) < 1, `the three buttons should be centered as a group, got start x=${first.x}`)
  assert.ok(Math.abs(last.x + 44 - 690) < 1, `the end should be at 690, got ${last.x + 44}`)

  const between = boxes('@page Page\n\n@row {justify=between}\n  @checkbox Remember me {checked}\n  @text Forgot password?')
  const row2 = flatten(between).find((n) => n.box.kind === 'row')
  assert.ok(row2)
  const [cb, link] = row2.box.children
  assert.ok(cb.x < 50, 'the checkbox should sit on the left')
  assert.ok(link.x > 1000, `"Forgot password?" should sit on the right, got x=${link.x}`)
})

test('three-value padding shorthand works', () => {
  // Regression: resolveInset once missed the three-value shorthand, so p=64 24 0 fell back to 0 entirely
  const root = boxes('@page Page\n\n@box {p=64 24 0}\n  @text Content')
  const box = flatten(root).find((n) => n.box.kind === 'box')
  assert.ok(box)
  assert.equal(box.box.style.padding.top, 64)
  assert.equal(box.box.style.padding.right, 24)
  assert.equal(box.box.style.padding.bottom, 0)
  assert.equal(box.box.style.padding.left, 24)
})

test('section margin survives when no margin attribute is given', () => {
  // Regression: sideMargin once used 0 as the fallback, silently overwriting the section
  // margin-top:32 from baseStyle and losing every module gap
  const root = boxes('@page Page\n\n@section A\n\n@text One\n\n@section B\n\n@text Two')
  const sections = flatten(root).filter((n) => n.box.kind === 'section')
  assert.ok(sections.length >= 2)
  assert.equal(sections[0].box.style.margin.top, 0, 'the first page section keeps no margin')
  assert.equal(sections[1].box.style.margin.top, 32, 'later sections keep the 32 spacing')
  // The second section's y should equal the first one's height + 32
  assert.ok(
    Math.abs(sections[1].box.y - (sections[0].box.y + sections[0].box.height + 32)) < 1,
    `the section gap should be 32, got y=${sections[1].box.y}`,
  )
})

test('section title does not occupy layout space', () => {
  // Regression: a section title is only a grouping marker the renderer never draws, yet it once took space and earned a free gap
  const root = boxes('@page Page\n\n@section Brand\n\n@box {gap=8}\n  @text One\n  @text Two')
  const section = flatten(root).find((n) => n.box.kind === 'section')
  const box = flatten(root).find((n) => n.box.kind === 'box')
  assert.ok(section && box)
  assert.equal(box.box.y, 0, 'the box should hug the section top, not be pushed by an empty title')
  assert.equal(section.box.children.filter((c) => c.kind === 'text' && c.height === 0).length, 0, 'there should be no placeholder empty title')
})

test('unknown component is reported with a suggestion', () => {
  assert.throws(
    () => resolve(parse('@page Page\n\n@buton Submit', 'test.dm')),
    (e: Error & { hint?: string }) => {
      assert.match(e.message, /unknown component "@buton"/)
      assert.match(e.hint ?? '', /did you mean "@button"/)
      return true
    },
  )
})

/**
 * Minimal well-formedness check for the emitted subset: tags must balance and no attribute value
 * may contain a raw double quote (which would terminate the value early and corrupt the document).
 */
function assertWellFormed(svg: string): void {
  const stack: string[] = []
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|[^>"])*?)(\/?)>/g
  for (const m of svg.matchAll(tagRe)) {
    const closing = m[1]
    const name = m[2]
    const selfClose = m[4]
    if (closing) {
      assert.equal(stack.pop(), name, `unbalanced </${name}>`)
    } else if (!selfClose) {
      stack.push(name)
    }
  }
  assert.equal(stack.length, 0, `unclosed tags: ${stack.join(', ')}`)
}

test('the emitted SVG is well-formed XML', () => {
  // Regression: the font stack contained raw double quotes inside a double-quoted attribute,
  // so the document was not parseable as XML at all
  const svg = render('@page Page\n\n@text Hello\n\n@button Go {primary}')
  assertWellFormed(svg)
  const fontFamily = /font-family="([^"]*)"/.exec(svg)
  assert.ok(fontFamily, 'font-family must be emitted')
  assert.ok(!fontFamily[1].includes('"'), 'the font stack must not contain unescaped double quotes')
})

test('text content is XML-escaped', () => {
  const svg = render('@page Page\n\n@text a < b & c > d')
  assert.ok(!svg.includes('a < b & c > d'), 'raw markup must not reach the output verbatim')
  assert.ok(svg.includes('a &lt; b &amp; c &gt; d'), 'special characters must be escaped')
  assertWellFormed(svg)
})

test('examples render end to end', async () => {
  const { readFile } = await import('node:fs/promises')
  for (const file of ['examples/login.dm', 'examples/dashboard.dm']) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8')
    const page = parse(source, file)
    const { theme, canvas, warnings } = resolve(page)
    const svg = renderSvg(page, theme, canvas)
    assert.ok(svg.length > 1000, `${file} rendered too little`)
    assert.equal(warnings.length, 0, `${file} has warnings: ${warnings.join('; ')}`)
  }
})

test('no example overflows its canvas', async () => {
  // Regression: dashboard.dm and settings.dm were taller than their canvas, so the bottom of the
  // page was silently clipped - the SVG viewport cuts anything past its height
  const { readFile } = await import('node:fs/promises')
  for (const name of ['login', 'dashboard', 'settings', 'assets', 'layout', 'data']) {
    const source = await readFile(new URL(`../examples/${name}.dm`, import.meta.url), 'utf8')
    const page = parse(source, `${name}.dm`)
    const { theme, canvas } = resolve(page)
    const root = layoutPage(page, theme, canvas)
    let bottom = 0
    const walk = (b: LayoutBox): void => {
      bottom = Math.max(bottom, b.y + b.height)
      for (const c of b.children) walk(c)
      for (const list of Object.values(b.slots)) for (const c of list) walk(c)
    }
    for (const c of root.children) walk(c)
    assert.ok(
      bottom <= canvas.height + 0.5,
      `${name}.dm content reaches ${Math.round(bottom)} but the canvas is ${canvas.height}`,
    )
  }
})
