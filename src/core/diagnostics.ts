/**
 * Structured diagnostics.
 *
 * Warnings used to be preformatted strings ("line 12: ..."), which is fine for a terminal and
 * useless for anything else: an editor cannot underline a string, and an LLM repairing its own
 * output cannot act on prose. Every producer now emits a Diagnostic, and `formatDiagnostic`
 * reproduces the old text byte for byte so the CLI and the workbench keep their output.
 */

import { DesignMockdownError, type Pos } from './errors.ts'

export type Severity = 'error' | 'warning' | 'info'

export interface Diagnostic {
  severity: Severity
  /** Stable code, so a consumer can branch on the kind without matching the message */
  code: string
  /** Human message without the "line N:" prefix; the position lives in `pos` */
  message: string
  pos?: Pos
  hint?: string
  /** Page title, filled in by the resolver so a multi-page file says where to look */
  page?: string
}

/**
 * The code catalogue.
 *
 * Codes are grouped by layer (1xxx input, 2xxx expansion, 3xxx validation, 4xxx state) so a
 * consumer can tell "fix your syntax" from "fix your values" without a lookup table.
 */
export const CODES = {
  /** Anything that has not been given a specific code yet */
  generic: 'DM0001',
  parse: 'DM1001',
  unknownComponent: 'DM1002',
  duplicateId: 'DM1003',
  canvas: 'DM1004',
  /** @if / @for could not be evaluated */
  expansion: 'DM2001',
  /** {expr} interpolation failed */
  interpolation: 'DM2002',
  /** enum-valued attribute got an unknown value */
  enumValue: 'DM3001',
  /** grid cell span is not a positive integer */
  cellSpan: 'DM3002',
  /** a requested @state does not exist */
  state: 'DM4001',
} as const

/** The text form the CLI and the workbench print */
export function formatDiagnostic(d: Diagnostic): string {
  const where = d.pos ? `line ${d.pos.line}: ` : ''
  return `${where}${d.message}`
}

/**
 * Convert an error into a diagnostic.
 *
 * Kept here rather than as a method on the error so `errors.ts` stays free of the diagnostic
 * vocabulary: a lexer error should not have to know what a diagnostic is.
 */
export function errorToDiagnostic(err: DesignMockdownError, page?: string): Diagnostic {
  return { severity: 'error', code: err.code, message: err.message, pos: err.pos, hint: err.hint, page }
}

/**
 * Recover a position from a legacy preformatted warning.
 *
 * The expansion and state layers still return strings (their callers and tests read them). Rather
 * than rewrite those layers in the same change, the strings are upgraded here: `line 12: ...`
 * becomes `pos: {line: 12}` and the message loses the prefix, so JSON output is structured even
 * for the parts that have not been migrated yet.
 */
export function fromLegacyWarning(text: string, code: string): Diagnostic {
  const m = /^line (\d+):\s?([\s\S]*)$/.exec(text)
  if (!m) return { severity: 'warning', code, message: text }
  return { severity: 'warning', code, message: m[2], pos: { line: Number(m[1]), col: 1 } }
}
