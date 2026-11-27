/**
 * Text measurement and inline formatting.
 *
 * Without a browser there is no real font metrics, so this approximates with a glyph width table.
 * It is very accurate for CJK (monospaced) and an average approximation for Latin - good enough
 * for layout and centering. It can later be swapped for real metrics via opentype.js / canvas without changing the API.
 */

export interface Span {
  text: string
  bold: boolean
  italic: boolean
  code: boolean
  strike: boolean
}

const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F\u2010-\u2027]/

function span(text: string, extra: Partial<Span> = {}): Span {
  return { text, bold: false, italic: false, code: false, strike: false, ...extra }
}

/** Parse the inline Markdown subset: **bold** *italic* `code` ~~strike~~ */
export function parseInline(text: string): Span[] {
  const spans: Span[] = []
  let plain = ''
  const flush = () => {
    if (plain) {
      spans.push(span(plain))
      plain = ''
    }
  }

  let i = 0
  while (i < text.length) {
    const two = text.slice(i, i + 2)
    if (two === '**' || two === '~~') {
      const end = text.indexOf(two, i + 2)
      if (end > 0) {
        flush()
        spans.push(span(text.slice(i + 2, end), two === '**' ? { bold: true } : { strike: true }))
        i = end + 2
        continue
      }
    }
    const ch = text[i]
    if (ch === '`') {
      const end = text.indexOf('`', i + 1)
      if (end > 0) {
        flush()
        spans.push(span(text.slice(i + 1, end), { code: true }))
        i = end + 1
        continue
      }
    }
    if (ch === '*') {
      const end = text.indexOf('*', i + 1)
      if (end > 0) {
        flush()
        spans.push(span(text.slice(i + 1, end), { italic: true }))
        i = end + 1
        continue
      }
    }
    plain += ch
    i++
  }
  flush()

  return spans.length > 0 ? spans : [span('')]
}

/** Width of a single glyph (em-relative value x font size) */
function charWidth(ch: string, fontSize: number): number {
  if (CJK_RE.test(ch)) return fontSize * 1.0
  if (ch === ' ') return fontSize * 0.28
  if (ch === 'i' || ch === 'l' || ch === 'j' || ch === 'I' || ch === '.' || ch === ',' || ch === "'") {
    return fontSize * 0.28
  }
  if (ch === 'm' || ch === 'M' || ch === 'W' || ch === 'w') return fontSize * 0.85
  const code = ch.codePointAt(0) ?? 32
  if (code > 0x2000) return fontSize * 0.6
  return fontSize * 0.55
}

/** Measure the pixel width of a run of text */
export function measureText(text: string, fontSize: number, weight = 400): number {
  let w = 0
  for (const ch of text) w += charWidth(ch, fontSize)
  return weight >= 600 ? w * 1.04 : w
}

export interface Token {
  text: string
  span: Span
  width: number
}

/** Cut a span sequence into wrappable tokens: per character for CJK, per word for Latin */
export function tokenize(spans: Span[], fontSize: number): Token[] {
  const tokens: Token[] = []
  for (const s of spans) {
    const weight = s.bold ? 600 : 400
    let buf = ''
    const pushBuf = () => {
      if (buf) {
        tokens.push({ text: buf, span: s, width: measureText(buf, fontSize, weight) })
        buf = ''
      }
    }
    for (const ch of s.text) {
      if (ch === ' ') {
        pushBuf()
        tokens.push({ text: ' ', span: s, width: measureText(' ', fontSize) })
        continue
      }
      if (CJK_RE.test(ch)) {
        pushBuf()
        tokens.push({ text: ch, span: s, width: measureText(ch, fontSize, weight) })
        continue
      }
      buf += ch
    }
    pushBuf()
  }
  return tokens
}

/** Greedy line wrapping */
export function wrapTokens(tokens: Token[], maxWidth: number): Token[][] {
  const lines: Token[][] = []
  let line: Token[] = []
  let lineWidth = 0

  const trimTrailingSpaces = () => {
    while (line.length > 0 && line[line.length - 1].text === ' ') {
      lineWidth -= line[line.length - 1].width
      line.pop()
    }
  }

  for (const t of tokens) {
    if (t.text === ' ') {
      if (line.length === 0) continue
      line.push(t)
      lineWidth += t.width
      continue
    }
    if (line.length > 0 && lineWidth + t.width > maxWidth) {
      trimTrailingSpaces()
      lines.push(line)
      line = []
      lineWidth = 0
    }
    line.push(t)
    lineWidth += t.width
  }
  trimTrailingSpaces()
  if (line.length > 0) lines.push(line)

  return lines.length > 0 ? lines : [[]]
}

/** One shot: text -> lines */
export function wrapText(text: string, maxWidth: number, fontSize: number): Token[][] {
  return wrapTokens(tokenize(parseInline(text), fontSize), maxWidth)
}
