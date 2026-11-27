/**
 * DesignMockdown Parser: turns the lexer's line stream into an AST.
 *
 * Rules:
 * - one `.dm` file holds one or more pages, each started by `@page <name> {attrs}`;
 * - a single `#` line is not a page title any more: it errors with the @page equivalent;
 * - front-matter supports flat `key: value` only (L2 data: arrives in M2);
 * - indentation expresses parent/child; consecutive `|` lines auto-group into an implicit @table;
 * - `key: value` lines inside `@theme` become tokens.
 */

import { DesignMockdownError } from './errors.ts'
import { CODES } from './diagnostics.ts'
import { lex, type Attr, type Line } from './lexer.ts'
import type {
  AnyNode,
  Attrs,
  ComponentNode,
  ContainerNode,
  DocNode,
  DocumentNode,
  PageMeta,
  PageNode,
  SectionNode,
} from './ast.ts'
import { isContainer } from './ast.ts'
import type { IfNode, ForNode } from './ast.ts'
import { parseDataBlock, type RawLine } from './data.ts'

/** Directives that only arrive in L3/L4; M1/M2 give a clear pointer */
const FUTURE_DIRECTIVES: Record<string, string> = {
  define: 'custom components (L3), arrives in M3',
  state: 'state machines (L4), arrives in M4',
  anim: 'animation (L4), arrives in M4',
}

const META_KEYS = new Set(['title', 'canvas', 'theme', 'width', 'height', 'bg', 'data'])

/** These prefixes inside front-matter mean the closing --- was forgotten */
const BODY_LIKE_RE = /^(#|@|\||>)/

/**
 * Parse a single-page file. Multi-page files must go through parseDocument: a PageNode alone
 * cannot represent them, and silently returning the first page would hide the rest.
 */
export function parse(source: string, file = 'input.dm'): PageNode {
  const doc = parseDocument(source, file)
  if (doc.pages.length > 1) {
    throw new DesignMockdownError(
      `"${file}" has ${doc.pages.length} pages`,
      { line: doc.pages[1].startLine ?? 1, col: 1 },
      'use parseDocument() when a file declares more than one @page',
    )
  }
  return doc.pages[0]
}

/**
 * Parse a whole .dm file into a document of pages.
 *
 * Content before the first `@page` may only be `@theme` / `@define`: those are document
 * metadata. A stray component there has no page to belong to, so it errors instead of vanishing.
 */
export function parseDocument(source: string, file = 'input.dm'): DocumentNode {
  const lines = lex(source)

  // Pre-page container: holds document metadata, then must be empty before returning
  const docRoot: PageNode = {
    type: 'page',
    id: 'doc-root',
    pos: { line: 1, col: 1 },
    title: '',
    meta: {},
    children: [],
    slots: {},
    defs: {},
  }
  const doc: DocumentNode = {
    type: 'document',
    id: 'document',
    pos: { line: 1, col: 1 },
    pages: [],
    meta: docRoot.meta,
    tokens: {},
    defs: {},
  }
  const page = docRoot
  const pages = doc.pages

  let idCounter = 0
  const nextId = (name: string) => `${name}-${++idCounter}`
  const seenIds = new Set<string>()

  let bodyStarted = false
  let fmOpened = false
  let inFrontMatter = false
  let fmStartLine = 0
  /** Which front-matter key the current indented lines belong to (only `data` takes a block) */
  let fmKey: string | undefined
  let dataLines: RawLine[] = []
  const flushData = () => {
    if (dataLines.length === 0) return
    page.meta.data = parseDataBlock(dataLines)
    dataLines = []
  }
  // The stack starts at the document root: lines before the first @page land there and are
  // rejected at the end, which is how "content outside @page" is reported instead of dropped
  const stack: { indent: number; node: ContainerNode }[] = [{ indent: -1, node: page }]

  let prevIndent = -1
  let prevWasLeaf = false
  // Last line that belonged to the page body. A node's endLine is stamped when it is closed, i.e.
  // when a later line proves it has no more children - the parser is the only place that knows.
  let lastBodyLine = 0
  /**
   * Close the innermost open node, remembering where it ended.
   *
   * Table rows are why this matters: they live in `rows`, never in `children`, so a walk of the
   * tree cannot see them and a `@table` would look like a single line - inserting anything after
   * it would land between the header and its own rows.
   */
  const closeTop = (): void => {
    const top = stack.pop()
    if (top && top.node !== page && top.node.endLine === undefined) top.node.endLine = lastBodyLine
  }

  const seenPageKeys = new Set<string>()
  /**
   * Begin a new page. `@page` is a file-level boundary: every following line belongs to it until
   * the next `@page`, regardless of indentation (the same ownership rule as `##` sections).
   */
  const startPage = (line: Line): void => {
    if (line.indent > 0) {
      throw new DesignMockdownError(
        '@page must start at column 1',
        { line: line.lineNo, col: line.indent + 1 },
        'remove the indentation before "@page"',
      )
    }
    const name = (line.content ?? '').trim()
    if (name === '') {
      throw new DesignMockdownError('@page needs a name', { line: line.lineNo, col: 1 }, 'write "@page 首页 {canvas=phone}"')
    }
    const key = line.id ?? name
    if (seenPageKeys.has(key)) {
      throw new DesignMockdownError(
        `duplicate page "${key}"`,
        { line: line.lineNo, col: 1 },
        'page names and #ids must be unique: goto: and the canvas both address pages by them',
      )
    }
    seenPageKeys.add(key)
    const node: PageNode = {
      type: 'page',
      // The first page keeps the id `page` so single-page SVG output (clip ids, edit hooks)
      // stays byte-identical to the pre-@page era; later pages get page-2, page-3…
      id: pages.length === 0 ? 'page' : `page-${pages.length + 1}`,
      pos: { line: line.lineNo, col: 1 },
      title: name,
      meta: { ...docRoot.meta },
      children: [],
      slots: {},
      defs: {},
      key,
      startLine: line.lineNo,
    }
    for (const a of line.attrs ?? []) applyPageAttr(node, a, line)
    pages.push(node)
    // A new page starts a fresh indentation scope; a previous page's open containers must not
    // swallow the new page's body
    stack.length = 0
    stack.push({ indent: -1, node })
    prevIndent = -1
    prevWasLeaf = false
    bodyStarted = true
  }

  const registerId = (id: string, line: Line) => {
    if (seenIds.has(id)) {
      throw new DesignMockdownError(
        `duplicate id "#${id}"`,
        { line: line.lineNo, col: 1 },
        'ids must be unique within a page',
        CODES.duplicateId,
      )
    }
    seenIds.add(id)
  }

  for (const line of lines) {
    if (line.kind === 'blank' || line.kind === 'comment') continue

    // front-matter starts when the first non-blank line is ---
    // it may sit at the very top of the file or after the page title (but not after the body)
    if (!bodyStarted && !fmOpened && line.kind === 'divider') {
      inFrontMatter = true
      fmOpened = true
      fmStartLine = line.lineNo
      continue
    }

    if (inFrontMatter) {
      if (line.kind === 'divider') {
        flushData()
        inFrontMatter = false
        continue
      }
      if (line.indent > 0) {
        // Indented lines only belong to a `data:` block; anything else is a forgotten closing ---
        if (fmKey !== 'data') {
          throw new DesignMockdownError(
            'nested front-matter is not supported',
            { line: line.lineNo, col: 1 },
            'only "data:" takes an indented block; keep the other keys flat',
          )
        }
        dataLines.push({ lineNo: line.lineNo, indent: line.indent, text: line.raw.trim() })
        continue
      }
      const trimmedRaw = line.raw.trim()
      if (BODY_LIKE_RE.test(trimmedRaw)) {
        throw new DesignMockdownError(
          'unclosed front-matter block',
          { line: fmStartLine, col: 1 },
          'add a closing "---" before the page body',
        )
      }
      const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(trimmedRaw)
      if (!m) {
        throw new DesignMockdownError(
          `invalid front-matter line: "${trimmedRaw}"`,
          { line: line.lineNo, col: 1 },
          'expected "key: value"',
        )
      }
      // A new top-level key ends the previous data block
      flushData()
      if (m[1] === 'data') {
        fmKey = 'data'
        if (m[2].trim() !== '') {
          throw new DesignMockdownError(
            'data: takes an indented block, not an inline value',
            { line: line.lineNo, col: 1 },
            'write "data:" alone, then indent the keys below it',
          )
        }
      } else {
        fmKey = undefined
        applyMeta(page.meta, m[1], m[2].trim(), line)
      }
      continue
    }

    // `@page` is a file-level boundary, intercepted before the indentation rules: it is not a
    // node in the current parent's flow
    if (line.kind === 'component' && line.name === 'page') {
      startPage(line)
      continue
    }

    bodyStarted = true

    // A leaf line cannot be followed by deeper indentation
    if (prevWasLeaf && line.indent > prevIndent) {
      throw new DesignMockdownError(
        'unexpected indentation',
        { line: line.lineNo, col: line.indent + 1 },
        'the previous line is a leaf (text/divider/annotation) and cannot have children',
      )
    }

    // Indentation rule: a section owns the following lines at its own indent
    // (so you do not have to indent everything after @section)
    if (line.kind === 'section') {
      while (stack.length > 1 && line.indent <= stack[stack.length - 1].indent) closeTop()
    } else {
      while (stack.length > 1 && line.indent < stack[stack.length - 1].indent) closeTop()
      const top = stack[stack.length - 1]
      if (stack.length > 1 && line.indent === top.indent && top.node.type !== 'section') closeTop()
    }
    const parent = stack[stack.length - 1].node

    switch (line.kind) {
      case 'section': {
        const node: SectionNode = {
          type: 'section',
          id: nextId('section'),
          pos: { line: line.lineNo, col: 1 },
          title: line.title ?? '',
          level: line.level ?? 2,
          children: [],
          slots: {},
        }
        parent.children.push(node)
        stack.push({ indent: line.indent, node })
        prevWasLeaf = false
        prevIndent = line.indent
        break
      }

      case 'component': {
        const name = line.name!
        // @if / @for are control flow, not components: they build their own node types and are
        // expanded away by the resolver before layout ever sees them
        if (name === 'if' || name === 'for') {
          const node = createControlFlow(name, line, nextId(name))
          parent.children.push(node)
          stack.push({ indent: line.indent, node })
          prevWasLeaf = false
          prevIndent = line.indent
          break
        }
        if (FUTURE_DIRECTIVES[name]) {
          throw new DesignMockdownError(
            `"@${name}" is not available yet`,
            { line: line.lineNo, col: 1 },
            FUTURE_DIRECTIVES[name],
          )
        }
        const id = line.id ?? nextId(name)
        registerId(id, line)
        const node = createComponent(line, id)
        parent.children.push(node)
        stack.push({ indent: line.indent, node })
        prevWasLeaf = false
        prevIndent = line.indent
        break
      }

      case 'define': {
        // @define collects its indented block as a template. The block is parsed by the same
        // switch, so a template may contain any component, section or control flow.
        const defName = line.name!
        if (page.defs![defName]) {
          throw new DesignMockdownError(`"@${defName}" is already defined`, { line: line.lineNo, col: 1 }, 'pick another name')
        }
        const holder: ComponentNode = {
          type: 'component',
          id: `def-${defName}`,
          pos: { line: line.lineNo, col: 1 },
          name: defName,
          content: '',
          attrs: {},
          children: [],
          slots: {},
        }
        page.defs![defName] = holder
        stack.push({ indent: line.indent, node: holder })
        prevWasLeaf = false
        prevIndent = line.indent
        break
      }

      case 'state': {
        // @state collects its indented block as attribute overrides for the enclosing component.
        // The block is `key: value` lines, the same shape @theme uses.
        const stateName = line.name!
        const parentComp = stack[stack.length - 1]?.node
        if (!parentComp || parentComp.type !== 'component') {
          throw new DesignMockdownError(
            `"@state ${stateName}" must be nested inside a component`,
            { line: line.lineNo, col: 1 },
            'indent it under the component it varies',
          )
        }
        if (parentComp.states?.[stateName]) {
          throw new DesignMockdownError(`state "${stateName}" is already defined`, { line: line.lineNo, col: 1 }, 'pick another name')
        }
        parentComp.states = { ...parentComp.states, [stateName]: {} }
        const holder: ComponentNode = {
          type: 'component',
          id: `state-${stateName}`,
          pos: { line: line.lineNo, col: 1 },
          name: stateName,
          content: '',
          attrs: {},
          children: [],
          slots: {},
        }
        // The holder is a scratch node: it is attached so the indentation stack can parent the
        // body lines under it, then harvested into parentComp.states by finalize and dropped
        parentComp.children.push(holder)
        stack.push({ indent: line.indent, node: holder })
        prevWasLeaf = false
        prevIndent = line.indent
        break
      }

      case 'anim': {
        // @anim collects its indented block as timing overrides for the enclosing component.
        // Same shape as @state: `key: value` lines harvested by finalize.
        const animName = line.name!
        const parentComp = stack[stack.length - 1]?.node
        if (!parentComp || parentComp.type !== 'component') {
          throw new DesignMockdownError(
            `"@anim ${animName}" must be nested inside a component`,
            { line: line.lineNo, col: 1 },
            'indent it under the component it animates',
          )
        }
        if (parentComp.anims?.[animName]) {
          throw new DesignMockdownError(`animation "${animName}" is already defined`, { line: line.lineNo, col: 1 }, 'pick another name')
        }
        parentComp.anims = { ...parentComp.anims, [animName]: {} }
        const holder: ComponentNode = {
          type: 'component',
          id: `anim-${animName}`,
          pos: { line: line.lineNo, col: 1 },
          name: animName,
          content: '',
          attrs: {},
          children: [],
          slots: {},
        }
        // Attached so the indentation stack can parent the body lines under it, then harvested
        // into parentComp.anims by finalize and dropped
        parentComp.children.push(holder)
        stack.push({ indent: line.indent, node: holder })
        prevWasLeaf = false
        prevIndent = line.indent
        break
      }

      case 'text': {
        parent.children.push({
          type: 'text',
          id: nextId('text'),
          pos: { line: line.lineNo, col: 1 },
          content: line.content ?? '',
        })
        prevWasLeaf = true
        prevIndent = line.indent
        break
      }

      case 'divider': {
        parent.children.push({
          type: 'divider',
          id: nextId('divider'),
          pos: { line: line.lineNo, col: 1 },
          content: '',
          attrs: {},
        })
        prevWasLeaf = true
        prevIndent = line.indent
        break
      }

      case 'annotation': {
        parent.children.push({
          type: 'annotation',
          id: nextId('note'),
          pos: { line: line.lineNo, col: 1 },
          content: line.content ?? '',
        })
        prevWasLeaf = true
        prevIndent = line.indent
        break
      }

      case 'table-row': {
        const cells = line.cells ?? []
        // Parent is @table, or the previous sibling is @table -> append a row;
        // otherwise create an implicit @table
        const target =
          parent.type === 'component' && parent.name === 'table'
            ? parent
            : parent.children[parent.children.length - 1]
        if (target && target.type === 'component' && target.name === 'table') {
          target.rows = target.rows ?? []
          target.rows.push(cells)
          // Rows are not children, so the table's extent has to be extended by hand (see closeTop)
          target.endLine = Math.max(target.endLine ?? target.pos.line, line.lineNo)
        } else {
          parent.children.push({
            type: 'component',
            id: nextId('table'),
            pos: { line: line.lineNo, col: 1 },
            name: 'table',
            content: '',
            attrs: {},
            children: [],
            slots: {},
            rows: [cells],
            endLine: line.lineNo,
          })
        }
        prevWasLeaf = true
        prevIndent = line.indent
        break
      }

      default:
        break
    }
    // Every body line counts, including one that only appended a table row
    lastBodyLine = line.lineNo
  }

  // Nodes still open at the end of the file end at the last body line
  while (stack.length > 1) closeTop()

  if (inFrontMatter) {
    throw new DesignMockdownError('unclosed front-matter block', { line: fmStartLine, col: 1 }, 'add a closing "---"')
  }
  if (pages.length === 0) {
    throw new DesignMockdownError(
      'missing @page',
      { line: 1, col: 1 },
      `add "@page ${file.replace(/\.dm$/, '')}" above the first component`,
    )
  }

  // Document metadata lives outside pages: @theme tokens and @define templates. Anything else
  // before the first @page has no page to belong to.
  finalize(docRoot)
  for (const child of docRoot.children) {
    if (child.type === 'component' && child.name === 'theme') {
      Object.assign(doc.tokens, child.tokens ?? {})
      continue
    }
    throw new DesignMockdownError('content must be inside a @page', child.pos, 'add a "@page 名称" line above it')
  }
  docRoot.children = []
  doc.defs = docRoot.defs ?? {}

  // A template declared inside one page is still a document-level template: pages share
  // templates, and a duplicate name must be reported rather than silently shadowed
  for (const p of pages) {
    for (const [name, def] of Object.entries(p.defs ?? {})) {
      if (doc.defs[name]) {
        throw new DesignMockdownError(`"@${name}" is already defined`, def.pos, 'component templates are shared by every page')
      }
      doc.defs[name] = def
    }
    p.defs = {}
  }

  const totalLines = source.split(/\r?\n/).length
  pages.forEach((p, i) => {
    // Each page gets its own clone of the templates: one page's @state must not leak into
    // another (same reason @define clones are deep copies - pitfall 33)
    p.defs = structuredClone(doc.defs)
    p.meta.tokens = doc.tokens
    finalize(p)
    p.endLine = (pages[i + 1]?.startLine ?? totalLines + 1) - 1
    if (p.defs && Object.keys(p.defs).length === 0) delete p.defs
  })
  doc.meta = docRoot.meta

  return doc
}

/** Build an `@if` / `@for` node from its raw expression text */
function createControlFlow(name: string, line: Line, id: string): IfNode | ForNode {
  const expr = (line.content ?? '').trim()
  const pos = { line: line.lineNo, col: 1 }
  if (name === 'if') {
    // The braces are part of the expression syntax, not an attribute block
    const cond = expr.replace(/^\{/, '').replace(/\}$/, '').trim()
    if (cond === '') {
      throw new DesignMockdownError('@if needs a condition', pos, 'write "@if {user.active}"')
    }
    return { type: 'if', id, pos, cond, children: [], slots: {} }
  }
  const m = /^([A-Za-z_][\w-]*)\s+in\s+(.+)$/.exec(expr)
  if (!m) {
    throw new DesignMockdownError(
      '@for needs "variable in collection"',
      pos,
      'write "@for item in items"',
    )
  }
  return { type: 'for', id, pos, varName: m[1], over: m[2].trim(), children: [], slots: {} }
}

function createComponent(line: Line, id: string): ComponentNode {
  const attrs: Attrs = {}
  for (const a of line.attrs ?? []) attrs[a.key] = a.value
  return {
    type: 'component',
    id,
    pos: { line: line.lineNo, col: 1 },
    name: line.name!,
    content: line.content ?? '',
    attrs,
    children: [],
    slots: {},
    rawTail: line.rawTail,
  }
}

/**
 * Apply one `@page {k=v}` attribute.
 *
 * x / y are canvas coordinates and live on the node; everything else is ordinary page
 * metadata, so it goes through applyMeta and inherits its validation and messages.
 */
function applyPageAttr(node: PageNode, attr: Attr, line: Line): void {
  if (attr.key === 'x' || attr.key === 'y' || attr.key === 'width' || attr.key === 'height') {
    const n = typeof attr.value === 'number' ? attr.value : Number(String(attr.value))
    if (!Number.isFinite(n)) {
      throw new DesignMockdownError(
        `@page ${attr.key} must be a number`,
        { line: line.lineNo, col: 1 },
        `got "${String(attr.value)}"`,
      )
    }
    if (attr.key === 'x') node.x = n
    else if (attr.key === 'y') node.y = n
    else applyMeta(node.meta, attr.key, String(n), line)
    return
  }
  if (attr.key === 'canvas' || attr.key === 'theme' || attr.key === 'bg') {
    applyMeta(node.meta, attr.key, String(attr.value), line)
    return
  }
  // `id` is already extracted from the name by the lexer, so it needs no work here
  if (attr.key === 'id') return
  throw new DesignMockdownError(
    `unknown @page attribute "${attr.key}"`,
    { line: line.lineNo, col: 1 },
    'supported: canvas, theme, bg, width, height, x, y, id',
  )
}

function applyMeta(meta: PageMeta, key: string, value: string, line: Line): void {
  if (!META_KEYS.has(key)) {
    throw new DesignMockdownError(
      `unknown front-matter key "${key}"`,
      { line: line.lineNo, col: 1 },
      `supported keys: ${[...META_KEYS].join(', ')}`,
    )
  }
  if (key === 'width' || key === 'height') {
    const n = Number(value)
    if (!Number.isFinite(n) || n <= 0) {
      throw new DesignMockdownError(`"${key}" must be a positive number`, { line: line.lineNo, col: 1 })
    }
    meta[key] = n
    return
  }
  if (key === 'title') meta.title = value
  else if (key === 'canvas') meta.canvas = value
  else if (key === 'theme') meta.theme = value
  else if (key === 'bg') meta.bg = value
}

/**
 * Coerce a `key: value` scalar the same way the attribute block does, so a state override and an
 * inline attribute end up with the same type (`opacity: 0.5` must be a number, not a string).
 */
function coerceScalar(raw: string): string | number | boolean {
  if (raw === 'true') return true
  if (raw === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw)
  return raw
}

/** Post-pass: @theme tokenization and @state harvesting.
 *
 * Slot grouping deliberately does NOT happen here: it runs in the resolver after L2 expansion,
 * because a `@for` inside a component is what produces the slotted children.
 */

function finalize(page: PageNode): void {
  const visit = (node: AnyNode): void => {
    if (!isContainer(node)) return

    // @state bodies were parsed into scratch holder nodes. Harvest their `key: value` lines into
    // the enclosing component's `states` map and drop the holders, so layout never sees them.
    if (node.type === 'component' && node.states) {
      const kept: DocNode[] = []
      for (const child of node.children) {
        if (child.type === 'component' && child.id.startsWith('state-') && node.states[child.name]) {
          const overrides: Attrs = {}
          for (const line of child.children) {
            if (line.type !== 'text') {
              throw new DesignMockdownError(
                `invalid line inside @state ${child.name}: "${line.type}"`,
                line.pos,
                '@state only accepts "key: value" lines',
              )
            }
            const m = /^([A-Za-z_][\w-]*)\s*:\s*(.+)$/.exec(line.content)
            if (!m) {
              throw new DesignMockdownError(`invalid state override: "${line.content}"`, line.pos, 'expected "key: value"')
            }
            overrides[m[1]] = coerceScalar(m[2].trim())
          }
          node.states[child.name] = overrides
          continue
        }
        kept.push(child)
      }
      node.children = kept
    }

    // @anim bodies were parsed into scratch holder nodes too. Harvest their `key: value` lines
    // into the enclosing component's `anims` map and drop the holders.
    if (node.type === 'component' && node.anims) {
      const kept: DocNode[] = []
      for (const child of node.children) {
        if (child.type === 'component' && child.id.startsWith('anim-') && node.anims[child.name]) {
          const overrides: Attrs = {}
          for (const line of child.children) {
            if (line.type !== 'text') {
              throw new DesignMockdownError(
                `invalid line inside @anim ${child.name}: "${line.type}"`,
                line.pos,
                '@anim only accepts "key: value" lines',
              )
            }
            const m = /^([A-Za-z_][\w-]*)\s*:\s*(.+)$/.exec(line.content)
            if (!m) {
              throw new DesignMockdownError(`invalid animation override: "${line.content}"`, line.pos, 'expected "key: value"')
            }
            overrides[m[1]] = coerceScalar(m[2].trim())
          }
          node.anims[child.name] = overrides
          continue
        }
        kept.push(child)
      }
      node.children = kept
    }

    if (node.type === 'component' && node.name === 'theme') {
      const tokens: Record<string, string> = {}
      for (const child of node.children) {
        if (child.type !== 'text') {
          throw new DesignMockdownError(
            `invalid line inside @theme: "${child.type}"`,
            child.pos,
            '@theme only accepts "key: value" lines',
          )
        }
        const m = /^([A-Za-z_][\w-]*)\s*:\s*(.+)$/.exec(child.content)
        if (!m) {
          throw new DesignMockdownError(
            `invalid theme token: "${child.content}"`,
            child.pos,
            'expected "key: value", e.g. "brand: #4F6EF7"',
          )
        }
        tokens[m[1]] = m[2].trim()
      }
      node.tokens = tokens
      node.children = []
    }

    for (const child of node.children) visit(child)
    for (const list of Object.values(node.slots)) for (const c of list) visit(c)
  }

  for (const child of page.children) visit(child)
  // @define templates live in page.defs, not in the body, so they need their own pass: a template
  // may contain @theme-style @state blocks that must be harvested before the template is cloned
  for (const def of Object.values(page.defs ?? {})) visit(def)
}

/**
 * Move children carrying `slot=xxx` into their parent's slot map.
 * Exported for the resolver, which runs it after L2 expansion.
 */
export function groupSlots(page: PageNode): void {
  const visit = (node: AnyNode): void => {
    if (!isContainer(node)) return
    const kept: DocNode[] = []
    for (const child of node.children) {
      if (child.type === 'component' && child.attrs.slot !== undefined) {
        const slotName = String(child.attrs.slot)
        delete child.attrs.slot
        ;(node.slots[slotName] ??= []).push(child)
      } else {
        kept.push(child)
      }
      visit(child)
    }
    node.children = kept
    for (const list of Object.values(node.slots)) for (const c of list) visit(c)
  }
  for (const child of page.children) visit(child)
}
