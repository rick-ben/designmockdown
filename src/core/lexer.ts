/**
 * DesignMockdown Lexer: splits source into lines and classifies them.
 *
 * Design constraints:
 * - one construct per line (line-oriented structure, CRDT friendly);
 * - indentation is spaces only;
 * - an attribute block `{...}` may appear before or after the content; both are valid.
 */

import { DesignMockdownError } from './errors.ts'

export type LineKind =
  | 'blank'
  | 'comment'
  | 'section'
  | 'component'
  | 'define'
  | 'state'
  | 'anim'
  | 'text'
  | 'divider'
  | 'annotation'
  | 'table-row'

export interface Attr {
  key: string
  value: string | number | boolean
}

export interface Line {
  lineNo: number
  /** Number of leading spaces */
  indent: number
  kind: LineKind
  raw: string
  title?: string
  level?: number
  name?: string
  id?: string
  content?: string
  attrs?: Attr[]
  cells?: string[]
  /** component only: the raw text after `@name`/`#id`, kept so L2 can re-split it against the data scope */
  rawTail?: string
}

const DIVIDER_RE = /^(-{3,}|\*{3,}|_{3,})$/
const COMPONENT_RE = /^@([a-zA-Z][a-zA-Z0-9_-]*)(.*)$/s
const ANNOTATION_RE = /^>\s?(.*)$/
const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_-]*$/

export function lex(source: string): Line[] {
  const rawLines = source.split(/\r?\n/)
  const out: Line[] = []

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i]
    const lineNo = i + 1

    let indent = 0
    while (indent < raw.length && raw[indent] === ' ') indent++
    const afterIndent = raw.slice(indent)

    if (afterIndent.startsWith('\t')) {
      throw new DesignMockdownError(
        'tab indentation is not allowed, use spaces',
        { line: lineNo, col: indent + 1 },
        'run your editor\'s "convert indentation to spaces"',
      )
    }

    const trimmed = afterIndent.replace(/\s+$/, '')

    if (trimmed === '') {
      out.push({ lineNo, indent, kind: 'blank', raw })
      continue
    }
    if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
      out.push({ lineNo, indent, kind: 'comment', raw })
      continue
    }
    if (DIVIDER_RE.test(trimmed)) {
      out.push({ lineNo, indent, kind: 'divider', raw })
      continue
    }

    if (trimmed.startsWith('@')) {
      const cm = COMPONENT_RE.exec(trimmed)
      if (!cm) {
        throw new DesignMockdownError(
          `invalid component syntax: "${trimmed}"`,
          { line: lineNo, col: indent + 1 },
          'expected "@name", e.g. "@button Login {primary}"',
        )
      }
      const [, name, rawTail] = cm
      // Control flow carries an expression, not an attribute block: the braces in `@if {a > b}`
      // are part of the expression and must survive into the node untouched
      if (name === 'if' || name === 'for') {
        out.push({ lineNo, indent, kind: 'component', name, content: rawTail.trim(), attrs: [], raw })
        continue
      }
      // @section groups the lines under it. `#` used to do this, but it is the comment marker now,
      // and a grouping marker that renders nothing is much easier to read when it is spelled out.
      if (name === 'section') {
        const title = rawTail.trim()
        if (title === '') {
          throw new DesignMockdownError(
            '@section needs a name',
            { line: lineNo, col: indent + 1 },
            'write "@section 推荐"',
          )
        }
        out.push({ lineNo, indent, kind: 'section', level: 1, title, raw })
        continue
      }
      // @define names a component template; its body is the indented block that follows
      if (name === 'define') {
        const defName = rawTail.trim().split(/\s+/)[0] ?? ''
        if (!/^[a-z][a-z0-9-]*$/.test(defName)) {
          throw new DesignMockdownError(
            `invalid component name in "@define ${defName}"`,
            { line: lineNo, col: indent + 1 },
            'expected a lowercase name, e.g. "@define stat-card"',
          )
        }
        out.push({ lineNo, indent, kind: 'define', name: defName, raw })
        continue
      }
      // @state names a variant of the component it is nested under; its body is the overrides
      if (name === 'state') {
        const stateName = rawTail.trim().split(/\s+/)[0] ?? ''
        if (!/^[a-z][a-z0-9-]*$/.test(stateName)) {
          throw new DesignMockdownError(
            `invalid state name in "@state ${stateName}"`,
            { line: lineNo, col: indent + 1 },
            'expected a lowercase name, e.g. "@state hover"',
          )
        }
        out.push({ lineNo, indent, kind: 'state', name: stateName, raw })
        continue
      }
      // @anim names an entrance animation of the component it is nested under
      if (name === 'anim') {
        const animName = rawTail.trim().split(/\s+/)[0] ?? ''
        if (!/^[a-z][a-z0-9-]*$/.test(animName)) {
          throw new DesignMockdownError(
            `invalid animation name in "@anim ${animName}"`,
            { line: lineNo, col: indent + 1 },
            'expected a lowercase name, e.g. "@anim fade-in"',
          )
        }
        out.push({ lineNo, indent, kind: 'anim', name: animName, raw })
        continue
      }
      // #id may follow the component name or the content; if the content is empty after
      // extraction, then #xxx itself was the content
      let id: string | undefined
      let tail = rawTail
      const extracted = extractId(tail)
      if (extracted) {
        id = extracted.id
        tail = extracted.rest
      }
      const baseCol = indent + (trimmed.length - tail.length)
      const { content, attrs } = splitTail(tail, looksLikeInterpolation, lineNo, baseCol)
      out.push({ lineNo, indent, kind: 'component', name, id, content, attrs, rawTail: tail, raw })
      continue
    }

    const ann = ANNOTATION_RE.exec(trimmed)
    if (ann) {
      out.push({ lineNo, indent, kind: 'annotation', content: ann[1], raw })
      continue
    }

    if (trimmed.startsWith('|')) {
      out.push({ lineNo, indent, kind: 'table-row', cells: splitRow(trimmed), raw })
      continue
    }

    out.push({ lineNo, indent, kind: 'text', content: trimmed, raw })
  }

  return out
}

/**
 * Extract a standalone-token `#id` from the tail.
 * Rules: it must start with a letter or underscore (so `#10241` and `#fff` are not ids),
 * and the remaining content must be non-empty (empty means #xxx itself was the content).
 */
function extractId(tail: string): { id: string; rest: string } | null {
  const re = /(?:^|\s)#([a-zA-Z_][a-zA-Z0-9_-]*)(?=\s|$|\{)/
  const m = re.exec(tail)
  if (!m) return null
  const id = m[1]
  const start = m.index + (m[0].length - m[1].length - 1)
  const rest = (tail.slice(0, start) + ' ' + tail.slice(start + 1 + m[1].length)).trim()
  if (rest.replace(/\{[^}]*\}/g, '').trim() === '') return null
  return { id, rest }
}

/** Parse the tail after `@name`: any number of `{attr blocks}` and text segments, in any order.
 *
 * `isInterpolation` decides whether a `{...}` group is a data reference (kept verbatim in the
 * content) or an attribute block. The lexer passes a purely syntactic predicate; the L2 expander
 * passes a scope-aware one, because `{t}` and `{primary}` are syntactically identical and only the
 * data scope can tell them apart.
 */
export function splitTail(
  tail: string,
  isInterpolation: (group: string) => boolean,
  lineNo = 1,
  baseCol = 1,
): { content: string; attrs: Attr[] } {
  const attrs: Attr[] = []
  let content = ''
  let i = 0

  while (i < tail.length) {
    const ch = tail[i]
    if (ch === '\\' && tail[i + 1] === '{') {
      content += '{'
      i += 2
      continue
    }
    if (ch === '{') {
      const end = findMatchingBrace(tail, i)
      if (end < 0) {
        throw new DesignMockdownError(
          'unclosed "{" — attribute block is not terminated',
          { line: lineNo, col: baseCol + i + 1 },
          'add the missing "}"',
        )
      }
      const group = tail.slice(i + 1, end)
      if (isInterpolation(group)) {
        content += tail.slice(i, end + 1)
      } else {
        attrs.push(...parseAttrs(group, lineNo, baseCol + i + 1))
      }
      i = end + 1
      continue
    }
    let j = tail.indexOf('{', i)
    if (j < 0) j = tail.length
    content += tail.slice(i, j)
    i = j
  }

  return { content: content.trim(), attrs }
}

/** Does this brace group fail to parse as an attribute block? Such a group is a data reference. */
export function looksLikeInterpolation(group: string): boolean {
  try {
    parseAttrs(group, 1, 1)
    return false
  } catch {
    return true
  }
}

function findMatchingBrace(s: string, start: number): number {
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

function parseAttrs(s: string, lineNo: number, baseCol: number): Attr[] {
  return splitAttrs(s).map((part) => {
    const eq = part.indexOf('=')
    if (eq < 0) {
      if (!IDENT_RE.test(part)) {
        throw new DesignMockdownError(
          `invalid attribute "${part}"`,
          { line: lineNo, col: baseCol },
          'expected key=value or a bare flag like "primary"',
        )
      }
      return { key: part, value: true }
    }
    const key = part.slice(0, eq).trim()
    const rawValue = part.slice(eq + 1).trim()
    if (!IDENT_RE.test(key)) {
      throw new DesignMockdownError(`invalid attribute name "${key}"`, { line: lineNo, col: baseCol })
    }
    if (rawValue === '') {
      throw new DesignMockdownError(
        `attribute "${key}" has no value`,
        { line: lineNo, col: baseCol },
        'write key=value, or use the bare flag form',
      )
    }
    return { key, value: coerce(rawValue) }
  })
}

/** Coerce a raw attribute value: strip quotes, recognise booleans and numbers */
export function coerce(raw: string): string | number | boolean {
  if (raw.length >= 2) {
    const first = raw[0]
    const last = raw[raw.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return raw.slice(1, -1)
    }
  }
  if (raw === 'true') return true
  if (raw === 'false') return false
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw)
  return raw
}

/**
 * Split attributes on commas, respecting quotes and nested braces.
 *
 * Exported because the workbench's source editor must tokenise an attribute block exactly the way
 * the lexer does: two implementations of the comma rule would drift, and the drift would be silent
 * (the canvas would show one value while the parser reads another).
 */
export function splitAttrs(s: string): string[] {
  const parts: string[] = []
  let cur = ''
  let quote: string | null = null
  let depth = 0
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (quote) {
      cur += c
      if (c === quote) quote = null
      i++
      continue
    }
    if (c === '"' || c === "'") {
      quote = c
      cur += c
      i++
      continue
    }
    if (c === '{') {
      depth++
      cur += c
      i++
      continue
    }
    if (c === '}') {
      depth--
      cur += c
      i++
      continue
    }
    if (c === ',' && depth === 0) {
      // Only break when what follows the comma looks like a new attribute (key=... or a bare
      // identifier); otherwise treat it as part of the value so lists like data=1,2,3 work.
      const nextSeg = s.slice(i + 1).split(',')[0].trim()
      const looksLikeAttr = /^[a-zA-Z_][a-zA-Z0-9_-]*\s*=/.test(nextSeg) || IDENT_RE.test(nextSeg)
      if (looksLikeAttr) {
        parts.push(cur)
        cur = ''
        i++
        continue
      }
    }
    cur += c
    i++
  }
  parts.push(cur)
  return parts.map((p) => p.trim()).filter((p) => p.length > 0)
}

function splitRow(s: string): string[] {
  let t = s.trim()
  if (t.startsWith('|')) t = t.slice(1)
  if (t.endsWith('|')) t = t.slice(0, -1)
  return t.split('|').map((c) => c.trim())
}
