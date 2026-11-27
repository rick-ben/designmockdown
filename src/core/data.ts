/**
 * Front-matter `data:` block parser.
 *
 * A deliberately small YAML subset: nested mappings by indentation, `- ` sequences, and
 * string/number/boolean/null scalars. Hand-written because the core must stay dependency-free
 * and deterministic - a design draft is data, not a program.
 *
 * Supported:
 *   data:
 *     user:
 *       name: 林韵
 *       age: 28
 *     metrics:
 *       - label: 日活
 *         value: 12847
 *       - label: 新增
 *         value: 342
 *     tags: [设计, 前端]
 *
 * Not supported (and reported as errors rather than silently ignored): anchors, multi-line
 * scalars, flow mappings, quoted keys.
 */

import { DesignMockdownError } from './errors.ts'
import type { Value } from './expr.ts'

export interface RawLine {
  lineNo: number
  indent: number
  /** The line with leading indentation already removed */
  text: string
}

/** Parse the indented lines that belong to a `data:` key into a plain object */
export function parseDataBlock(lines: RawLine[]): Record<string, Value> {
  if (lines.length === 0) return {}
  const [value, rest] = parseNode(lines, lines[0].indent)
  if (rest.length > 0) {
    throw new DesignMockdownError(
      'unexpected indentation inside the data block',
      { line: rest[0].lineNo, col: rest[0].indent + 1 },
      'align sibling keys at the same indentation',
    )
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DesignMockdownError(
      'data: must contain a mapping of names to values',
      { line: lines[0].lineNo, col: lines[0].indent + 1 },
      'write "data:" followed by indented "key: value" lines',
    )
  }
  return value as Record<string, Value>
}

function parseNode(lines: RawLine[], indent: number): [Value, RawLine[]] {
  if (lines.length === 0) return [null, []]
  const head = lines[0].text
  if (head === '-' || head.startsWith('- ')) return parseSeq(lines, indent)
  return parseMap(lines, indent)
}

function parseMap(lines: RawLine[], indent: number): [Record<string, Value>, RawLine[]] {
  const out: Record<string, Value> = {}
  let i = 0

  while (i < lines.length) {
    const ln = lines[i]
    if (ln.indent < indent) break
    if (ln.indent > indent) {
      throw new DesignMockdownError(
        'unexpected indentation inside the data block',
        { line: ln.lineNo, col: ln.indent + 1 },
        'align sibling keys at the same indentation',
      )
    }
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(ln.text)
    if (!m) {
      throw new DesignMockdownError(
        `invalid data line: "${ln.text}"`,
        { line: ln.lineNo, col: ln.indent + 1 },
        'expected "key: value"',
      )
    }
    const key = m[1]
    const inline = m[2].trim()

    if (inline !== '') {
      out[key] = scalar(inline, ln)
      i++
      continue
    }

    // No inline value: the value is the indented block below, or null when there is none
    const child = lines.slice(i + 1)
    const childIndent = child.length > 0 ? child[0].indent : -1
    if (child.length > 0 && childIndent > indent) {
      const [v, rest] = parseNode(child, childIndent)
      out[key] = v
      i = lines.length - rest.length
    } else {
      out[key] = null
      i++
    }
  }

  return [out, lines.slice(i)]
}

function parseSeq(lines: RawLine[], indent: number): [Value[], RawLine[]] {
  const out: Value[] = []
  let i = 0

  while (i < lines.length) {
    const ln = lines[i]
    if (ln.indent < indent) break
    if (ln.indent > indent) {
      throw new DesignMockdownError(
        'unexpected indentation inside the data block',
        { line: ln.lineNo, col: ln.indent + 1 },
        'align sequence items at the same indentation',
      )
    }
    if (ln.text !== '-' && !ln.text.startsWith('- ')) break

    const item = ln.text === '-' ? '' : ln.text.slice(2).trim()

    if (item === '') {
      const child = lines.slice(i + 1)
      const childIndent = child.length > 0 ? child[0].indent : -1
      if (child.length > 0 && childIndent > indent) {
        const [v, rest] = parseNode(child, childIndent)
        out.push(v)
        i = lines.length - rest.length
      } else {
        out.push(null)
        i++
      }
      continue
    }

    // "- key: value" opens a mapping whose first key sits right after the dash; the rest of that
    // mapping continues on the following lines at the same column as the first key
    if (/^[A-Za-z_][\w-]*\s*:/.test(item)) {
      const keyCol = ln.indent + (ln.text.length - item.length)
      const virtual: RawLine = { lineNo: ln.lineNo, indent: keyCol, text: item }
      const [v, rest] = parseMap([virtual, ...lines.slice(i + 1)], keyCol)
      out.push(v)
      i = lines.length - rest.length
      continue
    }

    out.push(scalar(item, ln))
    i++
  }

  return [out, lines.slice(i)]
}

function scalar(raw: string, ln: RawLine): Value {
  const s = raw.trim()
  if (s === '') return null
  if (s.length >= 2) {
    const first = s[0]
    const last = s[s.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) return s.slice(1, -1)
  }
  if (s === 'true') return true
  if (s === 'false') return false
  if (s === 'null' || s === '~') return null
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s)
  if (s.startsWith('[') && s.endsWith(']')) {
    return s
      .slice(1, -1)
      .split(',')
      .map((p) => scalar(p, ln))
      .filter((v) => v !== null)
  }
  return s
}
