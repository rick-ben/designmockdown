/**
 * Source formatter.
 *
 * Design note: this is deliberately NOT an AST pretty-printer. Comments never enter the AST
 * (see ast.ts), so printing from the tree would silently delete them - and comments are part of a
 * design review. Formatting therefore works on lines, and only on the parts whose spelling is
 * irrelevant to the parser:
 *
 *   - attribute blocks: one space after each comma, none around `=`, one space before `{`
 *   - trailing whitespace, blank-line runs and the final newline
 *
 * Indentation is left exactly as written. Re-deriving it from the tree looks tempting, but a
 * plain text line's leading spaces are also its content (the parser keeps them), so a "normalise
 * indentation" pass would quietly rewrite what the design says.
 */

import { findAttrBlock } from '../workbench/source.ts'
import { splitAttrs } from './lexer.ts'

/** Split `key=value` at the first `=` that is outside quotes */
function splitKeyValue(part: string): { key: string; value: string | null } {
  let quote: string | null = null
  for (let i = 0; i < part.length; i++) {
    const c = part[i]
    if (quote) {
      if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'") {
      quote = c
      continue
    }
    if (c === '=') return { key: part.slice(0, i).trim(), value: part.slice(i + 1).trim() }
  }
  return { key: part.trim(), value: null }
}

/** Canonical spelling of one attribute block's contents */
export function formatAttrInner(inner: string): string {
  if (inner.trim() === '') return inner.trim()
  const parts: string[] = []
  for (const raw of splitAttrs(inner)) {
    const part = raw.trim()
    if (part === '') continue
    const { key, value } = splitKeyValue(part)
    if (key === '') continue
    parts.push(value === null ? key : `${key}=${value}`)
  }
  return parts.join(', ')
}

/** Rewrite one component line; anything that is not a component is returned untouched */
export function formatLine(line: string): string {
  const trimmed = line.replace(/\s+$/, '')
  if (!/^\s*@[a-zA-Z]/.test(trimmed)) return trimmed
  const block = findAttrBlock(trimmed)
  if (!block) return trimmed

  const inner = formatAttrInner(block.inner)
  const before = trimmed.slice(0, block.start).replace(/\s+$/, '')
  const afterRaw = trimmed.slice(block.end).replace(/^\s+/, '')
  // One space between the content/id and the block, and one between the block and a trailing
  // comment. `@button 提交{primary}` and `@button 提交 {primary}   // note` both stabilise here.
  const head = before === '' ? '' : `${before} `
  const tail = afterRaw === '' ? '' : ` ${afterRaw}`
  return `${head}{${inner}}${tail}`
}

/**
 * Format a whole document.
 *
 * Idempotent by construction: every rule maps a set of spellings to exactly one, and the output
 * of one pass is already canonical. `formatSource(formatSource(x)) === formatSource(x)` is tested
 * against every example in the repository.
 */
export function formatSource(source: string): string {
  // Keep the file's own line ending: normalising CRLF to LF rewrites every line of a Windows
  // checkout and buries the two attributes that actually changed in the diff
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const lines = source.split(/\r?\n/)
  const out: string[] = []
  let blank = 0
  for (const line of lines) {
    const next = formatLine(line)
    if (next === '') {
      blank++
      // Two consecutive blank lines are noise; one is a paragraph break
      if (blank > 1) continue
    } else {
      blank = 0
    }
    out.push(next)
  }
  // Trailing blank lines collapse into the single newline every file ends with
  while (out.length > 0 && out[out.length - 1] === '') out.pop()
  return out.join(eol) + eol
}

/** True when the source is already canonical (used by `fmt --check`) */
export function isFormatted(source: string): boolean {
  return formatSource(source) === source
}
