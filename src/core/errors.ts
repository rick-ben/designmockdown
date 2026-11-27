/**
 * DesignMockdown error system.
 * Every parse/validation error carries a source position; the CLI prints a source frame plus a fix hint.
 */

export interface Pos {
  /** 1-based line number */
  line: number
  /** 1-based column number */
  col: number
}

export class DesignMockdownError extends Error {
  readonly pos?: Pos
  readonly hint?: string
  /**
   * Stable diagnostic code (see diagnostics.ts). Defaults to the generic code so the ~60 throw
   * sites do not all have to grow a fourth argument on the day the field is introduced.
   */
  readonly code: string

  constructor(message: string, pos?: Pos, hint?: string, code = 'DM0001') {
    super(message)
    this.name = 'DesignMockdownError'
    this.pos = pos
    this.hint = hint
    this.code = code
  }
}

/** Edit distance, powers the "did you mean xxx" hint */
export function levenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  let prev = new Array<number>(n + 1)
  let cur = new Array<number>(n + 1)
  for (let j = 0; j <= n; j++) prev[j] = j
  for (let i = 1; i <= m; i++) {
    cur[0] = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
    }
    const tmp = prev
    prev = cur
    cur = tmp
  }
  return prev[n]
}

/** Find the closest matches among a set of candidates */
export function suggest(word: string, candidates: readonly string[], max = 3): string[] {
  const scored = candidates
    .map((c) => ({ c, d: levenshtein(word.toLowerCase(), c.toLowerCase()) }))
    .filter((s) => s.d <= Math.max(2, Math.floor(s.c.length / 2)))
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
  return scored.map((s) => s.c)
}

/** Format an error as multi-line text with a source frame */
export function formatError(err: DesignMockdownError, source: string, file = 'input.dm'): string {
  const out: string[] = []
  out.push(err.pos ? `${file}:${err.pos.line}:${err.pos.col}` : file)
  if (err.pos) {
    const srcLine = source.split(/\r?\n/)[err.pos.line - 1] ?? ''
    const no = String(err.pos.line)
    const pad = ' '.repeat(no.length)
    out.push(`  ${no} | ${srcLine}`)
    out.push(`  ${pad} | ${' '.repeat(Math.max(0, err.pos.col - 1))}^`)
  }
  out.push(`error: ${err.message}`)
  if (err.hint) out.push(`hint: ${err.hint}`)
  return out.join('\n')
}
