/**
 * Resolver: AST -> renderable intermediate representation.
 *
 * Responsibilities:
 * 1. collect @theme token overrides and merge them into the final theme;
 * 2. resolve the canvas size;
 * 3. validate component names and attributes, producing actionable errors/warnings.
 *
 * This is the entry point of the IR - every backend (SVG / DOM / React) starts from ResolveResult.
 */

import type { AnyNode, ComponentNode, ContainerNode, PageNode } from './ast.ts'
import { isContainer } from './ast.ts'
import { DesignMockdownError } from './errors.ts'
import { CODES, formatDiagnostic, fromLegacyWarning, type Diagnostic } from './diagnostics.ts'
import { buildTheme, CANVAS_PRESETS, type Theme } from './tokens.ts'
import { componentNames, hasComponent } from '../components/registry.ts'
import { expand } from './expand.ts'
import { checkDefCycles, expandDefs } from './define.ts'
import { applyState } from './state.ts'
import { bindChartSources } from './chart-source.ts'
import { groupSlots } from './parser.ts'

/**
 * IR version. Every backend keys off this: the syntax may evolve, but a backend that knows
 * irVersion 1 keeps working. Bump only on a breaking IR change.
 */
export const IR_VERSION = 1

export interface ResolveResult {
  irVersion: number
  page: PageNode
  theme: Theme
  canvas: { width: number; height: number }
  /** Structured warnings; this is the source of truth for tooling */
  diagnostics: Diagnostic[]
  /** Text form of `diagnostics`, kept for the CLI and the workbench */
  warnings: string[]
}

/** Attribute vocabularies, also exported for the schema and the inspector */
export const ENUMS: Record<string, string[]> = {
  variant: ['primary', 'secondary', 'ghost', 'danger', 'link'],
  tone: ['brand', 'success', 'warning', 'danger', 'info', 'neutral'],
  size: ['xs', 'sm', 'md', 'base', 'lg', 'xl', 'xxl', 'xxxl'],
  rounded: ['none', 'sm', 'md', 'lg', 'full'],
  shadow: ['none', 'sm', 'md', 'lg'],
  justify: ['start', 'center', 'end', 'between', 'around', 'evenly'],
  align: ['start', 'center', 'end', 'stretch'],
  dir: ['row', 'column'],
  position: ['static', 'abs'],
  overflow: ['visible', 'hidden'],
  'text-align': ['left', 'center', 'right'],
}

/** Collect token overrides from every @theme block on the page */
function collectThemeTokens(page: PageNode): Record<string, string> {
  const tokens: Record<string, string> = {}
  const visit = (node: AnyNode): void => {
    if (node.type === 'component' && node.name === 'theme') {
      Object.assign(tokens, node.tokens ?? {})
    }
    if (isContainer(node)) {
      for (const c of node.children) visit(c)
      for (const list of Object.values(node.slots)) for (const c of list) visit(c)
    }
  }
  for (const c of page.children) visit(c)
  return tokens
}

/**
 * Remove @theme blocks once their tokens are collected.
 *
 * They are page metadata, not drawable nodes: left in the tree they fail validation as an
 * unknown component `@theme` and layout would try to measure something that has no component.
 */
function stripThemeBlocks(parent: ContainerNode): void {
  parent.children = parent.children.filter((c) => !(c.type === 'component' && c.name === 'theme'))
  for (const c of parent.children) if (isContainer(c)) stripThemeBlocks(c)
  for (const list of Object.values(parent.slots)) for (const c of list) if (isContainer(c)) stripThemeBlocks(c)
}

/**
 * Let a node be named with an attribute: `@table {id=sales}`.
 *
 * The `#sales` shorthand only survives when something follows it (otherwise the token *is* the
 * content, see the lexer's extractId), so a table - which draws no inline text - could never be
 * named that way. An attribute has no such ambiguity, and it can also name a card whose content is
 * a title. The id then leaves `attrs`, so it never reaches layout as an unknown attribute.
 */
function applyNodeIds(page: PageNode): void {
  const seen = new Map<string, number>()
  const visit = (node: AnyNode): void => {
    if (node.type === 'component') {
      const comp = node as ComponentNode
      const raw = comp.attrs.id
      if (typeof raw === 'string' && raw.trim() !== '') {
        const id = raw.trim().replace(/^#/, '')
        const clash = seen.get(id)
        if (clash !== undefined) {
          throw new DesignMockdownError(
            `id "${id}" 重复了`,
            { line: comp.pos.line, col: 1 },
            `第 ${clash} 行已经用了这个 id，换一个名字`,
            CODES.duplicateId,
          )
        }
        seen.set(id, comp.pos.line)
        comp.id = id
        delete comp.attrs.id
      }
    }
    if (isContainer(node)) {
      for (const child of node.children) visit(child)
      for (const list of Object.values(node.slots)) for (const child of list) visit(child)
    }
  }
  visit(page)
}

function resolveCanvas(page: PageNode): { width: number; height: number } {
  const meta = page.meta
  if (meta.width !== undefined && meta.height !== undefined) {
    return { width: meta.width, height: meta.height }
  }
  if (meta.canvas) {
    const preset = CANVAS_PRESETS[meta.canvas]
    if (preset) return { ...preset }
    throw new DesignMockdownError(
      `unknown canvas "${meta.canvas}"`,
      { line: 1, col: 1 },
      `supported: ${Object.keys(CANVAS_PRESETS).join(', ')}`,
      CODES.canvas,
    )
  }
  if (meta.width !== undefined || meta.height !== undefined) {
    throw new DesignMockdownError(
      'canvas needs both width and height',
      { line: 1, col: 1 },
      'set both "width" and "height", or use a "canvas" preset',
      CODES.canvas,
    )
  }
  return { width: 1200, height: 800 }
}

function validate(node: AnyNode, diagnostics: Diagnostic[], known: Set<string>): void {
  if (node.type !== 'component') {
    if (isContainer(node)) for (const c of node.children) validate(c, diagnostics, known)
    return
  }
  const comp = node as ComponentNode
  if (!hasComponent(comp.name)) {
    const suggestion = closest(comp.name, [...known])
    throw new DesignMockdownError(
      `unknown component "@${comp.name}"`,
      comp.pos,
      suggestion ? `did you mean "@${suggestion}"?` : `available: ${[...known].slice(0, 12).join(', ')}…`,
      CODES.unknownComponent,
    )
  }
  for (const [key, value] of Object.entries(comp.attrs)) {
    const allowed = ENUMS[key]
    if (allowed && typeof value === 'string' && !allowed.includes(value)) {
      diagnostics.push({
        severity: 'warning',
        code: CODES.enumValue,
        pos: comp.pos,
        message: `@${comp.name} ${key}="${value}" is not one of (${allowed.join(' / ')}); using the default`,
      })
    }
    // col=span N is a cell count, not a keyword: a non-positive or fractional value would
    // silently produce a broken grid, so it gets its own check
    if (key === 'span') {
      const n = typeof value === 'number' ? value : Number(value)
      if (!Number.isInteger(n) || n < 1) {
        diagnostics.push({
          severity: 'warning',
          code: CODES.cellSpan,
          pos: comp.pos,
          message: `@${comp.name} span="${value}" is not a positive integer; using 1`,
        })
      }
    }
  }
  if (isContainer(comp)) {
    for (const c of comp.children) validate(c, diagnostics, known)
    for (const list of Object.values(comp.slots)) for (const c of list) validate(c, diagnostics, known)
  }
}

/** The candidate with the smallest edit distance, used for spelling suggestions */
function closest(input: string, candidates: string[]): string | undefined {
  let best: string | undefined
  let bestScore = Infinity
  for (const c of candidates) {
    const d = editDistance(input, c)
    if (d < bestScore) {
      bestScore = d
      best = c
    }
  }
  return bestScore <= Math.max(2, input.length / 2) ? best : undefined
}

function editDistance(a: string, b: string): number {
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[b.length]
}

export function resolve(input: PageNode, opts: { state?: string } = {}): ResolveResult {
  const diagnostics: Diagnostic[] = []
  // @define expansion runs first: a usage becomes an ordinary subtree, so nothing downstream
  // needs to know user-defined components exist
  checkDefCycles(input)
  expandDefs(input)
  // A requested interaction state is applied next, so layout and both renderers see the variant
  // as if it had been written inline. The state layer still returns strings; the loop below
  // upgrades them, so a caller that reads `warnings` keeps the exact text it always got.
  const stateWarnings: string[] = []
  if (opts.state) applyState(input, opts.state, stateWarnings)
  for (const w of stateWarnings) diagnostics.push(fromLegacyWarning(w, CODES.state))
  // L2 expansion runs next: control flow is resolved and every {} reference interpolated, so
  // validation, layout and both renderers only ever see a plain tree
  const expanded = expand(input)
  for (const w of expanded.warnings) {
    // Interpolation failures quote the expression; @if/@for failures do not
    diagnostics.push(fromLegacyWarning(w, /^\"\{/.test(w) ? CODES.interpolation : CODES.expansion))
  }
  const page = expanded.page
  // Slot grouping has to happen after expansion: a `@for` inside a component produces the slotted
  // children, so grouping before expansion would leave them in the wrong place
  groupSlots(page)
  // File-level tokens are the base; the page's own @theme overrides them. Both are merged here
  // so layout and every backend keep seeing a single flat token map.
  const theme = buildTheme(page.meta.theme, { ...(page.meta.tokens ?? {}), ...collectThemeTokens(page) })
  // Theme blocks are metadata: drop them before validation and layout see the tree
  stripThemeBlocks(page)
  // Names first: a chart references a table by id, so the ids have to be settled before binding
  applyNodeIds(page)
  // A chart bound to a table (`from=#sales`) derives its numbers here, so layout and every
  // backend see plain data and never have to look outside the node they are drawing
  bindChartSources(page)
  const canvas = resolveCanvas(page)
  validate(page, diagnostics, new Set(componentNames()))
  // Every diagnostic names its page: a five-page file should not make the reader guess
  for (const d of diagnostics) if (!d.page) d.page = page.title
  const warnings = diagnostics.map(formatDiagnostic)
  return { irVersion: IR_VERSION, page, theme, canvas, diagnostics, warnings }
}
