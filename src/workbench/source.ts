/**
 * Line-level source editor for the workbench.
 *
 * The AST carries only `{line, col}` and attributes carry no position at all, so character-level
 * splicing is not available. That turns out to be an advantage: replacing whole lines cannot damage
 * the comments, blank lines or indentation of any other line, which is exactly the property a
 * "edit the design on the canvas" feature needs - the user's hand-written formatting must survive.
 *
 * The cost is that everything inside one line has to be re-parsed as text. The comma rule for
 * splitting attributes is shared with the lexer (see `splitAttrs`) so the two can never disagree.
 */

import type { AttrValue } from '../core/ast.ts'
import { coerce, splitAttrs } from '../core/lexer.ts'

/** One line replacement. Line numbers are 1-based. */
export interface LineEdit {
  line: number
  text: string
}

/** Split source into lines, remembering whether it ended with a newline */
function splitLines(source: string): { lines: string[]; trailingNewline: boolean } {
  const trailingNewline = source.endsWith('\n') || source.endsWith('\r')
  const lines = source.split(/\r?\n/)
  // A trailing newline produces a final empty element that is not a real line
  if (trailingNewline && lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return { lines, trailingNewline }
}

function joinLines(lines: string[], trailingNewline: boolean): string {
  return lines.join('\n') + (trailingNewline ? '\n' : '')
}

/** Guard: a line number must address a real line */
function checkLine(lines: string[], line: number, what: string): void {
  if (!Number.isInteger(line) || line < 1 || line > lines.length) {
    throw new RangeError(`${what}: line ${line} is out of range (1..${lines.length})`)
  }
}

/**
 * Apply a set of line replacements. `edits` must be sorted by line and free of duplicates.
 * Every other line is preserved byte for byte.
 */
export function applyLineEdits(source: string, edits: LineEdit[]): string {
  if (edits.length === 0) return source
  const { lines, trailingNewline } = splitLines(source)
  for (const e of edits) checkLine(lines, e.line, 'applyLineEdits')
  for (const e of edits) lines[e.line - 1] = e.text
  return joinLines(lines, trailingNewline)
}

/** Insert lines after `after` (0 = at the top). `indent` spaces are prepended to each. */
export function insertLines(source: string, after: number, lines: string[], indent = 0): string {
  const { lines: all, trailingNewline } = splitLines(source)
  if (after < 0 || after > all.length) {
    throw new RangeError(`insertLines: after ${after} is out of range (0..${all.length})`)
  }
  const pad = ' '.repeat(Math.max(0, indent))
  const inserted = lines.map((l) => pad + l)
  all.splice(after, 0, ...inserted)
  return joinLines(all, trailingNewline)
}

/** Delete the inclusive line range [from, to] */
export function deleteLines(source: string, from: number, to: number): string {
  const { lines, trailingNewline } = splitLines(source)
  checkLine(lines, from, 'deleteLines')
  checkLine(lines, to, 'deleteLines')
  if (to < from) throw new RangeError(`deleteLines: to ${to} is before from ${from}`)
  lines.splice(from - 1, to - from + 1)
  return joinLines(lines, trailingNewline)
}

/**
 * Move the line range [from, end] so that it ends up at position `to`.
 *
 * `end` defaults to `from`, so a leaf is a range of one. Containers and tables pass their subtree
 * end: moving only the opening line of a `@table` would drag the header away and leave the rows
 * behind, which parses fine and silently mangles the design.
 *
 * `to` is a line number in the *original* source. After the block is cut out the insert index
 * differs by direction: moving down, the destination line has itself shifted up by the block
 * length; moving up, nothing above it moved. Both collapse to `to - 1` for a single line.
 */
export function moveLine(source: string, from: number, to: number, end = from): string {
  const { lines, trailingNewline } = splitLines(source)
  checkLine(lines, from, 'moveLine')
  checkLine(lines, to, 'moveLine')
  checkLine(lines, end, 'moveLine')
  if (end < from) throw new RangeError(`moveLine: end ${end} is before from ${from}`)
  if (to === from) return source
  // A destination inside the block means "stay where you are"
  if (to > from && to <= end) return source
  const length = end - from + 1
  const block = lines.splice(from - 1, length)
  lines.splice(to < from ? to - 1 : to - length, 0, ...block)
  return joinLines(lines, trailingNewline)
}

/**
 * Turn a source range into a `@define` template and leave a usage in its place.
 *
 * The range is replaced by `@<name>` at the same indentation, and the block moves above the first
 * `@page` at document level - a template has to live outside pages, otherwise the parser scopes it
 * to that one page and the component is not reusable across the document.
 *
 * The block is dedented before it is re-indented under `@define`: the moved lines carry the
 * indentation of their old home, and keeping it would shift the whole template right by one level
 * for every nesting level the selection sat at.
 */
export function extractDefine(source: string, from: number, to: number, name: string): string {
  const { lines, trailingNewline } = splitLines(source)
  checkLine(lines, from, 'extractDefine')
  checkLine(lines, to, 'extractDefine')
  if (to < from) throw new RangeError(`extractDefine: to ${to} is before from ${from}`)
  // Checked here rather than left to the parser: a bad name produces a file that no longer
  // parses, and the failure would only surface on the next keystroke as a whole broken document
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    throw new RangeError(`extractDefine: "${name}" is not a valid component name (a-z, 0-9, hyphen)`)
  }

  const block = lines.slice(from - 1, to)
  const indent = (block[0].match(/^[ \t]*/) ?? [''])[0].length
  const body = block.map((l) => (l.trim() === '' ? '' : l.slice(indent)))
  const usage = ' '.repeat(indent) + '@' + name

  // Locate the first @page before touching the array, so the indices below refer to one snapshot
  let at = lines.findIndex((l) => l.startsWith('@page '))
  if (at < 0) at = lines.length

  lines.splice(from - 1, to - from + 1, usage)
  // Every line removed from above the insertion point moves it up by one
  const removedAbove = Math.max(0, Math.min(to, at) - from + 1)

  const defineLines = ['@define ' + name, ...body.map((l) => (l === '' ? '' : '  ' + l)), '']
  lines.splice(at - removedAbove, 0, ...defineLines)
  return joinLines(lines, trailingNewline)
}

// --- attribute block location ------------------------------------------------

export interface AttrBlock {
  /** Index of the opening brace */
  start: number
  /** Index just past the closing brace */
  end: number
  /** The text between the braces */
  inner: string
}

/**
 * Find the attribute block on a component line.
 *
 * The block may come before or after the content (`@button {primary} 提交` and `@button 提交 {primary}`
 * are both legal), so this scans for the first brace group that parses as attributes rather than
 * assuming a position. A `{...}` group that fails to parse is a data reference and is skipped.
 */
export function findAttrBlock(line: string): AttrBlock | null {
  let i = 0
  while (i < line.length) {
    const open = line.indexOf('{', i)
    if (open < 0) return null
    const close = matchingBrace(line, open)
    if (close < 0) return null
    const inner = line.slice(open + 1, close)
    if (parsesAsAttrs(inner)) return { start: open, end: close + 1, inner }
    i = open + 1
  }
  return null
}

/** Does this text parse as an attribute block? (A data reference does not.) */
function parsesAsAttrs(inner: string): boolean {
  if (inner.trim() === '') return true
  for (const part of splitAttrs(inner)) {
    const p = part.trim()
    if (p === '') continue
    const eq = p.indexOf('=')
    if (eq < 0) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(p)) return false
      continue
    }
    if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(p.slice(0, eq).trim())) return false
    if (p.slice(eq + 1).trim() === '') return false
  }
  return true
}

/** Index of the brace matching the one at `start`, or -1. Quotes protect their contents. */
function matchingBrace(s: string, start: number): number {
  let depth = 0
  let quote: string | null = null
  for (let i = start; i < s.length; i++) {
    const c = s[i]
    if (quote) {
      if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'") {
      quote = c
      continue
    }
    if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

// --- attribute read / write on one line -------------------------------------

/** One attribute together with the character range it occupies inside the line */
export interface AttrSpan {
  key: string
  value: AttrValue
  /** Character range in the line, covering `key=value` or the bare flag */
  start: number
  end: number
}

/**
 * Parse the attributes of a component line, with their character ranges.
 *
 * The ranges are what makes surgical editing possible: changing one attribute rewrites only its own
 * span and leaves the rest of the line - including the user's spacing - untouched.
 */
export function parseAttrSpans(line: string): AttrSpan[] {
  const block = findAttrBlock(line)
  if (!block) return []
  const out: AttrSpan[] = []
  let cursor = block.start + 1
  for (const part of splitAttrs(block.inner)) {
    // Locate this part inside the block so the span refers to the real line
    const at = block.inner.indexOf(part, cursor - (block.start + 1))
    const offset = at < 0 ? cursor : block.start + 1 + at
    const eq = part.indexOf('=')
    const key = (eq < 0 ? part : part.slice(0, eq)).trim()
    if (key === '') {
      cursor = offset + part.length
      continue
    }
    out.push({
      key,
      value: eq < 0 ? true : coerce(part.slice(eq + 1).trim()),
      start: offset,
      end: offset + part.length,
    })
    cursor = offset + part.length
  }
  return out
}

/** Read one attribute off a component line; undefined when absent */
export function getAttrOnLine(line: string, key: string): AttrValue | undefined {
  const found = parseAttrSpans(line).find((a) => a.key === key)
  return found?.value
}

/** Render a value the way it must appear in source */
function renderValue(value: AttrValue): string {
  if (value === true) return ''
  if (value === false) return 'false'
  if (typeof value === 'number') return String(value)
  // Quote when the value would otherwise be ambiguous: spaces, commas, braces or quotes
  if (/[\s,{}"'=]/.test(value)) return `"${value.replace(/"/g, '\\"')}"`
  return value
}

/**
 * The character range to cut when dropping an attribute: the span itself plus the separator on
 * either side, so no dangling comma or double space is left behind.
 */
function dropRange(line: string, span: AttrSpan): [number, number] {
  let start = span.start
  while (start > 0 && /[\s,]/.test(line[start - 1])) start--
  let end = span.end
  while (end < line.length && /[\s,]/.test(line[end])) end++
  return [start, end]
}

/** Cut the given ranges out of a line */
function cutRanges(line: string, ranges: [number, number][]): string {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0])
  let out = ''
  let cursor = 0
  for (const [start, end] of sorted) {
    if (start < cursor) continue
    out += line.slice(cursor, start)
    cursor = end
  }
  return out + line.slice(cursor)
}

/**
 * Set one attribute on a component line, preserving everything else on it.
 *
 *   setAttrOnLine('@button 提交 {primary, size=sm}', 'bg', 'brand')
 *     → '@button 提交 {primary, size=sm, bg=brand}'
 *   setAttrOnLine('@button 提交', 'bg', 'brand')
 *     → '@button 提交 {bg=brand}'
 *   setAttrOnLine('@box {p=16}', 'p', 24)
 *     → '@box {p=24}'
 */
export function setAttrOnLine(line: string, key: string, value: AttrValue): string {
  const rendered = renderValue(value)
  const replacement = rendered === '' ? key : `${key}=${rendered}`
  const spans = parseAttrSpans(line).filter((s) => s.key === key)

  if (spans.length > 0) {
    // Collapse duplicates first, so exactly one occurrence is left to replace. `{p=16, p=24}` is
    // legal input but writing it back would be confusing.
    let work = line
    if (spans.length > 1) work = cutRanges(line, spans.slice(1).map((s) => dropRange(line, s)))
    const target = parseAttrSpans(work).find((s) => s.key === key)!
    return work.slice(0, target.start) + replacement + work.slice(target.end)
  }

  const block = findAttrBlock(line)
  if (block) {
    const inner = block.inner.trim()
    const sep = inner === '' ? '' : ', '
    return line.slice(0, block.start + 1) + inner + sep + replacement + line.slice(block.end - 1)
  }

  // No block yet: append one, keeping any trailing comment at the end of the line
  const commentAt = line.indexOf('//')
  const body = commentAt < 0 ? line : line.slice(0, commentAt)
  const comment = commentAt < 0 ? '' : line.slice(commentAt)
  return `${body.replace(/\s+$/, '')} {${replacement}}${comment === '' ? '' : ' ' + comment}`
}

/** Remove an attribute from a component line. Absent keys leave the line untouched. */
export function removeAttrOnLine(line: string, key: string): string {
  const spans = parseAttrSpans(line).filter((s) => s.key === key)
  if (spans.length === 0) return line
  const out = cutRanges(line, spans.map((s) => dropRange(line, s)))
  // An emptied block is noise; drop it entirely
  const block = findAttrBlock(out)
  if (block && block.inner.trim() === '') {
    return out.slice(0, block.start).replace(/\s+$/, '') + out.slice(block.end)
  }
  return out
}

/**
 * The `#id` rule, copied from the lexer's `extractId`: the first `#token` that is followed by
 * whitespace, the end of the line, or a brace. Sharing the rule matters because the id may sit
 * before or after the content (`@card #hero 标题` and `@card 标题 #hero` are both legal), and a
 * different rule here would move the user's id around.
 */
const ID_RE = /(?:^|\s)#([a-zA-Z_][a-zA-Z0-9_-]*)(?=\s|$|\{)/

/** Split the pre-block text into its content and its #id, keeping track of where the id sat */
function splitContentAndId(before: string): { content: string; id: string; idFirst: boolean } {
  const m = ID_RE.exec(before)
  if (!m) return { content: before.trim(), id: '', idFirst: false }
  const id = `#${m[1]}`
  const rest = (before.slice(0, m.index) + ' ' + before.slice(m.index + m[0].length)).trim()
  return { content: rest, id, idFirst: before.slice(0, m.index).trim() === '' }
}

/**
 * Set the inline content of a component line (the text between `@name` and the attribute block).
 *
 *   setContentOnLine('@button 提交 {primary}', '立即购买') → '@button 立即购买 {primary}'
 *
 * A `#id` belongs to the node, not the content, so it is carried over rather than overwritten, and
 * it stays on the side of the content where the user put it.
 */
export function setContentOnLine(line: string, content: string): string {
  const m = /^(\s*)@([a-zA-Z][a-zA-Z0-9_-]*)(.*)$/s.exec(line)
  if (!m) return line
  const [, indent, name, rest] = m
  const block = findAttrBlock(rest)
  const before = block ? rest.slice(0, block.start) : rest
  // The block starts at its opening brace, so slicing from there keeps it intact
  const after = block ? rest.slice(block.start) : ''

  const { id, idFirst } = splitContentAndId(before)
  const newContent = content.trim() === '' ? '' : ` ${content.trim()}`
  const newId = id === '' ? '' : ` ${id}`
  const middle = idFirst ? `${newId}${newContent}` : `${newContent}${newId}`
  // The block is re-attached from its opening brace, so the space that used to separate it from the
  // content has to be put back - including when the content is being cleared
  const gap = after === '' ? '' : ' '
  return `${indent}@${name}${middle}${gap}${after}`
}

/** The component name on a line, or null when the line is not a component */
export function componentNameOnLine(line: string): string | null {
  const m = /^\s*@([a-zA-Z][a-zA-Z0-9_-]*)/.exec(line)
  return m ? m[1] : null
}

/**
 * The name a line carries, from either spelling: `@table #sales` or `@table {id=sales}`.
 *
 * Both exist because the shorthand is only read when something follows it (the lexer treats a
 * lone `#token` as content), and components that draw no text - a table - have nothing to follow.
 */
export function idOnLine(line: string): string | null {
  const attr = /(?:^|[{,])\s*id\s*=\s*"?([a-zA-Z_][a-zA-Z0-9_-]*)"?/.exec(line)
  if (attr) return attr[1]
  const m = ID_RE.exec(line)
  return m ? m[1] : null
}

/**
 * Give a component line a name without disturbing anything else.
 *
 * Writes the attribute form: it works for every component, including ones whose content is
 * ignored, and it cannot be mistaken for text.
 */
export function setIdOnLine(line: string, id: string): string {
  if (idOnLine(line)) return line
  return setAttrOnLine(line, 'id', id)
}

/** The inline content of a component line (text outside the attribute block, minus any #id) */
export function contentOnLine(line: string): string {
  const m = /^(\s*)@([a-zA-Z][a-zA-Z0-9_-]*)(.*)$/s.exec(line)
  if (!m) return ''
  const rest = m[3]
  const block = findAttrBlock(rest)
  const before = block ? rest.slice(0, block.start) : rest
  return splitContentAndId(before).content
}
