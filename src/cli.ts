#!/usr/bin/env node
/**
 * DesignMockdown CLI。
 *
 *   designmockdown check    <file.dm>          Validate and report errors/warnings
 *   designmockdown export   <file.dm> [-o out] Export SVG / HTML
 *   designmockdown preview  <file.dm> [--port] Local preview server
 *   designmockdown schema                       Export the component schema (for LLMs)
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs'
import { resolve as pathResolve, dirname, basename, extname, join as pathJoin } from 'node:path'
import { spawn } from 'node:child_process'
import { parseDocument } from './core/parser.ts'
import type { DocumentNode, PageNode } from './core/ast.ts'
import { resolve } from './core/resolver.ts'
import { renderSvg } from './render/svg.ts'
import { renderDocumentHtml, type DocumentPage } from './render/document-html.ts'
import { renderDomPage } from './render/dom.ts'
import { emitReact } from './render/react.ts'
import { rasterize, NoConverterError } from './export/raster.ts'
import { exportDomPages, exportReactPages } from './export/pages.ts'
import { pickBackend, isRasterFlag } from './render/backends.ts'
import { createPlayground, PLAYGROUND_EXAMPLES } from './playground/index.ts'
import { clearAssetCache } from './render/assets.ts'
import { DesignMockdownError } from './core/errors.ts'
import { errorToDiagnostic, type Diagnostic } from './core/diagnostics.ts'
import { formatSource } from './core/format.ts'
import { documentToIr, pageToIr, type IrPage } from './output/ir.ts'
import { buildSchema, schemaMarkdown } from './output/schema.ts'
import { REFERENCE_PATH, SKILL_REFERENCE_PATH, renderReference, renderSkillReference } from './output/docs.ts'
import { defaultSkillsDir, installSkill, skillDir } from './skill/install.ts'
import { packageRootOf } from './paths.ts'
import { PRESET_THEMES, type Theme } from './core/tokens.ts'
import { createWorkbench } from './workbench/server.ts'
import { hasEditor } from './workbench/assets.ts'
import { serveStdio } from './lsp/server.ts'
import { loadConfig } from './components/config.ts'
import { loadPlugins } from './components/plugin.ts'

const USAGE = `DesignMockdown - text as a UI design language

Usage:
  designmockdown check    <file|dir>...         Validate; --json for machine-readable output
  designmockdown fmt      <file|dir>...         Format in place; --check reports instead of writing
  designmockdown ir       <file.dm> [-o out]    Export the layout IR as JSON
  designmockdown render   <file.dm> [-o out]    Export SVG (default) or HTML (--html)
  designmockdown export   Alias of render
  designmockdown preview  <file.dm> [--port N]  Start a local preview server
  designmockdown workbench <file.dm> [--port N]
                                                Start the design workbench (canvas + source editor)
  designmockdown playground [file.dm] [--port N]
                                                Type-and-see playground; no file is ever written
  designmockdown build    <dir> [-o out/] [--html|--dom|--react]
                                                Batch-export every .dm in a directory
  designmockdown schema   [--format json|markdown]
                                                Export the component schema (JSON by default, for LLMs)
  designmockdown docs     [--check]
                                                Regenerate docs/reference.md and the skill reference
  designmockdown skill    [install] [--project|--dir <path>] [--link]
                                                Print the bundled skill path, or install it for an agent
  designmockdown lsp
                                                Language server on stdio (diagnostics + completion)

Alias:
  dmd <command> ...                            The same binary, three letters shorter

Options:
  -o, --output <path>   Output file path (a directory when a multi-page file has several pages)
      --theme <name>    Override the theme (${Object.keys(PRESET_THEMES).join(' / ')})
      --html            Export interactive HTML instead of plain SVG
      --dom             Export semantic HTML + flexbox (inspectable, not pixel-identical to SVG)
      --react           Export a .tsx module (inline styles, not pixel-identical to SVG)
                        --dom / --react write one page module per page plus an index when the file has
                        more than one @page
      --state <name>    Render an interaction state declared with @state (e.g. hover)
      --page <name>     Pick one page by name, key or 1-based index
      --json            Machine-readable output (check)
      --quiet           Only the exit code (check)
      --max-warnings <n>  Exit 1 when there are more warnings than n (check)
      --check           Report instead of writing (fmt, docs)
      --format <name>   Output format (schema: json / markdown)
      --components <p>  Load a component plugin: a path, a glob, or a package name (repeatable)
      --no-config       Ignore designmockdown.config.* found above the working directory
      --collab          Enable live collaboration (presence + document sync) in preview
      --png             Export PNG (needs rsvg-convert / inkscape / magick / cairosvg on PATH)
      --pdf             Export PDF (needs rsvg-convert / inkscape / cairosvg on PATH)
      --port <n>        Preview port (default 5173); workbench 5879; playground 5880
      --no-open         Do not open the browser automatically
      --project         Install into .lingxi/skills of the current directory (skill)
      --dir <path>      Install into an explicit skills directory (skill)
      --link            Link instead of copy, so edits in the repo take effect (skill)
  -v, --version         Print the version
  -h, --help            Show this help
`

/**
 * The version npm installed.
 *
 * Read from the package root instead of a literal: `src/cli.ts` and `dist/lib/cli.js` are the same
 * command, and a hardcoded string drifts the first time someone bumps the version.
 */
function packageVersion(): string {
  const file = pathJoin(packageRootOf(import.meta.url), 'package.json')
  return (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version
}

function fail(msg: string, hint?: string, exitCode = 1): never {
  process.stderr.write(`\n✗ ${msg}\n`)
  if (hint) process.stderr.write(`  → ${hint}\n`)
  process.stderr.write('\n')
  process.exit(exitCode)
}

function readSource(file: string): string {
  if (!existsSync(file)) fail(`file not found: ${file}`, 'check that the path is correct')
  return readFileSync(file, 'utf8')
}

interface Args {
  cmd: string
  file?: string
  files: string[]
  opts: Record<string, string | boolean>
  /** `--components` values, in the order they were given */
  components: string[]
  /** `--no-config`: skip the designmockdown.config.* lookup */
  noConfig: boolean
}

function parseArgs(argv: string[]): Args {
  // A leading -h/--help must not be mistaken for a command name: `designmockdown --help` used to fall
  // through to "unknown command" because the first argv slot is read as the command
  const [first = 'help', ...rest] = argv
  const cmd = first === '-h' || first === '--help' ? 'help' : first
  const opts: Record<string, string | boolean> = {}
  const files: string[] = []
  const components: string[] = []
  let noConfig = false
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]
    if (a === '-o' || a === '--output') {
      opts.output = rest[++i] ?? ''
    } else if (a === '--components') {
      const value = rest[++i]
      if (value) components.push(value)
    } else if (a === '--no-config') {
      noConfig = true
    } else if (
      a === '--theme' ||
      a === '--port' ||
      a === '--state' ||
      a === '--page' ||
      a === '--format' ||
      a === '--dir' ||
      a === '--max-warnings'
    ) {
      opts[a.slice(2)] = rest[++i] ?? ''
    } else if (
      a === '--html' ||
      a === '--dom' ||
      a === '--react' ||
      a === '--collab' ||
      a === '--png' ||
      a === '--pdf' ||
      a === '--json' ||
      a === '--quiet' ||
      a === '--check' ||
      a === '--no-open' ||
      a === '--project' ||
      a === '--link' ||
      a === '--version' ||
      a === '--help'
    ) {
      opts[a.slice(2)] = true
    } else if (a.startsWith('--') && a.includes('=')) {
      // `--format=markdown` is what people type; splitting on the first = keeps values that
      // contain = themselves (a regex, a URL) intact
      const eq = a.indexOf('=')
      // `--components=x` and `--components x` must land in the same place
      if (a.slice(2, eq) === 'components') components.push(a.slice(eq + 1))
      else opts[a.slice(2, eq)] = a.slice(eq + 1)
    } else if (a === '-h') {
      opts.help = true
    } else if (a === '-v') {
      opts.version = true
    } else if (!a.startsWith('-')) {
      files.push(a)
    }
  }
  // `file` stays first for the single-file commands; check / fmt read the whole list
  const file = files[0]
  return { cmd, file, files, opts, components, noConfig }
}

interface RenderedPage {
  key: string
  title: string
  /** Canvas position from @page; undefined means auto-layout */
  x?: number
  y?: number
  /** The resolved page (expansion applied), which is what the other backends consume */
  node: PageNode
  canvas: { width: number; height: number }
  theme: Theme
  svg: string
  warnings: string[]
}

/**
 * Parse a document and render every page.
 *
 * key / x / y are read before resolve(): resolve rewrites the tree during expansion, and the
 * canvas position is a parser fact that must survive that rewrite.
 */
function parseAndRender(
  file: string,
  source: string,
  themeOverride?: string,
  interactive = false,
  state?: string,
): { doc: DocumentNode; pages: RenderedPage[] } {
  const doc = parseDocument(source, basename(file))
  const baseDir = dirname(pathResolve(file))
  const pages = doc.pages.map((page) => {
    const key = page.key ?? page.title
    const x = page.x
    const y = page.y
    const result = resolve(page, { state })
    const theme = themeOverride
      ? { ...result.theme, name: themeOverride, tokens: { ...PRESET_THEMES[themeOverride] ?? result.theme.tokens } }
      : result.theme
    // interactive must reach renderSvg, not just the HTML shell: the runtime script looks for
    // data-mk-onclick hooks that only the SVG renderer emits
    const svg = renderSvg(result.page, theme, result.canvas, { withTitle: true, interactive, baseDir })
    return { key, title: page.title, x, y, node: result.page, canvas: result.canvas, theme, svg, warnings: result.warnings }
  })
  return { doc, pages }
}

/** Select a page by 1-based index, key or title */
function pickPage(pages: RenderedPage[], name: string): RenderedPage | undefined {
  const n = Number(name)
  if (Number.isInteger(n) && n >= 1 && n <= pages.length) return pages[n - 1]
  return pages.find((p) => p.key === name || p.title === name)
}

function toDocumentPage(p: RenderedPage): DocumentPage {
  return { key: p.key, title: p.title, x: p.x, y: p.y, width: p.canvas.width, height: p.canvas.height, svg: p.svg }
}

/** A page key safe to use in a filename */
function safeName(key: string): string {
  return key.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'page'
}


interface CheckPageResult {
  title: string
  line: number
  canvas: string
  theme: string
  nodes: number
  warnings: string[]
  diagnostics: Diagnostic[]
}

interface CheckFileResult {
  file: string
  ok: boolean
  pages: CheckPageResult[]
  /** File-level diagnostics: parse failures and pages that failed to resolve */
  diagnostics: Diagnostic[]
}

/** Directories that never hold hand-written design files */
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.run'])

/**
 * Expand a file or directory argument into the .dm files it names.
 *
 * Recursive on purpose: `designmockdown check examples/` should cover `examples/recipe/` too, and a
 * silently-partial check is worse than a slow one - it reports OK for the files it never read.
 */
function collectDmFiles(target: string): string[] {
  if (!existsSync(target)) fail(`file not found: ${target}`, 'check that the path is correct')
  const info = statSync(target)
  if (info.isFile()) return [target]
  const out: string[] = []
  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
      const full = pathResolve(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.dm')) out.push(full)
    }
  }
  walk(target)
  return out
}

/**
 * Validate one file without throwing.
 *
 * A page that fails to resolve must not hide the pages after it: the whole point of `check` is to
 * hand an editor or an LLM the complete list of things to fix, not the first one.
 */
function checkFile(file: string): CheckFileResult {
  const source = readFileSync(file, 'utf8')
  let doc: DocumentNode
  try {
    doc = parseDocument(source, basename(file))
  } catch (e) {
    if (!(e instanceof DesignMockdownError)) throw e
    return { file, ok: false, pages: [], diagnostics: [errorToDiagnostic(e)] }
  }
  const pages: CheckPageResult[] = []
  const diagnostics: Diagnostic[] = []
  for (const page of doc.pages) {
    try {
      const result = resolve(page)
      pages.push({
        title: page.title,
        line: page.startLine ?? 1,
        canvas: `${result.canvas.width} x ${result.canvas.height} (${page.meta.canvas ?? 'custom'})`,
        theme: result.theme.name,
        nodes: countNodes(page),
        warnings: result.warnings,
        diagnostics: result.diagnostics,
      })
    } catch (e) {
      if (!(e instanceof DesignMockdownError)) throw e
      diagnostics.push(errorToDiagnostic(e, page.title))
    }
  }
  return { file, ok: diagnostics.length === 0, pages, diagnostics }
}

function printCheckResult(result: CheckFileResult, quiet: boolean): void {
  if (quiet) return
  const name = basename(result.file)
  if (!result.ok) {
    for (const d of result.diagnostics) {
      const where = d.pos ? ` (line ${d.pos.line})` : ''
      process.stderr.write(`\n✗ ${name}${d.page ? ` [${d.page}]` : ''}: ${d.message}${where}\n`)
      if (d.hint) process.stderr.write(`  → ${d.hint}\n`)
    }
    return
  }
  process.stdout.write(`\nOK ${name} parsed (${result.pages.length} page${result.pages.length === 1 ? '' : 's'})\n`)
  let totalWarnings = 0
  for (const page of result.pages) {
    totalWarnings += page.warnings.length
    process.stdout.write(`  Page: ${page.title}  (line ${page.line})\n`)
    process.stdout.write(`    Canvas: ${page.canvas}\n`)
    process.stdout.write(`    Theme: ${page.theme}\n`)
    process.stdout.write(`    Nodes: ${page.nodes}\n`)
    for (const w of page.warnings) process.stdout.write(`    WARN ${w}\n`)
  }
  process.stdout.write(`  Warnings: ${totalWarnings}\n`)
}

function cmdCheck(targets: string[], opts: Record<string, string | boolean>): void {
  if (targets.length === 0) fail('check needs a .dm file or directory', 'designmockdown check login.dm', 2)
  const files = [...new Set(targets.flatMap((t) => collectDmFiles(t)).map((f) => pathResolve(f)))]
  if (files.length === 0) fail(`no .dm files in ${targets.join(', ')}`, 'point check at a file or a directory', 2)

  const results = files.map(checkFile)
  const warnings = results.reduce((n, r) => n + r.pages.reduce((m, p) => m + p.warnings.length, 0), 0)
  const errors = results.reduce((n, r) => n + r.diagnostics.length, 0)
  const quiet = opts.quiet === true
  const asJson = opts.json === true

  if (asJson) {
    const payload = {
      ok: errors === 0,
      files: results.map((r) => ({
        file: r.file,
        ok: r.ok,
        pages: r.pages,
        diagnostics: r.diagnostics,
      })),
      summary: { files: results.length, pages: results.reduce((n, r) => n + r.pages.length, 0), errors, warnings },
    }
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`)
  } else {
    for (const result of results) printCheckResult(result, quiet)
    if (!quiet) {
      if (results.length > 1) process.stdout.write(`  Checked ${results.length} files - ${errors} error(s), ${warnings} warning(s)\n`)
      process.stdout.write('\n')
    }
  }

  if (errors > 0) process.exitCode = 1
  // --max-warnings turns "the design is technically valid but suspicious" into a failing gate
  const max = typeof opts['max-warnings'] === 'string' ? Number(opts['max-warnings']) : NaN
  if (Number.isFinite(max) && warnings > max) process.exitCode = 1
}

function countNodes(page: PageNode): number {
  let n = 0
  const visit = (node: { children?: unknown[]; slots?: Record<string, unknown[]> }): void => {
    n++
    for (const c of node.children ?? []) visit(c as never)
    for (const list of Object.values(node.slots ?? {})) for (const c of list) visit(c as never)
  }
  visit(page as never)
  return n
}

function cmdExport(file: string, opts: Record<string, string | boolean>): void {
  const source = readSource(file)
  const themeOverride = typeof opts.theme === 'string' ? opts.theme : undefined
  const state = typeof opts.state === 'string' && opts.state ? opts.state : undefined
  const { doc, pages } = parseAndRender(file, source, themeOverride, false, state)
  const pageName = typeof opts.page === 'string' && opts.page ? opts.page : undefined
  const chosen = pageName ? pickPage(pages, pageName) : undefined
  if (pageName && !chosen) {
    fail(`no page named "${pageName}"`, `pages: ${pages.map((p) => p.key).join(', ')}`)
  }

  // The flag set picks one backend from the registry; --png / --pdf are raster post-steps over
  // the SVG output, not backends (see src/export/raster.ts)
  const backend = pickBackend(opts)
  const raster = isRasterFlag(opts)
  const asDom = backend.name === 'dom'
  const asReact = backend.name === 'react'
  const asHtml = backend.name === 'html' || asDom
  const ext = raster ?? backend.ext
  const base = basename(file, extname(file))
  const outPath =
    typeof opts.output === 'string' && opts.output
      ? pathResolve(opts.output)
      : pathResolve(dirname(file), `${base}.${ext}`)
  const targets = chosen ? [chosen] : pages
  const multi = targets.length > 1
  const warnings = targets.reduce((n, p) => n + p.warnings.length, 0)

  // --dom and --react emit one module per page; a multi-page file becomes a directory of pages
  // plus an index (see src/export/pages.ts). Single-page files keep the old single-file output.

  if (raster) {
    // Rasterising needs a converter on PATH. A missing one is a hard error with the install
    // command, not a silent empty file the user finds out about later.
    if (multi && typeof opts.output === 'string' && opts.output && extname(outPath) !== '') {
      fail('with multiple pages -o must be a directory', 'add --page <name> to export a single file')
    }
    const outDir = multi ? outPath : dirname(outPath)
    mkdirSync(outDir, { recursive: true })
    for (let i = 0; i < targets.length; i++) {
      const page = targets[i]
      const target = multi ? pathResolve(outDir, `${base}-${i + 1}-${safeName(page.key)}.${ext}`) : outPath
      try {
        rasterize(page.svg, raster, target)
      } catch (e) {
        if (e instanceof NoConverterError) {
          process.stderr.write(`\nERROR ${e.message}\n`)
          process.exitCode = 1
          return
        }
        throw e
      }
      process.stdout.write(`\nOK exported ${target}\n`)
      process.stdout.write(`  ${page.title}: ${page.canvas.width} x ${page.canvas.height} - theme ${page.theme.name}\n`)
    }
    process.stdout.write(`  backend: ${raster} (rasterised from the SVG output)\n`)
    if (warnings > 0) process.stdout.write(`  WARN ${warnings} warning(s) - run check for details\n`)
    process.stdout.write('\n')
    return
  }

  if (asDom || asReact) {
    const baseDir = dirname(pathResolve(file))
    if (!multi) {
      const page = targets[0]
      const content = asReact
        ? emitReact(page.node, page.theme, page.canvas, { baseDir })
        : renderDomPage(page.node, page.theme, page.canvas, { baseDir })
      mkdirSync(dirname(outPath), { recursive: true })
      writeFileSync(outPath, content, 'utf8')
      process.stdout.write(`\nOK exported ${outPath}\n`)
      process.stdout.write(`  ${page.title}: ${page.canvas.width} x ${page.canvas.height} - theme ${page.theme.name}\n`)
      process.stdout.write(`  backend: ${backend.label}\n\n`)
      return
    }

    // Multi-page: `-o` names the directory. A file-like path here is a usage error, not a
    // silent overwrite of the first page
    if (typeof opts.output === 'string' && opts.output && extname(outPath) !== '') {
      fail('with multiple pages -o must be a directory', 'add --page <name> to export a single file')
    }
    const outDir = typeof opts.output === 'string' && opts.output ? outPath : pathResolve(dirname(file))
    const result = asReact
      ? exportReactPages(targets, { dir: outDir, base, baseDir })
      : exportDomPages(targets, { dir: outDir, base, baseDir })
    process.stdout.write(`\nOK exported ${targets.length} pages -> ${outDir}\n`)
    for (const f of result.files) process.stdout.write(`  ${basename(f)}\n`)
    process.stdout.write(`  index: ${basename(result.index)}\n`)
    process.stdout.write(`  backend: ${backend.label}\n`)
    if (warnings > 0) process.stdout.write(`  WARN ${warnings} warning(s) - run check for details\n`)
    process.stdout.write('\n')
    return
  }

  if (asHtml) {
    // Even a single page uses the canvas shell: the sticky-header wrapper is gone for good.
    const html = renderDocumentHtml(targets.map(toDocumentPage), {
      // front-matter `title:` is what the browser tab should say; the file name is the fallback
      title: doc.pages[0]?.meta.title?.trim() || base,
      dark: targets[0].theme.name === 'dark',
      interactive: false,
    })
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, html, 'utf8')
    process.stdout.write(`\nOK exported ${outPath}\n`)
    process.stdout.write(`  ${targets.length} page${multi ? 's' : ''} - ${(html.length / 1024).toFixed(1)} KB\n`)
    if (warnings > 0) process.stdout.write(`  WARN ${warnings} warning(s) - run check for details\n`)
    process.stdout.write('\n')
    return
  }

  if (multi && typeof opts.output === 'string' && opts.output && extname(outPath) !== '') {
    fail('with multiple pages -o must be a directory', 'add --page <name> to export a single file')
  }
  const outDir = multi ? outPath : dirname(outPath)
  mkdirSync(outDir, { recursive: true })
  for (let i = 0; i < targets.length; i++) {
    const page = targets[i]
    const target = multi ? pathResolve(outDir, `${base}-${i + 1}-${safeName(page.key)}.${ext}`) : outPath
    writeFileSync(target, page.svg, 'utf8')
    process.stdout.write(`\nOK exported ${target}\n`)
    process.stdout.write(`  ${page.title}: ${page.canvas.width} x ${page.canvas.height} - theme ${page.theme.name} - ${(page.svg.length / 1024).toFixed(1)} KB\n`)
  }
  if (warnings > 0) process.stdout.write(`  WARN ${warnings} warning(s) - run check for details\n`)
  process.stdout.write('\n')
}

function cmdPreview(file: string, opts: Record<string, string | boolean>): void {
  const abs = pathResolve(file)
  const port = typeof opts.port === 'string' ? Number(opts.port) : 5173
  const themeOverride = typeof opts.theme === 'string' ? opts.theme : undefined

  // Preview is the same canvas as the workbench, minus the write path: one UI, one mental model.
  // Edits still apply in memory so a review can nudge spacing, but nothing reaches the file.
  const { server } = createWorkbench({
    file: abs,
    port,
    theme: themeOverride,
    allowSave: false,
    // Two reviewers on the same link share one document; the room is the file, not the port
    collab: opts.collab === true,
  })

  server.listen(port, () => {
    const url = `http://localhost:${port}/`
    process.stdout.write(`\n>> DesignMockdown preview started\n`)
    process.stdout.write(`  File: ${abs}\n`)
    process.stdout.write(`  URL: ${url}\n`)
    process.stdout.write(`  Mode: canvas (edits stay in memory; the file is never written)\n`)
    if (opts.collab === true) {
      process.stdout.write('  Collab: on (presence + document sync; last write wins on conflicts)\n')
    }
    process.stdout.write(`  Stop: Ctrl+C\n\n`)
    try {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref()
    } catch {
      /* If the browser cannot be opened, the printed URL is enough */
    }
  })

  server.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') fail(`port ${port} is already in use`, `try another port: --port ${port + 1}`)
    throw e
  })
}

function readSourceSyncSafe(file: string): string {
  if (!existsSync(file)) fail(`file not found: ${file}`)
  return readFileSync(file, 'utf8')
}

/** Default workbench port. Deliberately not the preview port: the two servers can run side by side. */
const WORKBENCH_PORT = 5879

function cmdWorkbench(file: string, opts: Record<string, string | boolean>): void {
  const abs = pathResolve(file)
  if (!existsSync(abs)) fail(`file not found: ${abs}`, 'check that the path is correct')
  if (extname(abs) !== '.dm') fail(`not a .dm file: ${abs}`)

  const port = typeof opts.port === 'string' ? Number(opts.port) : WORKBENCH_PORT
  const themeOverride = typeof opts.theme === 'string' ? opts.theme : undefined

  if (!hasEditor()) {
    // The workbench still runs without it - the client falls back to a textarea - but say so rather
    // than letting the user wonder why there is no syntax highlighting.
    process.stdout.write('\n! codemirror is not installed; the editor falls back to a plain textarea\n')
    process.stdout.write('  install it for syntax highlighting: npm i codemirror\n\n')
  }

  const { server } = createWorkbench({ file: abs, port, theme: themeOverride, collab: opts.collab === true })

  server.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') fail(`port ${port} is already in use`, `try another port: --port ${port + 1}`)
    throw e
  })

  server.listen(port, () => {
    const url = `http://localhost:${port}/`
    process.stdout.write(`\n>> DesignMockdown workbench started\n`)
    process.stdout.write(`  File: ${abs}\n`)
    process.stdout.write(`  URL: ${url}\n`)
    process.stdout.write(`  Save: Ctrl+S (writes back to the file above)\n`)
    process.stdout.write(`  Stop: Ctrl+C\n\n`)
    if (opts['no-open'] !== true) {
      try {
        spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref()
      } catch {
        /* If the browser cannot be opened, the printed URL is enough */
      }
    }
  })
}

/**
 * `designmockdown playground`: type-and-see, nothing written.
 *
 * The file argument is only a starting point - it is read once, and the playground never writes it
 * back. That is the whole difference from `workbench`.
 */
function cmdPlayground(file: string | undefined, opts: Record<string, string | boolean>): void {
  const port = typeof opts.port === 'string' ? Number(opts.port) : 5880
  const theme = typeof opts.theme === 'string' ? opts.theme : undefined
  const source = file ? readSource(file) : PLAYGROUND_EXAMPLES[0].source
  const { server } = createPlayground({ source, port, theme })

  server.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') fail(`port ${port} is already in use`, `try another port: --port ${port + 1}`)
    throw e
  })

  server.listen(port, () => {
    const url = `http://localhost:${port}/`
    process.stdout.write(`\n>> DesignMockdown playground started\n`)
    if (file) process.stdout.write(`  Started from: ${pathResolve(file)}\n`)
    process.stdout.write(`  URL: ${url}\n`)
    process.stdout.write('  Nothing is written to disk; use the download buttons to keep a result\n')
    process.stdout.write('  Stop: Ctrl+C\n\n')
    if (opts['no-open'] !== true) {
      try {
        spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref()
      } catch {
        /* If the browser cannot be opened, the printed URL is enough */
      }
    }
  })
}


function cmdSchema(opts: Record<string, string | boolean>): void {
  const schema = buildSchema()
  const format = typeof opts.format === 'string' ? opts.format : 'json'
  if (format === 'json') {
    process.stdout.write(`${JSON.stringify(schema, null, 2)}\n`)
    return
  }
  if (format === 'markdown' || format === 'md') {
    process.stdout.write(schemaMarkdown(schema))
    return
  }
  fail(`unknown schema format "${format}"`, 'use --format json or --format markdown', 2)
}

/**
 * `designmockdown docs`: write the generated docs, or check that the committed copies are fresh.
 *
 * Two artifacts come out of one set of facts: the human reference under `docs/`, and the compact
 * table that ships inside the agent skill. Both are build artifacts kept in git (a reader should
 * not need Node installed), and `--check` is what keeps them honest - the contract `fmt --check`
 * has.
 */
function cmdDocs(opts: Record<string, string | boolean>): void {
  // Package-relative, like `skill` does: an installed copy has to check its own files instead of
  // creating a docs/ in whatever directory the consumer happened to be standing in
  const root = packageRootOf(import.meta.url)
  const targets = [
    { path: REFERENCE_PATH, render: renderReference },
    { path: SKILL_REFERENCE_PATH, render: renderSkillReference },
  ]
  const stale: string[] = []
  for (const target of targets) {
    const file = pathJoin(root, target.path)
    const next = target.render()
    const existing = existsSync(file) ? readFileSync(file, 'utf8') : null
    if (opts.check === true) {
      if (existing === next) process.stdout.write(`${target.path} is up to date\n`)
      else stale.push(target.path)
      continue
    }
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, next, 'utf8')
    process.stdout.write(`wrote ${target.path} (${next.split('\n').length} lines)\n`)
  }
  if (stale.length > 0) {
    fail(
      `${stale.join(', ')} ${stale.length > 1 ? 'are' : 'is'} stale`,
      'run "designmockdown docs" and commit the result (attributes, scales, components or syntax changed)',
    )
  }
}

/**
 * `designmockdown skill`: where the shipped skill lives, and how to hand it to an agent.
 *
 * The skill travels inside the package, so a consumer that installed DesignMockdown from npm can
 * install the same instructions without cloning this repository - the path is resolved from the
 * package root, which works from `src/` and from `dist/lib/` alike.
 */
function cmdSkill(sub: string | undefined, opts: Record<string, string | boolean>): void {
  const source = skillDir()
  if (sub === undefined) {
    process.stdout.write(`${source}\n`)
    process.stdout.write('  designmockdown skill install                 # NearWork, global\n')
    process.stdout.write('  designmockdown skill install --project       # this repository only\n')
    process.stdout.write('  designmockdown skill install --dir <path>    # any agent, e.g. --dir .claude/skills\n')
    return
  }
  if (sub !== 'install') {
    fail(`unknown skill command "${sub}"`, 'use "skill" for the path, "skill install" to install it', 2)
  }
  const where = typeof opts.dir === 'string' ? pathResolve(opts.dir) : defaultSkillsDir(opts.project === true)
  const result = installSkill(where, { link: opts.link === true })
  process.stdout.write(`${result.linked ? 'linked' : 'copied'} ${source}\n     -> ${result.target}\n`)
  if (opts.link === true && !result.linked) {
    process.stdout.write('     linking is not available here, copied instead\n')
  }
  process.stdout.write('     restart the agent session (or its skill scan) to pick it up\n')
}

/**
 * `designmockdown fmt`: canonical spelling of the parts the parser does not read for meaning.
 *
 * Never touches indentation or text content - see the note at the top of format.ts. `--check`
 * reports instead of writing, which is what CI wants.
 */
function cmdFmt(targets: string[], opts: Record<string, string | boolean>): void {
  if (targets.length === 0) fail('fmt needs a .dm file or directory', 'designmockdown fmt login.dm', 2)
  const files = [...new Set(targets.flatMap((t) => collectDmFiles(t)).map((f) => pathResolve(f)))]
  const check = opts.check === true
  let changed = 0
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    const out = formatSource(source)
    if (out === source) continue
    changed++
    if (check) {
      process.stdout.write(`  ✗ ${file}\n`)
    } else {
      writeFileSync(file, out, 'utf8')
      process.stdout.write(`  fmt ${file}\n`)
    }
  }
  if (check) {
    process.stdout.write(changed === 0 ? `\nAll ${files.length} file(s) already formatted\n\n` : `\n${changed} of ${files.length} file(s) need formatting\n\n`)
    if (changed > 0) process.exitCode = 1
  } else {
    process.stdout.write(`\nFormatted ${changed}/${files.length} file(s)\n\n`)
  }
}

/** `designmockdown ir`: the layout tree as JSON, for consumers outside this package */
function cmdIr(file: string, opts: Record<string, string | boolean>): void {
  const source = readSource(file)
  const doc = parseDocument(source, basename(file))
  const themeOverride = typeof opts.theme === 'string' ? opts.theme : undefined
  const pages: IrPage[] = doc.pages.map((page) => {
    // key is a parser fact; resolve() rewrites the tree, so read it first
    const key = page.key ?? page.title
    const result = resolve(page)
    const theme = themeOverride
      ? { ...result.theme, name: themeOverride, tokens: { ...PRESET_THEMES[themeOverride] ?? result.theme.tokens } }
      : result.theme
    return pageToIr(result.page, theme, result.canvas, key)
  })

  const name = typeof opts.page === 'string' && opts.page ? opts.page : undefined
  let chosen: IrPage[] = pages
  if (name) {
    const n = Number(name)
    const found =
      Number.isInteger(n) && n >= 1 && n <= pages.length
        ? pages[n - 1]
        : pages.find((p) => p.key === name || p.title === name)
    if (!found) fail(`no page named "${name}"`, `pages: ${pages.map((p) => p.key).join(', ')}`)
    chosen = [found]
  }

  const ir = documentToIr(basename(file), chosen)
  const json = `${JSON.stringify(ir, null, 2)}\n`
  if (typeof opts.output === 'string' && opts.output) {
    const outPath = pathResolve(opts.output)
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, json, 'utf8')
    process.stdout.write(`\nOK exported ${outPath}\n`)
    process.stdout.write(`  ${chosen.length} page${chosen.length === 1 ? '' : 's'} - irVersion ${ir.irVersion}\n\n`)
    return
  }
  process.stdout.write(json)
}

/**
 * Batch export: every .dm in a directory becomes one output file.
 *
 * The point is a design system's source of truth living in text - `build` turns a folder of drafts
 * into a folder of artifacts without naming each file. Failures are collected, not thrown, so one
 * broken draft never blocks the rest of the build.
 */
function cmdBuild(dir: string, opts: Record<string, string | boolean>): void {
  const absDir = pathResolve(dir)
  if (!existsSync(absDir) || !statSync(absDir).isDirectory()) fail(`not a directory: ${dir}`, 'designmockdown build examples/')

  const raster = isRasterFlag(opts)
  const backend = pickBackend(opts)
  const ext = raster ?? backend.ext
  const outDir = typeof opts.output === 'string' && opts.output ? pathResolve(opts.output) : pathResolve(absDir, '../dist')
  const themeOverride = typeof opts.theme === 'string' ? opts.theme : undefined

  const files = readdirSync(absDir)
    .filter((f) => f.endsWith('.dm'))
    .sort()

  if (files.length === 0) {
    process.stdout.write(`\nNo .dm files in ${absDir}\n\n`)
    return
  }

  let ok = 0
  const failures: string[] = []
  for (const f of files) {
    const src = pathResolve(absDir, f)
    const stem = basename(f, '.dm')
    try {
      clearAssetCache()
      const source = readSourceSyncSafe(src)
      const { doc, pages } = parseAndRender(src, source, themeOverride)
      mkdirSync(outDir, { recursive: true })

      if (backend.multiPage === 'document') {
        const out = pathResolve(outDir, `${stem}.html`)
        const html = renderDocumentHtml(pages.map(toDocumentPage), {
          // front-matter `title:` wins; the file name is only the fallback
          title: doc.pages[0]?.meta.title?.trim() || stem,
          dark: pages[0].theme.name === 'dark',
        })
        writeFileSync(out, html, 'utf8')
        ok++
        process.stdout.write(`  ok    ${f} -> ${basename(out)}  (${pages.length} page${pages.length > 1 ? 's' : ''})\n`)
        continue
      }
      if (backend.multiPage === 'pages-dir') {
        // One page keeps the historical single-file name; more than one becomes a directory of
        // `stem.page-N` modules plus an index (see src/export/pages.ts)
        if (pages.length === 1) {
          const page = pages[0]
          const out = pathResolve(outDir, `${stem}.${ext}`)
          const content =
            backend.name === 'react'
              ? emitReact(page.node, page.theme, page.canvas, { baseDir: dirname(src) })
              : renderDomPage(page.node, page.theme, page.canvas, { baseDir: dirname(src) })
          writeFileSync(out, content, 'utf8')
          ok++
          process.stdout.write(`  ok    ${f} -> ${basename(out)}  (${(content.length / 1024).toFixed(1)} KB)\n`)
          continue
        }

        const result =
          backend.name === 'react'
            ? exportReactPages(pages, { dir: outDir, base: stem, baseDir: dirname(src) })
            : exportDomPages(pages, { dir: outDir, base: stem, baseDir: dirname(src) })
        ok++
        process.stdout.write(`  ok    ${f} -> ${pages.length} page(s) + ${basename(result.index)}\n`)
        continue
      }

      // svg / png / pdf: one file per page, with an index suffix when there is more than one
      const multi = pages.length > 1
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i]
        const name = multi ? `${stem}-${i + 1}-${safeName(page.key)}.${ext}` : `${stem}.${ext}`
        const out = pathResolve(outDir, name)
        if (raster) rasterize(page.svg, raster, out)
        else writeFileSync(out, page.svg, 'utf8')
        process.stdout.write(`  ok    ${f} -> ${basename(out)}\n`)
      }
      ok++
    } catch (e) {
      const msg = e instanceof DesignMockdownError ? `${e.message} (line ${e.pos?.line ?? '?'})` : String(e)
      failures.push(`${f}: ${msg}`)
      process.stdout.write(`  FAIL  ${f}  ${msg}\n`)
    }
  }
  process.stdout.write(`\nBuilt ${ok}/${files.length} -> ${outDir}  [backend: ${raster ?? backend.name}]\n`)
  if (failures.length > 0) {
    process.stdout.write(`\n${failures.length} failure(s):\n`)
    for (const f of failures) process.stdout.write(`  ${f}\n`)
    process.exitCode = 1
  }
  process.stdout.write('\n')
}

/**
 * Register component plugins, then return.
 *
 * Called before the command switch, not inside a command: `check`, `export`, `preview`,
 * `workbench`, `build` and the LSP each validate component names against the same registry. A
 * plugin loaded by only one of them would make the same document valid in one place and
 * "unknown component @rating" in another - and the LSP would paint a correct file red.
 *
 * stdout stays untouched: for `designmockdown lsp` it is the JSON-RPC transport.
 */
async function loadComponentPlugins(entries: string[], noConfig: boolean): Promise<void> {
  const cwd = process.cwd()
  const warn = (message: string): void => {
    process.stderr.write(`! ${message}\n`)
  }
  const pluginError = (e: unknown): never => {
    if (e instanceof DesignMockdownError) fail(e.message, e.hint, 2)
    fail(e instanceof Error ? e.message : String(e), undefined, 2)
  }

  // Explicit flags first: when a flag and the config name the same component, the message then
  // points at the config as the duplicate instead of blaming the command line
  if (entries.length) {
    try {
      await loadPlugins(entries, { baseDir: cwd })
    } catch (e) {
      pluginError(e)
    }
  }
  if (noConfig) return
  try {
    const config = await loadConfig(cwd, warn)
    if (config) await loadPlugins(config.components, { baseDir: dirname(config.file) })
  } catch (e) {
    pluginError(e)
  }
}

async function main(): Promise<void> {
  const { cmd, file, files, opts, components, noConfig } = parseArgs(process.argv.slice(2))
  if (opts.help || cmd === 'help') {
    process.stdout.write(USAGE)
    return
  }
  // `--version` can arrive as the command slot (`designmockdown --version`) or as a flag
  if (cmd === '--version' || cmd === '-v' || opts.version === true) {
    process.stdout.write(`${packageVersion()}\n`)
    return
  }
  await loadComponentPlugins(components, noConfig)
  switch (cmd) {
    case 'check':
      // cmdCheck owns the argument check: an empty target list is a usage error (exit 2)
      cmdCheck(files, opts)
      return
    case 'fmt':
    case 'format':
      cmdFmt(files, opts)
      return
    case 'ir':
      if (!file) fail('ir needs a .dm file', 'designmockdown ir login.dm -o login.ir.json')
      cmdIr(file, opts)
      return
    case 'export':
    case 'render':
      if (!file) fail('export needs a .dm file', 'designmockdown export login.dm -o out.svg')
      cmdExport(file, opts)
      return
    case 'preview':
    case 'dev':
      if (!file) fail('preview needs a .dm file', 'designmockdown preview login.dm')
      cmdPreview(file, opts)
      return
    case 'workbench':
      if (!file) fail('workbench needs a .dm file', 'designmockdown workbench login.dm')
      cmdWorkbench(file, opts)
      return
    case 'playground':
      cmdPlayground(file, opts)
      return
    case 'build':
      if (!file) fail('build needs a directory', 'designmockdown build examples/ -o dist/')
      cmdBuild(file, opts)
      return
    case 'schema':
      cmdSchema(opts)
      return
    case 'docs':
      cmdDocs(opts)
      return
    case 'skill':
      cmdSkill(file, opts)
      return
    case 'lsp':
      // Besides the LSP there is nothing to print: stdout is the JSON-RPC transport, so a banner
      // written here would corrupt the stream
      serveStdio()
      return
    default:
      fail(`unknown command "${cmd}"`, USAGE.split('\n').filter((l) => l.trim().startsWith('designmockdown')).join('\n'))
  }
}

main().catch((e: unknown) => {
  fail(e instanceof Error ? e.message : String(e))
})
