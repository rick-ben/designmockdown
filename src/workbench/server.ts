/**
 * Workbench HTTP server.
 *
 * The server owns the source of truth. The browser never holds an AST: it sends an edit, the server
 * re-parses and re-renders, and sends back the new pages plus their editable targets. That
 * asymmetry is deliberate - keeping a second copy of the tree in the browser is how the two drift
 * apart, and the drift shows up as "the canvas says one thing, the file says another".
 *
 * A failed parse is not a failed request. The edited source is still returned so the editor keeps
 * what the user typed; only the SVG is withheld, and the errors are reported with line and column.
 */

import { createServer, type Server } from 'node:http'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createCollab, COLLAB_PATH, type CollabServer } from '../collab/index.ts'
import { basename, dirname } from 'node:path'
import type { PageNode } from '../core/ast.ts'
import { DesignMockdownError } from '../core/errors.ts'
import { parseDocument } from '../core/parser.ts'
import { resolve } from '../core/resolver.ts'
import { renderSvg } from '../render/svg.ts'
import { clearAssetCache } from '../render/assets.ts'
import { buildTheme } from '../core/tokens.ts'
import { componentGroups, componentSummaries, registryVersion, type ComponentSummary } from '../components/registry.ts'
import { appDir, readAppAsset } from './app.ts'
import { clientScript } from './client.ts'
import { editorAssets } from './assets.ts'
import {
  applyLineEdits,
  deleteLines,
  extractDefine,
  idOnLine,
  insertLines,
  moveLine,
  removeAttrOnLine,
  setAttrOnLine,
  setContentOnLine,
  setIdOnLine,
  type LineEdit,
} from './source.ts'
import { allTargets, type EditableTarget } from './select.ts'
import { collectRects, type NodeRect } from './geometry.ts'

export interface WorkbenchOptions {
  /** Absolute path of the .dm file being edited */
  file: string
  port: number
  /** Theme override from the CLI */
  theme?: string
  /** Lock everything: no edits and no writes (used when embedding a design) */
  readonly?: boolean
  /** Whether saving to disk is offered; preview keeps edits in memory only */
  allowSave?: boolean
  /** Wire the collaboration socket; the room is this file, so two windows share one document */
  collab?: boolean
}

export interface EditRequest {
  lineEdits?: LineEdit[]
  insert?: { after: number; lines: string[]; indent: number }
  delete?: { from: number; to: number }
  move?: { from: number; to: number }
  /** A whole document, which is what the text editor sends */
  source?: string
  /**
   * Revision the client based a whole-document push on.
   *
   * Only checked for pushes: line edits are applied by the server against its own text, so they
   * cannot clobber a remote change. A stale push is rejected instead of overwritten.
   */
  base?: number
}

/** One page of the document, as the canvas needs it */
export interface PageView {
  id: string
  /** Stable navigation key (the trailing #id, or the title) */
  key: string
  name: string
  /** Line of the @page line, used by the editor to scroll to a page */
  line: number
  endLine: number
  /** Canvas position from @page; null means "lay it out automatically" */
  x: number | null
  y: number | null
  width: number
  height: number
  theme: string
  /** Null when this page failed to resolve or render */
  svg: string | null
  targets: EditableTarget[]
}

export interface EditResponse {
  ok: boolean
  source: string
  /** Monotonic revision of the server's document; clients base whole-document pushes on it */
  rev: number
  pages: PageView[]
  errors: { line: number; col: number; message: string; hint?: string }[]
  warnings: string[]
  /** First page, kept for clients written before multi-page documents existed */
  svg: string | null
  targets: EditableTarget[]
  canvas: { width: number; height: number }
  theme: string
  title: string
  /** Node the client should select after this edit; unset when the edit does not move the focus */
  selectNodeId?: string | null
}

/** Everything the client needs to draw the workbench for the first time */
export interface Bootstrap extends EditResponse {
  file: string
  name: string
  readonly: boolean
  /** Whether the save button should be offered at all */
  allowSave: boolean
  components: ComponentSummary[]
  /** Palette section titles, in display order */
  componentGroups: { category: string; label: string }[]
  /** `@define` templates in the file: the palette's "custom" section */
  defines: DefineSummary[]
  /** Present when the server was started with --collab: what the client needs to join the room */
  collab?: { path: string; room: string }
}

/** One user-defined component as the palette needs it */
export interface DefineSummary {
  name: string
  /** Line of the `@define` keyword */
  line: number
}

interface Built {
  source: string
  pages: PageView[]
  errors: EditResponse['errors']
  warnings: string[]
  /** Document title from front-matter `title:`, falling back to the file name */
  title: string
  /** `@define` templates found in the document */
  defines: DefineSummary[]
}

/** Parse a document and render every page, collecting errors instead of throwing */
function build(source: string, file: string, themeOverride?: string): Built {
  const errors: EditResponse['errors'] = []
  const warnings: string[] = []
  const pages: PageView[] = []

  let doc
  try {
    doc = parseDocument(source, file)
  } catch (e) {
    const err = toError(e)
    errors.push(err)
    return { source, pages, errors, warnings, title: basename(file), defines: [] }
  }

  const docTitle = doc.pages[0]?.meta.title?.trim() || basename(file)

  for (const page of doc.pages) {
    const key = page.key ?? page.title
    const x = page.x ?? null
    const y = page.y ?? null
    try {
      const result = resolve(page)
      const theme = themeOverride ? buildTheme(themeOverride, {}) : result.theme
      clearAssetCache()
      // Interactive and editable at once: the canvas needs node ids to select, and the preview
      // needs onclick hooks to walk the prototype. Neither does anything without a script to read them.
      const geom = new Map<string, NodeRect>()
      const svg = renderSvg(result.page, theme, result.canvas, {
        editMode: true,
        interactive: true,
        baseDir: dirname(file),
        onLayout: (root) => collectRects(root, 0, 0, geom),
      })
      pages.push({
        id: page.id,
        key,
        name: page.title,
        line: page.startLine ?? page.pos.line,
        endLine: page.endLine ?? page.pos.line,
        x,
        y,
        width: result.canvas.width,
        height: result.canvas.height,
        theme: theme.name,
        svg,
        targets: allTargets(result.page).map((t) => ({
          ...t,
          indent: indentOf(lineAt(source, t.line)),
          rect: geom.get(t.nodeId) ?? null,
        })),
      })
      // Prefix page warnings so a warning on a 5-page document says which page it belongs to
      warnings.push(...result.warnings.map((w) => `${page.title}: ${w}`))
    } catch (e) {
      // One broken page must not blank the whole canvas: keep the frame with its size and report
      // the error on that page's line.
      const err = toError(e, page)
      errors.push({ ...err, message: `${page.title}: ${err.message}`, line: page.startLine ?? err.line })
      pages.push({
        id: page.id,
        key,
        name: page.title,
        line: page.startLine ?? page.pos.line,
        endLine: page.endLine ?? page.pos.line,
        x,
        y,
        width: 375,
        height: 812,
        theme: themeOverride ?? 'light',
        svg: null,
        targets: [],
      })
    }
  }

  // Templates are document-level: the parser hoists each page's defs into doc.defs
  const defines: DefineSummary[] = Object.entries(doc.defs ?? {}).map(([name, holder]) => ({
    name,
    line: holder.pos.line,
  }))

  return { source, pages, errors, warnings, title: docTitle, defines }
}
/**
 * Component thumbnails for the palette.
 *
 * Rendering goes through the real renderer on a synthetic one-component page rather than through a
 * hand-drawn icon: a preview that disagrees with the canvas is worse than no preview, and the
 * renderer is deterministic, so the result can be cached for the life of the process.
 */
const THUMB_CACHE = new Map<string, string>()

const THUMB_FRONT_MATTER = '---\nwidth: 288\nheight: 132\n'

function renderThumb(body: string[], themeName: string, defs = ''): string | null {
  // The registry version is part of the key: a plugin can replace a built-in name, and a thumbnail
  // rendered before that registration would otherwise be served for the rest of the process
  const key = `${registryVersion()}::${themeName}::${defs}::${body.join('|')}`
  const cached = THUMB_CACHE.get(key)
  if (cached !== undefined) return cached
  const lines = [`${THUMB_FRONT_MATTER}theme: ${themeName}`, '---', defs, '@page thumb', ...body.map((l) => '  ' + l)]
  let svg: string
  try {
    const doc = parseDocument(lines.join('\n'), 'thumb.dm')
    const page = doc.pages[0]
    if (!page) return null
    const result = resolve(page)
    clearAssetCache()
    svg = renderSvg(result.page, result.theme, result.canvas, {
      editMode: false,
      interactive: false,
      // White panels on a white page are invisible; a tinted plate is what a real page does
      pageBg: result.theme.tokens['surface-2'],
    })
  } catch {
    // A component that needs data the palette cannot invent simply has no preview
    return null
  }
  THUMB_CACHE.set(key, svg)
  return svg
}

/** Preview of a built-in component, using the same sample text the palette inserts */
export function componentThumb(name: string, themeName = 'light'): string | null {
  const summary = componentSummaries().find((s) => s.name === name)
  if (!summary) return null
  if (summary.preview) return renderThumb(summary.preview, themeName)
  const label = summary.sample ? ` ${summary.sample}` : ''
  return renderThumb([`@${name}${label}`], themeName)
}

/** The `@define` blocks of a document, verbatim, so a custom-component preview can compile them */
export function defineBlocks(source: string): string {
  const lines = source.split(/\r?\n/)
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!/^@define\s/.test(lines[i])) continue
    let j = i + 1
    while (j < lines.length && (lines[j].trim() === '' || /^[ \t]/.test(lines[j]))) j++
    out.push(lines.slice(i, j).join('\n'))
    i = j - 1
  }
  return out.join('\n\n')
}

/** Preview of a user-defined component; its template is compiled together with the thumb page */
export function defineThumb(source: string, name: string, themeName = 'light'): string | null {
  const blocks = defineBlocks(source)
  if (!blocks.includes('@define ' + name)) return null
  return renderThumb([`@${name}`], themeName, blocks)
}

function toError(e: unknown, page?: PageNode): EditResponse['errors'][number] {
  if (e instanceof DesignMockdownError) {
    return { line: e.pos?.line ?? page?.startLine ?? 1, col: e.pos?.col ?? 1, message: e.message, hint: e.hint }
  }
  return { line: page?.startLine ?? 1, col: 1, message: String(e) }
}

/** Apply an edit request to a source string. Pure: no I/O, no parsing. */
export function applyEdit(source: string, edit: EditRequest): string {
  if (edit.source !== undefined) return edit.source
  let out = source
  if (edit.lineEdits?.length) out = applyLineEdits(out, edit.lineEdits)
  if (edit.insert) out = insertLines(out, edit.insert.after, edit.insert.lines, edit.insert.indent)
  if (edit.delete) out = deleteLines(out, edit.delete.from, edit.delete.to)
  if (edit.move) out = moveLine(out, edit.move.from, edit.move.to)
  return out
}
/**
 * High-level canvas operation.
 *
 * The browser knows a node's line but not how to rewrite that line (attribute blocks have
 * escaping, separators and duplicate-key rules), so it sends the intent and the server does the
 * text surgery with the same helpers the editor uses.
 */
export type CanvasOp =
  | { type: 'attr'; line: number; key: string; value: string | null }
  /** Several attributes on one line at once: a resize writes w and h together, one re-render */
  | { type: 'attrs'; line: number; set: Record<string, string | null> }
  | { type: 'content'; line: number; content: string }
  /** Reorder inside a parent: [from, end] is the moved block (a subtree, not a single line) */
  | { type: 'move'; from: number; end?: number; to: number }
  | { type: 'page-move'; line: number; x: number; y: number }
  | { type: 'page-add'; title: string; x: number; y: number }
  | { type: 'page-rename'; line: number; name: string }
  | { type: 'page-delete'; from: number; to: number }
  /** Insert new component lines after `after`, indented by `indent` spaces (0-based line) */
  | { type: 'insert'; after: number; lines: string[]; indent: number }
  /**
   * Lift a source range into a `@define` template and leave `@name` where it was.
   *
   * One op rather than delete + insert + insert: the three steps have to agree on line numbers
   * that only hold before the first splice, and a half-applied conversion leaves the file broken.
   */
  | { type: 'define'; from: number; to: number; name: string }
  /**
   * Turn a table into a chart: name the table if it has no name yet, then insert a chart that
   * references it. The table stays put - it is the data source, so editing it must change the
   * picture, which is the whole point of the binding.
   */
  | { type: 'chart'; line: number; endLine: number; indent: number; kind: 'line' | 'bar' | 'pie' }

/** The current text of a 1-based line, without its line ending */
function lineAt(source: string, line: number): string {
  return source.split(/\r?\n/)[line - 1] ?? ''
}

/**
 * Leading spaces on a line.
 *
 * The AST deliberately does not store indentation (the parser only uses it to build the tree),
 * but inserting a child means knowing how deep its parent sits, so the server reads it back out
 * of the text it already has.
 */
function indentOf(text: string): number {
  return (text.match(/^[ \t]*/) ?? [''])[0].length
}

export function applyOp(source: string, op: CanvasOp): string {
  switch (op.type) {
    case 'attr': {
      const text =
        op.value === null
          ? removeAttrOnLine(lineAt(source, op.line), op.key)
          : setAttrOnLine(lineAt(source, op.line), op.key, op.value)
      return applyLineEdits(source, [{ line: op.line, text }])
    }
    case 'attrs': {
      let text = lineAt(source, op.line)
      for (const [key, value] of Object.entries(op.set)) {
        text = value === null ? removeAttrOnLine(text, key) : setAttrOnLine(text, key, value)
      }
      return applyLineEdits(source, [{ line: op.line, text }])
    }
    case 'content':
      return applyLineEdits(source, [{ line: op.line, text: setContentOnLine(lineAt(source, op.line), op.content) }])
    case 'move':
      return moveLine(source, op.from, op.to, op.end ?? op.from)
    case 'page-move': {
      const line = lineAt(source, op.line)
      const withX = setAttrOnLine(line, 'x', Math.round(op.x))
      return applyLineEdits(source, [{ line: op.line, text: setAttrOnLine(withX, 'y', Math.round(op.y)) }])
    }
    case 'page-add': {
      const clean = source.replace(/\s*$/, '')
      return `${clean}\n\n@page ${op.title} {x=${Math.round(op.x)}, y=${Math.round(op.y)}}\n`
    }
    case 'page-rename':
      return applyLineEdits(source, [{ line: op.line, text: setContentOnLine(lineAt(source, op.line), op.name) }])
    case 'page-delete': {
      // A page's endLine can point at the virtual line after a trailing newline (the parser counts
      // it as a line). deleteLines addresses real lines only, so clamp to the last real one.
      const last = lineCount(source)
      return deleteLines(source, op.from, Math.min(op.to, last))
    }
    case 'insert':
      return insertLines(source, op.after, op.lines, op.indent)
    case 'define':
      return extractDefine(source, op.from, op.to, op.name)
    case 'chart': {
      const tableLine = lineAt(source, op.line)
      const id = idOnLine(tableLine) ?? freeId(source, 'table')
      const named = setIdOnLine(tableLine, id)
      // Name first, then insert: inserting below the table cannot move the line that was edited
      const withName = applyLineEdits(source, [{ line: op.line, text: named }])
      return insertLines(withName, op.endLine, [`@chart-${op.kind} {from=#${id}}`], op.indent)
    }
  }
}

/**
 * The node whose own line is `line`, across every page.
 *
 * Ops speak in line numbers (they rewrite text), the client speaks in node ids (it follows
 * selection), so the response translates one into the other instead of leaving the client to guess.
 */
function nodeAtLine(pages: PageView[], line: number): string | null {
  for (const page of pages) {
    const hit = page.targets.find((t) => t.line === line)
    if (hit) return hit.nodeId
  }
  return null
}

/**
 * A name not used anywhere in the document yet: `table1`, `table2`, ...
 *
 * Scans the text rather than the AST because an op works on source only, and because ids are
 * written in two spellings (`#id` and `id=`), both of them visible right there on the lines.
 */
function freeId(source: string, base: string): string {
  const used = new Set<string>()
  for (const m of source.matchAll(/(?:^|\s)#([a-zA-Z_][a-zA-Z0-9_-]*)/g)) used.add(m[1])
  for (const m of source.matchAll(/[{,]\s*id\s*=\s*([a-zA-Z_][a-zA-Z0-9_-]*)/g)) used.add(m[1])
  let n = 1
  while (used.has(`${base}${n}`)) n++
  return `${base}${n}`
}

/** Number of real lines: a trailing newline does not create an extra line */
function lineCount(source: string): number {
  const lines = source.split(/\r?\n/)
  if (source.endsWith('\n') || source.endsWith('\r')) lines.pop()
  return Math.max(1, lines.length)
}

/** Read the request body as JSON */
function readBody(req: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      // A design file is small; anything past this is a mistake, not a document
      if (data.length > 4_000_000) reject(new Error('request body too large'))
    })
    req.on('end', () => resolvePromise(data))
    req.on('error', reject)
  })
}

function json(res: import('node:http').ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(text)
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
}

/**
 * Create the workbench server. The caller is responsible for `listen`.
 *
 * The current source lives in a closure so every endpoint sees the same document, and so a save
 * writes exactly what the last successful edit produced.
 */
export function createWorkbench(opts: WorkbenchOptions): { server: Server; bootstrap: () => Bootstrap } {
  const abs = opts.file
  const readonly = opts.readonly === true
  const allowSave = !readonly && opts.allowSave !== false
  let current = existsSync(abs) ? readFileSync(abs, 'utf8') : ''
  // Every successful edit bumps this. A whole-document push carries the revision it was based on, so
  // a tab that missed a remote change is told to reload instead of overwriting it.
  let rev = 0
  // The room is the file itself: two windows on the same file must share one document. Hashed
  // because a room name is whitelisted to [A-Za-z0-9_-], which an absolute path is not.
  const collabRoom = createHash('sha1').update(abs).digest('hex').slice(0, 12)
  // Assigned once the http server exists (WebSocket needs its upgrade event)
  let collaboration: CollabServer | undefined

  const bootstrap = (): Bootstrap => {
    const built = build(current, abs, opts.theme)
    const first = built.pages[0]
    return {
      ok: built.errors.length === 0,
      file: abs,
      name: basename(abs),
      source: built.source,
      pages: built.pages,
      errors: built.errors,
      warnings: built.warnings,
      svg: first?.svg ?? null,
      targets: first?.targets ?? [],
      canvas: { width: first?.width ?? 375, height: first?.height ?? 812 },
      theme: first?.theme ?? (opts.theme ?? 'light'),
      title: built.title,
      readonly,
      allowSave,
      components: componentSummaries(),
      componentGroups: componentGroups(),
      defines: built.defines,
      rev,
      collab: collaboration ? { path: COLLAB_PATH, room: collabRoom } : undefined,
    }
  }

  /** Apply an operation to the current source and answer with the rebuilt document */
  const respondBuilt = (
    res: import('node:http').ServerResponse,
    apply: (source: string) => string,
    focusLine?: number,
  ): void => {
    let next: string
    try {
      next = apply(current)
    } catch (e) {
      // A bad line number or an unbalanced block is a client bug: report it and change nothing
      json(res, 400, { ok: false, error: String(e) })
      return
    }
    // An operation the server does not know (a newer client against an older server) returns
    // undefined. Assigning that would wipe the whole document, so refuse instead.
    if (typeof next !== 'string') {
      json(res, 400, { ok: false, error: 'unknown operation' })
      return
    }
    current = next
    rev++
    // The canvas edit is authoritative: publish it to the room so a tab still holding the old text
    // cannot push it back over this one
    collaboration?.apply(collabRoom, current)
    const built = build(current, abs, opts.theme)
    const first = built.pages[0]
    json(res, 200, {
      ok: built.errors.length === 0,
      ...built,
      svg: first?.svg ?? null,
      rev,
      targets: first?.targets ?? [],
      canvas: { width: first?.width ?? 375, height: first?.height ?? 812 },
      theme: first?.theme ?? (opts.theme ?? 'light'),
      title: built.title,
      // The client asked for this, not the other way round: an op that names a table changes its
      // node id, which would silently drop the selection right after the user clicked a button
      selectNodeId: focusLine === undefined ? undefined : nodeAtLine(built.pages, focusLine),
    })
  }

  const server = createServer((req, res) => {
    const url = req.url ?? '/'
    const path = decodeURIComponent(url.split('?')[0])

    if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
      // The canvas app is the shell. The old single-page shell stays as a fallback so the server is
      // still usable before `npm run build` has produced dist/app.
      const html = readAppAsset('index.html')
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(html?.body ?? legacyShell())
      return
    }

    if (req.method === 'GET' && path === '/workbench.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(clientScript())
      return
    }

    // CodeMirror is served straight out of node_modules, the same way bootstrap-icons is inlined:
    // read the file, hand it to the browser, no bundler and no second copy in the repo.
    if (req.method === 'GET' && path.startsWith('/vendor/')) {
      const asset = editorAssets().find((a) => a.path === path)
      if (asset) {
        res.writeHead(200, { 'Content-Type': asset.contentType + '; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(asset.body)
        return
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('editor asset not found - is codemirror installed?')
      return
    }

    if (req.method === 'GET' && path === '/api/bootstrap') {
      json(res, 200, bootstrap())
      return
    }

    if (req.method === 'GET' && path === '/api/components') {
      json(res, 200, { components: componentSummaries(), groups: componentGroups() })
      return
    }

    // Palette previews. `define` is set for user-defined components, whose template lives in the
    // current document; built-ins are named by `name` alone. Both answer with a standalone SVG,
    // because that is what an <img> can show without any script.
    if (req.method === 'GET' && path === '/api/thumb') {
      const query = new URLSearchParams(url.split('?')[1] ?? '')
      const name = query.get('name') ?? ''
      const theme = query.get('theme') ?? opts.theme ?? 'light'
      const svg = query.get('define') ? defineThumb(current, name, theme) : componentThumb(name, theme)
      if (!svg) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end('no preview for this component')
        return
      }
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(svg)
      return
    }

    if (req.method === 'POST' && path === '/api/op') {
      if (readonly) {
        json(res, 403, { ok: false, error: 'this preview is read-only' })
        return
      }
      readBody(req)
        .then((raw) => {
          let op: CanvasOp
          try {
            op = JSON.parse(raw) as CanvasOp
          } catch {
            json(res, 400, { ok: false, error: 'request body is not valid JSON' })
            return
          }
          // A chart op lands below the table: select the new chart so the user sees the result
          respondBuilt(res, (source) => applyOp(source, op), op.type === 'chart' ? op.endLine + 1 : undefined)
        })
        .catch((e) => json(res, 400, { ok: false, error: String(e) }))
      return
    }

    if (req.method === 'POST' && path === '/api/edit') {
      if (readonly) {
        json(res, 403, { ok: false, error: 'this preview is read-only' })
        return
      }
      readBody(req)
        .then((raw) => {
          let edit: EditRequest
          try {
            edit = JSON.parse(raw) as EditRequest
          } catch {
            json(res, 400, { ok: false, error: 'request body is not valid JSON' })
            return
          }
          // A whole-document push from the source editor is the only shape that can silently
          // clobber a remote change; line edits are applied against the server's own text.
          // Reject it when the tab is behind, and hand back the current text so it can reload.
          if (typeof edit.source === 'string' && typeof edit.base === 'number' && edit.base !== rev) {
            json(res, 409, { ok: false, error: 'stale', rev, source: current })
            return
          }
          respondBuilt(res, (source) => applyEdit(source, edit))
        })
        .catch((e) => json(res, 400, { ok: false, error: String(e) }))
      return
    }

    if (req.method === 'POST' && path === '/api/save') {
      // Refuse to write a document that does not parse: a broken file on disk is worse than an
      // unsaved edit, because the user may not notice until the next open.
      if (!allowSave) {
        json(res, 403, { ok: false, error: 'this view does not write to disk' })
        return
      }
      const built = build(current, abs, opts.theme)
      if (built.errors.length > 0) {
        json(res, 409, { ok: false, errors: built.errors })
        return
      }
      try {
        writeFileSync(abs, current, 'utf8')
        json(res, 200, { ok: true, saved: basename(abs) })
      } catch (e) {
        json(res, 500, { ok: false, error: String(e) })
      }
      return
    }

    // Static app assets (Vite output lives in dist/app). Anything under the app directory is fair
    // game; the path resolver refuses traversal, so this never becomes a file reader.
    if (req.method === 'GET') {
      const asset = readAppAsset(path.replace(/^\//, ''))
      if (asset) {
        res.writeHead(200, { 'Content-Type': CONTENT_TYPES[extOf(asset.path)] ?? 'application/octet-stream' })
        res.end(asset.body)
        return
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found')
  })

  // Attach collaboration last: it needs the server's upgrade event, and the room must be seeded with
  // the file's current source instead of an empty string
  if (opts.collab) collaboration = createCollab(server, { initialText: () => current })

  // Expose the app directory for the CLI banner; appDir() is also used by tests
  void appDir()

  return { server, bootstrap }
}

function extOf(file: string): string {
  const i = file.lastIndexOf('.')
  return i < 0 ? '' : file.slice(i).toLowerCase()
}

/**
 * The pre-React shell, kept only as a fallback when dist/app has not been built yet.
 * It renders the first page so `designmockdown workbench` never shows a blank screen.
 */
function legacyShell(): string {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/><title>DesignMockdown 工作台</title>
<style>body{margin:0;font:14px -apple-system,"PingFang SC",sans-serif;background:#ECEFF4;color:#1A1D24}
.wrap{max-width:720px;margin:80px auto;padding:28px;background:#FFF;border-radius:12px;box-shadow:0 10px 40px rgba(15,23,42,.12)}
h1{font-size:16px;margin:0 0 8px}p{color:#5B6472;line-height:1.7;margin:6px 0}code{background:#F4F6FA;padding:2px 6px;border-radius:4px}</style>
</head><body><div class="wrap"><h1>画布应用尚未构建</h1>
<p>运行 <code>npm run app:build</code> 生成 <code>dist/app</code>，然后刷新本页。</p>
<p>API 已可用：<code>GET /api/bootstrap</code> 返回多页文档。</p></div></body></html>`
}