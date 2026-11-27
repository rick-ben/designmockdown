import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from '../src/core/parser.ts'
import type { PageNode } from '../src/core/ast.ts'
import { resolve } from '../src/core/resolver.ts'
import { layoutPage } from '../src/layout/engine.ts'
import { renderSvg } from '../src/render/svg.ts'
import { renderDomPage } from '../src/render/dom.ts'
import { emitReact } from '../src/render/react.ts'
import { buildSchema } from '../src/output/schema.ts'
import {
  PLUGIN_API,
  PLUGIN_GROUP,
  componentGroups,
  componentNames,
  componentSummaries,
  getComponent,
  hasComponent,
  registerComponent,
  registryVersion,
  unregisterComponent,
  withComponents,
  type ComponentPlugin,
} from '../src/components/registry.ts'
import { DesignMockdownError } from '../src/core/errors.ts'
import { completions, diagnose } from '../src/lsp/server.ts'
import type { LayoutBox } from '../src/layout/types.ts'

const HEAD = '---\nwidth: 400\nheight: 600\n---\n\n@page P\n\n'

function page(source: string): PageNode {
  return parse(source, 'plugin.test.dm')
}

function render(source: string): string {
  const p = page(source)
  const { theme, canvas } = resolve(p)
  return renderSvg(p, theme, canvas)
}

function firstBox(source: string): LayoutBox {
  const p = page(source)
  const { theme, canvas } = resolve(p)
  return layoutPage(p, theme, canvas).children[0]
}

/** A minimal plugin: one intrinsic size, one visible marker, no semantic hooks */
const rating: ComponentPlugin = {
  name: 'rating',
  doc: '测试用评分',
  group: '测试',
  defaults: { value: 3, max: 5 },
  intrinsic: (attrs, style) => ({ width: Number(attrs.max ?? 5) * 10, height: style.lineHeight }),
  render: (box) => `<g data-rating="${String(box.style.extra.value ?? '')}"></g>`,
}

test('a plugin component only exists inside withComponents', () => {
  assert.equal(hasComponent('rating'), false)
  const versionBefore = registryVersion()
  const inside = withComponents([rating], () => hasComponent('rating'))
  assert.equal(inside, true)
  assert.equal(hasComponent('rating'), false, 'the registry must be restored afterwards')
  assert.equal(registryVersion(), versionBefore, 'a restored registry is not a new version')
})

test('resolve accepts a registered component and rejects it after removal', () => {
  withComponents([rating], () => {
    assert.doesNotThrow(() => resolve(page(`${HEAD}@rating`)))
  })
  assert.throws(() => resolve(page(`${HEAD}@rating`)), /unknown component "@rating"/)
})

test('defaults reach the render function through style.extra', () => {
  withComponents([rating], () => {
    assert.equal(firstBox(`${HEAD}@rating`).style.extra.value, 3)
    assert.equal(firstBox(`${HEAD}@rating {value=1}`).style.extra.value, 1, 'user attributes win')
  })
})

test('intrinsic sizes a component that has no explicit width or height', () => {
  // Inside a row, not at the page root: a column stretches its children to the content width, so
  // an intrinsic width is only observable where the layout actually asks for it
  withComponents([rating], () => {
    const box = firstBox(`${HEAD}@row {w=300}\n  @rating`).children[0]
    assert.equal(box.width, 50, 'max defaults to 5, each star 10 wide')
    const narrow = firstBox(`${HEAD}@row {w=300}\n  @rating {max=3}`).children[0]
    assert.equal(narrow.width, 30)
  })
})

test('a duplicate name is refused, and override replaces the definition', () => {
  withComponents([rating], () => {
    assert.throws(() => registerComponent(rating), /component "@rating" already exists/)
    // Overriding a built-in is the case unregister has to undo: the original definition is kept
    const original = getComponent('card')
    registerComponent({ name: 'card', render: () => '<g id="replaced"></g>' }, { override: true })
    assert.notEqual(getComponent('card'), original)
    assert.equal(unregisterComponent('card'), true)
    assert.equal(getComponent('card'), original, 'removing an override restores the built-in')
    // A plugin that is not an override simply disappears
    assert.equal(unregisterComponent('rating'), true)
    assert.equal(getComponent('rating'), undefined)
  })
})

test('unregister refuses built-ins', () => {
  assert.equal(unregisterComponent('card'), false)
  assert.ok(getComponent('card'), 'a built-in must survive an unregister attempt')
})

test('extends inherits render and merges defaults', () => {
  const base: ComponentPlugin = {
    name: 'chip-like',
    defaults: { tone: 'info', size: 12 },
    intrinsic: () => ({ width: 80, height: 24 }),
    render: () => '<g id="base"></g>',
  }
  const derived: ComponentPlugin = { name: 'chip-warm', extends: 'chip-like', defaults: { tone: 'warn' } }
  withComponents([base, derived], () => {
    const def = getComponent('chip-warm')
    assert.ok(def)
    assert.deepEqual(def.defaults, { tone: 'warn', size: 12 }, 'derived defaults win, base keys survive')
    assert.equal(def.render, getComponent('chip-like')?.render, 'render is inherited')
    assert.equal(render(`${HEAD}@chip-warm`).includes('id="base"'), true)
  })
})

test('extends a missing component is a load-time error with a suggestion', () => {
  assert.throws(
    () => registerComponent({ name: 'orphan', extends: 'cardd', render: () => '' }),
    (e: unknown) =>
      e instanceof DesignMockdownError && /extends "@cardd", which is not a component/.test(e.message) && /"@card"/.test(e.hint ?? ''),
  )
})

test('a cycle through re-registration is refused', () => {
  withComponents([{ name: 'ring-a', extends: 'card', render: () => '' }], () => {
    assert.throws(
      () => registerComponent({ name: 'ring-a', extends: 'ring-a' }, { override: true }),
      /extends itself: @ring-a extends @ring-a/,
    )
    registerComponent({ name: 'ring-b', extends: 'ring-a', render: () => '' })
    assert.throws(
      () => registerComponent({ name: 'ring-a', extends: 'ring-b' }, { override: true }),
      /@ring-a extends @ring-b extends @ring-a/,
    )
  })
})

test('bad plugin definitions are refused at registration, not at render time', () => {
  assert.throws(() => registerComponent({ name: '1nope', render: () => '' }), /invalid component name/)
  assert.throws(
    () => registerComponent({ name: 'future', api: PLUGIN_API + 1, render: () => '' }),
    /needs plugin API 2, this build supports 1/,
  )
  assert.throws(() => registerComponent({ name: 'bare' }), /has no render function/)
})

test('a throwing render is reported with the plugin name', () => {
  const boom: ComponentPlugin = {
    name: 'boom',
    intrinsic: () => ({ width: 20, height: 20 }),
    render: () => {
      throw new Error('kaboom')
    },
  }
  withComponents([boom], () => {
    assert.throws(() => render(`${HEAD}@boom`), /plugin "@boom" failed in render\(\): kaboom/)
  })
})

test('a render that re-enters the renderer is stopped instead of blowing the stack', () => {
  const loop: ComponentPlugin = {
    name: 'loop',
    intrinsic: () => ({ width: 20, height: 20 }),
    render: (_box, ctx) => renderSvg(page(`${HEAD}@loop`), ctx.theme, { width: 200, height: 200 }),
  }
  withComponents([loop], () => {
    assert.throws(() => render(`${HEAD}@loop`), /@loop renders itself/)
  })
})

test('the palette gets a section for every plugin group', () => {
  const ownGroup = componentGroups().length
  withComponents([rating], () => {
    const labels = componentGroups().map((g) => g.label)
    assert.ok(labels.includes('测试'), 'a plugin with its own group gets a section')
    assert.equal(componentGroups().length, ownGroup + 1)
    const summary = componentSummaries().find((s) => s.name === 'rating')
    assert.ok(summary)
    assert.equal(summary.origin, 'plugin')
    assert.equal(summary.group, '测试')
    assert.deepEqual(summary.backends, ['svg'], 'no hooks means SVG only')
    assert.deepEqual(summary.attrs.sort(), ['max', 'value'])
  })
  // A plugin without a group lands in the shared section
  withComponents([{ ...rating, name: 'plain', group: undefined }], () => {
    assert.equal(componentSummaries().find((s) => s.name === 'plain')?.group, PLUGIN_GROUP)
  })
  assert.ok(!componentGroups().some((g) => g.label === '测试'), 'sections disappear with the plugins')
})

test('a plugin appears in componentNames after every built-in', () => {
  const builtinCount = componentNames().length
  withComponents([rating], () => {
    assert.equal(componentNames().length, builtinCount + 1)
    assert.equal(componentNames().at(-1), 'rating')
  })
})

test('schema marks registered components as plugins and lists their backends', () => {
  withComponents([{ ...rating, dom: () => '<span></span>' }], () => {
    const component = buildSchema().components.find((c) => c.name === 'rating')
    assert.ok(component)
    assert.equal(component.origin, 'plugin')
    assert.deepEqual(component.backends, ['svg', 'dom'])
    assert.equal(component.doc, '测试用评分')
  })
})

test('dom and react hooks own the component they registered', () => {
  const hooked: ComponentPlugin = {
    ...rating,
    name: 'rating-hooked',
    dom: (box, ctx) => `<span class="dm-rating">${ctx.escape(String(box.style.extra.value))}</span>`,
    react: (box, ctx) => `<span className="dm-rating">${ctx.escape(String(box.style.extra.value))}</span>`,
  }
  withComponents([hooked], () => {
    const p = page(`${HEAD}@rating-hooked {value=2}`)
    const { theme, canvas } = resolve(p)
    assert.ok(renderDomPage(p, theme, canvas).includes('class="dm-rating">2<'), 'the DOM hook is used')
    assert.ok(emitReact(p, theme, canvas, { componentName: 'P' }).includes('className="dm-rating">2<'), 'the React hook is used')
  })
})

test('a plugin without semantic hooks still renders in every backend', () => {
  withComponents([rating], () => {
    const p = page(`${HEAD}@rating`)
    const { theme, canvas } = resolve(p)
    assert.ok(renderSvg(p, theme, canvas).includes('data-rating'))
    // Falls back to the generic box: the point is that the document does not throw
    assert.ok(renderDomPage(p, theme, canvas).length > 0)
    assert.ok(emitReact(p, theme, canvas, { componentName: 'P' }).length > 0)
  })
})

test('the semantic style helper emits the box style, not a private one', () => {
  const styled: ComponentPlugin = {
    name: 'rating-styled',
    defaults: { value: 1 },
    intrinsic: () => ({ width: 40, height: 20 }),
    render: () => '',
    dom: (box, ctx) => `<span ${ctx.style({ ...box.style, color: '#FF0000' })}>x</span>`,
  }
  withComponents([styled], () => {
    const p = page(`${HEAD}@rating-styled {size=22}`)
    const { theme, canvas } = resolve(p)
    const html = renderDomPage(p, theme, canvas)
    assert.match(html, /color:\s*#FF0000/, 'the override is applied')
    assert.match(html, /font-size:\s*22px/, 'the box style is carried over')
  })
})

test('the language server reads the live registry, not a copy', () => {
  // The LSP has no plugin plumbing of its own: it asks the same registry every other entry point
  // asks. That is what keeps the editor’s idea of "a valid component" from drifting.
  const source = `${HEAD}@`
  const labels = () => completions(source, { line: 6, character: 1 }).map((c) => c.label)
  assert.ok(!labels().some((l) => l.includes('rating')), 'unregistered: not offered')
  withComponents([rating], () => {
    assert.ok(labels().some((l) => l.includes('rating')), 'registered: offered — ' + labels().slice(0, 6).join(', '))
    const attrs = completions('@rating {}', { line: 0, character: 9 }).map((c) => c.label)
    assert.ok(attrs.some((l) => l.includes('value')), 'and its attributes too — ' + attrs.join(', '))
    assert.equal(diagnose(`${HEAD}@rating`, 'plugin.test.dm').filter((d) => d.severity === 1).length, 0)
  })
  assert.ok(diagnose(`${HEAD}@rating`, 'plugin.test.dm').some((d) => d.code === 'DM1002'))
})
