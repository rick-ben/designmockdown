import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clientScript } from '../src/workbench/client.ts'

/**
 * The client script is plain browser JavaScript, so it can be driven with a small DOM stub.
 *
 * This is not a browser test framework and does not try to be one: it exists to prove the wiring
 * between the pointer events and the edit API actually runs. The decision logic itself
 * (interpretDrag, hitHandle) is covered by test/drag.test.ts against the real module.
 */

/** A minimal element: enough for querySelector, classList, style, getBBox and listeners */
class El {
  tag: string
  attrs: Record<string, string>
  children: El[]
  parent: El | null
  listeners: Record<string, Function[]>
  style: Record<string, string>
  text: string
  cls: Set<string>
  bbox: { width: number; height: number; x?: number; y?: number } | null

  constructor(tag: string, attrs: Record<string, string> = {}) {
    this.tag = tag
    this.attrs = attrs
    this.children = []
    this.parent = null
    this.listeners = {}
    this.style = {}
    this.text = ''
    this.cls = new Set()
    this.bbox = null
  }

  get classList() {
    const self = this
    return {
      add: (c: string) => self.cls.add(c),
      remove: (c: string) => self.cls.delete(c),
      contains: (c: string) => self.cls.has(c),
    }
  }

  // The client writes textContent and reads innerHTML; both are backed by the same string
  get textContent() {
    // A real element's text is its own text plus its descendants', so assertions that look for a
    // label the client appended as a child still find it
    return this.text + this.children.map((c) => c.textContent).join('')
  }
  set textContent(v: string) { this.text = v }
  get innerHTML() { return this.textContent }
  /**
   * A real browser parses this into elements. The stub cannot, so it recognises the one case the
   * client depends on - assigning an <svg> string - and materialises a matching child. Everything
   * else stays a plain string, which is all the assertions need.
   */
  set innerHTML(v: string) {
    this.text = v
    this.children = []
    if (/<svg\b/.test(v)) this.appendChild(new El('svg', { xmlns: 'http://www.w3.org/2000/svg' }))
  }

  getAttribute(n: string) { return this.attrs[n] ?? null }
  setAttribute(n: string, v: string) { this.attrs[n] = v }
  removeAttribute(n: string) { delete this.attrs[n] }

  appendChild(c: El) { c.parent = this; this.children.push(c); return c }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this) }

  addEventListener(type: string, fn: Function) { (this.listeners[type] ??= []).push(fn) }
  setPointerCapture() {}
  // The canvas maths reads the stage's size to fit the frame, so the stub has to report one
  clientWidth = 800
  clientHeight = 600
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight } }
  getBBox() { return this.bbox ?? { width: 0, height: 0, x: 0, y: 0 } }
  click() { this.fire('click', { target: this }) }

  /** Supports the two selector shapes the client uses: a tag, and [data-mk-node="..."] */
  querySelectorAll(sel: string): El[] {
    const out: El[] = []
    const walk = (n: El) => {
      const hit =
        sel.startsWith('[data-mk-node=')
          ? n.attrs['data-mk-node'] === /"([^"]+)"/.exec(sel)?.[1]
          : n.tag === sel
      if (hit) out.push(n)
      for (const c of n.children) walk(c)
    }
    walk(this)
    return out
  }

  querySelector(sel: string) { return this.querySelectorAll(sel)[0] ?? null }

  closest(sel: string): El | null {
    let n: El | null = this
    while (n) {
      if (sel === '[data-mk-node]' && n.attrs['data-mk-node']) return n
      if (sel === '.sel .h' && n.cls.has('h')) return n
      n = n.parent
    }
    return null
  }

  fire(type: string, ev: Record<string, unknown> = {}) {
    for (const fn of this.listeners[type] ?? []) fn({ preventDefault() {}, ...ev })
  }
}

/** Build the DOM the shell declares, with the ids the script looks up */
function buildDom() {
  const ids = ['stage', 'world', 'frame', 'frame-label', 'sel', 'fname', 'comps', 'inspector', 'src', 'status', 'zoom-val', 'zoom-in', 'zoom-out', 'zoom-fit', 'save']
  const byId: Record<string, El> = {}
  for (const id of ids) byId[id] = new El('div', { id })
  byId.sel.children.push(new El('span'))
  byId.sel.children[0].cls.add('h')
  byId.sel.children[0].cls.add('r')
  byId.sel.children[1] = new El('span')
  byId.sel.children[1].cls.add('h')
  byId.sel.children[1].cls.add('b')
  byId.sel.children[2] = new El('span')
  byId.sel.children[2].cls.add('h')
  byId.sel.children[2].cls.add('c')

  const document = new El('body')
  document.addEventListener = (t: string, fn: Function) => { (document.listeners[t] ??= []).push(fn) }
  // The script looks elements up by id and builds new ones, so the stub document needs both
  const stub = document as unknown as {
    getElementById: (id: string) => El
    createElement: (tag: string) => El
  }
  stub.getElementById = (id: string) => byId[id]
  stub.createElement = (tag: string) => new El(tag)
  return { byId, document }
}

/** Run the client script against a stub DOM, capturing the edits it posts */
function runClient(bootstrap: Record<string, unknown>) {
  const { byId, document } = buildDom()
  const edits: unknown[] = []
  const saves: number[] = []

  const fetchImpl = (url: string, init?: { method?: string; body?: string }) => {
    if (url === '/api/bootstrap') return Promise.resolve({ json: () => Promise.resolve(bootstrap) })
    if (url === '/api/edit') {
      edits.push(JSON.parse(init?.body ?? '{}'))
      // Echo back the real document so lineText() can read the line the client is editing
      return Promise.resolve({ json: () => Promise.resolve({ ok: true, source: BOOT.source, svg: '<svg/>', targets: BOOT.targets, errors: [], warnings: [] }) })
    }
    if (url === '/api/save') { saves.push(1); return Promise.resolve({ json: () => Promise.resolve({ ok: true }) }) }
    if (url === '/api/components') return Promise.resolve({ json: () => Promise.resolve({ components: [] }) })
    return Promise.resolve({ json: () => Promise.resolve({}) })
  }

  const sandbox = {
    document,
    fetch: fetchImpl,
    // The real timers: the client debounces editor input and the bootstrap chain is a promise, so a
    // synchronous stub would run the .then callbacks before the test has finished setting up.
    setTimeout,
    clearTimeout,
    CodeMirror: undefined,
    console,
  }
  const fn = new Function(...Object.keys(sandbox), clientScript())
  fn(...Object.values(sandbox))
  // Let the bootstrap promise chain settle
  return { byId, document, edits, saves, flush: () => new Promise((r) => setTimeout(r, 5)) }
}

const BOOT = {
  file: 'W:/x/page.dm',
  name: 'page.dm',
  source: '---\ncanvas: phone\n---\n\n@page T\n@col {gap=8}\n  @text 甲\n  @text 乙\n',
  svg: '<svg xmlns="http://www.w3.org/2000/svg" width="375" height="812"></svg>',
  canvas: { width: 375, height: 812 },
  theme: 'light',
  errors: [],
  warnings: [],
  components: [{ name: 'button', attrs: ['variant'] }],
  targets: [
    { nodeId: 'p', line: 1, name: undefined, content: '', attrs: {}, editableKeys: [], index: 0, parentId: 'p', siblingLines: [1], reorderable: false },
    { nodeId: 'c', line: 4, name: 'col', content: '', attrs: { gap: 8 }, editableKeys: ['gap', 'p'], index: 0, parentId: 'p', siblingLines: [4], reorderable: false },
    { nodeId: 'a', line: 5, name: 'text', content: '甲', attrs: {}, editableKeys: ['size'], index: 0, parentId: 'c', siblingLines: [5, 6], reorderable: true },
    { nodeId: 'b', line: 6, name: 'text', content: '乙', attrs: {}, editableKeys: ['size'], index: 1, parentId: 'c', siblingLines: [5, 6], reorderable: true },
  ],
}

test('the client script runs against a stub DOM without throwing', async () => {
  const c = runClient(BOOT)
  await c.flush()
  assert.equal(c.byId.fname.textContent, 'page.dm')
  assert.equal(c.byId['frame-label'].text, 'page.dm · 375×812')
})

test('the component panel is built from the registry', async () => {
  const c = runClient(BOOT)
  await c.flush()
  assert.equal(c.byId.comps.children.length, 1)
  assert.match(c.byId.comps.children[0].textContent, /@button/)
})

test('clicking a canvas node selects it and fills the inspector', async () => {
  const c = runClient(BOOT)
  await c.flush()
  // The SVG the client appended carries the node ids
  const svg = c.byId.frame.children.find((x) => x.tag === 'svg')
  assert.ok(svg, 'the SVG must be mounted in the frame')
  const g = new El('g', { 'data-mk-node': 'a', transform: 'translate(0,0)' })
  g.bbox = { width: 100, height: 20, x: 0, y: 0 }
  svg!.appendChild(g)
  c.byId.stage.fire('click', { target: g })
  assert.match(c.byId.inspector.textContent, /@text/)
  assert.match(c.byId.inspector.textContent, /第 5 行/)
})

test('dragging a node past its sibling posts a move edit', async () => {
  const c = runClient(BOOT)
  await c.flush()
  const svg = c.byId.frame.children.find((x) => x.tag === 'svg')!
  // Two siblings stacked vertically: 甲 at y=0 h=20, 乙 at y=28 h=20
  const col = new El('g', { 'data-mk-node': 'c', transform: 'translate(0,0)' })
  col.bbox = { width: 375, height: 48, x: 0, y: 0 }
  const a = new El('g', { 'data-mk-node': 'a', transform: 'translate(0,0)' })
  a.bbox = { width: 100, height: 20, x: 0, y: 0 }
  const b = new El('g', { 'data-mk-node': 'b', transform: 'translate(0,28)' })
  b.bbox = { width: 100, height: 20, x: 0, y: 0 }
  col.appendChild(a)
  col.appendChild(b)
  svg.appendChild(col)

  c.byId.stage.fire('click', { target: a })
  // Drag 甲 down past 乙's midpoint (28 + 10 = 38), so 40 is enough
  c.byId.stage.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 5, shiftKey: false })
  c.byId.stage.fire('pointermove', { target: a, clientX: 50, clientY: 45, shiftKey: false })
  c.byId.stage.fire('pointerup', { target: a })

  const move = c.edits.filter((e: any) => e.move)[0] as { move: { from: number; to: number } } | undefined
  assert.ok(move, 'a drag past the sibling must post a move edit')
  assert.deepEqual(move.move, { from: 5, to: 6 })
})

test('a drag that stays inside the sibling band posts nothing', async () => {
  const c = runClient(BOOT)
  await c.flush()
  const svg = c.byId.frame.children.find((x) => x.tag === 'svg')!
  const col = new El('g', { 'data-mk-node': 'c', transform: 'translate(0,0)' })
  col.bbox = { width: 375, height: 48, x: 0, y: 0 }
  const a = new El('g', { 'data-mk-node': 'a', transform: 'translate(0,0)' })
  a.bbox = { width: 100, height: 20, x: 0, y: 0 }
  const b = new El('g', { 'data-mk-node': 'b', transform: 'translate(0,28)' })
  b.bbox = { width: 100, height: 20, x: 0, y: 0 }
  col.appendChild(a)
  col.appendChild(b)
  svg.appendChild(col)

  c.byId.stage.fire('click', { target: a })
  resetZoom(c)
  c.byId.stage.fire('pointerdown', { target: a, button: 0, clientX: 50, clientY: 5, shiftKey: false })
  c.byId.stage.fire('pointermove', { target: a, clientX: 50, clientY: 15, shiftKey: false })
  c.byId.stage.fire('pointerup', { target: a })
  assert.equal(c.edits.length, 0, 'a 10px nudge must not reorder')
})

/**
 * Pin the canvas at 1:1.
 *
 * fitToStage scales the frame to the stage, so a pointer delta in client pixels is not a delta in
 * layout units. The drag tests care about the layout maths, not the zoom, so the stage is sized to
 * make fitToStage compute exactly 1 - the frame is 375x812 and the fit leaves 80px of margin, so
 * 455x892 is the smallest stage that does not scale down.
 */
function resetZoom(c: { byId: Record<string, El> }) {
  c.byId.stage.clientWidth = 455
  c.byId.stage.clientHeight = 892
  c.byId['zoom-fit'].click()
}

test('shift+dragging a node posts an absolute position', async () => {
  const c = runClient(BOOT)
  await c.flush()
  const svg = c.byId.frame.children.find((x) => x.tag === 'svg')!
  const col = new El('g', { 'data-mk-node': 'c', transform: 'translate(0,0)' })
  col.bbox = { width: 375, height: 48, x: 0, y: 0 }
  const a = new El('g', { 'data-mk-node': 'a', transform: 'translate(0,0)' })
  a.bbox = { width: 100, height: 20, x: 0, y: 0 }
  col.appendChild(a)
  svg.appendChild(col)

  c.byId.stage.fire('click', { target: a })
  resetZoom(c)
  c.byId.stage.fire('pointerdown', { target: a, button: 0, clientX: 10, clientY: 10, shiftKey: true })
  c.byId.stage.fire('pointermove', { target: a, clientX: 40, clientY: 60, shiftKey: true })
  c.byId.stage.fire('pointerup', { target: a })

  const edit = c.edits.filter((e: any) => e.lineEdits)[0] as { lineEdits: { line: number; text: string }[] } | undefined
  assert.ok(edit, 'shift+drag must post a line edit')
  assert.equal(edit.lineEdits[0].line, 5)
  assert.match(edit.lineEdits[0].text, /position=abs/)
  assert.match(edit.lineEdits[0].text, /x=30/)
  assert.match(edit.lineEdits[0].text, /y=50/)
})

test('dragging the right handle posts a width edit', async () => {
  const c = runClient(BOOT)
  await c.flush()
  const svg = c.byId.frame.children.find((x) => x.tag === 'svg')!
  const a = new El('g', { 'data-mk-node': 'a', transform: 'translate(0,0)' })
  a.bbox = { width: 100, height: 20, x: 0, y: 0 }
  svg.appendChild(a)

  c.byId.stage.fire('click', { target: a })
  resetZoom(c)
  const handle = c.byId.sel.children[0]
  c.byId.stage.fire('pointerdown', { target: handle, button: 0, clientX: 100, clientY: 10, shiftKey: false })
  c.byId.stage.fire('pointermove', { target: handle, clientX: 140, clientY: 10, shiftKey: false })
  c.byId.stage.fire('pointerup', { target: handle })

  const edit = c.edits.filter((e: any) => e.lineEdits)[0] as { lineEdits: { text: string }[] } | undefined
  assert.ok(edit, 'the right handle must post a line edit')
  assert.match(edit.lineEdits[0].text, /w=140/)
})

test('dragging the bottom handle posts a height edit', async () => {
  const c = runClient(BOOT)
  await c.flush()
  const svg = c.byId.frame.children.find((x) => x.tag === 'svg')!
  const a = new El('g', { 'data-mk-node': 'a', transform: 'translate(0,0)' })
  a.bbox = { width: 100, height: 20, x: 0, y: 0 }
  svg.appendChild(a)

  c.byId.stage.fire('click', { target: a })
  resetZoom(c)
  const handle = c.byId.sel.children[1]
  c.byId.stage.fire('pointerdown', { target: handle, button: 0, clientX: 50, clientY: 20, shiftKey: false })
  c.byId.stage.fire('pointermove', { target: handle, clientX: 50, clientY: 50, shiftKey: false })
  c.byId.stage.fire('pointerup', { target: handle })

  const edit = c.edits.filter((e: any) => e.lineEdits)[0] as { lineEdits: { text: string }[] } | undefined
  assert.ok(edit, 'the bottom handle must post a line edit')
  assert.match(edit.lineEdits[0].text, /h=50/)
})

test('panning the canvas moves the world transform', async () => {
  const c = runClient(BOOT)
  await c.flush()
  // fitToStage centres the frame, so at 1:1 the pan starts at (40,40) for a 455x892 stage
  resetZoom(c)
  c.byId.stage.fire('pointerdown', { target: c.byId.stage, button: 0, clientX: 100, clientY: 100 })
  c.byId.stage.fire('pointermove', { target: c.byId.stage, clientX: 160, clientY: 130 })
  assert.match(c.byId.world.style.transform, /translate\(100px,70px\)/)
})

test('the save button posts to /api/save', async () => {
  const c = runClient(BOOT)
  await c.flush()
  c.byId.save.fire('click')
  await c.flush()
  assert.equal(c.saves.length, 1)
})

test('ctrl+s triggers a save', async () => {
  const c = runClient(BOOT)
  await c.flush()
  c.document.fire('keydown', { key: 's', ctrlKey: true, preventDefault() {} })
  await c.flush()
  assert.equal(c.saves.length, 1)
})
