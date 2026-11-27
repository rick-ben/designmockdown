/**
 * Expression evaluator for L2 data binding.
 *
 * Deliberately hand-written instead of `new Function`: the output must be deterministic and the
 * input is a design draft that may be half-finished, so evaluation has to be total (never throw)
 * and side-effect free.
 *
 * Grammar (loosest to tightest):
 *   or        := and ('||' and)*
 *   and       := cmp ('&&' cmp)*
 *   cmp       := add (('==' | '!=' | '>=' | '<=' | '>' | '<') add)?
 *   add       := mul (('+' | '-') mul)*
 *   mul       := unary (('*' | '/') unary)*
 *   unary     := '!' unary | '-' unary | primary
 *   primary   := number | string | 'true' | 'false' | 'null' | path | '(' or ')'
 *   path      := ident ('.' ident | '[' or ']')*
 */

export type Value = string | number | boolean | null | undefined | Value[] | { [key: string]: Value }

class Parser {
  private i = 0
  // Declared explicitly rather than as constructor parameter properties: Node's strip-only
  // TypeScript mode cannot compile those
  private readonly src: string
  private readonly scope: Record<string, Value>

  constructor(src: string, scope: Record<string, Value>) {
    this.src = src
    this.scope = scope
  }

  parse(): Value {
    const v = this.or()
    this.ws()
    if (this.i < this.src.length) throw new Error(`unexpected token at ${this.i}: ${this.src.slice(this.i)}`)
    return v
  }

  private ws(): void {
    while (this.i < this.src.length && /\s/.test(this.src[this.i])) this.i++
  }

  private peek(word: string): boolean {
    this.ws()
    return this.src.startsWith(word, this.i)
  }

  private eat(word: string): boolean {
    if (this.peek(word)) {
      this.i += word.length
      return true
    }
    return false
  }

  private or(): Value {
    let left = this.and()
    for (;;) {
      this.ws()
      // '||' must be checked before a bare '|', which is not an operator here
      if (!this.eat('||')) break
      const right = this.and()
      // Return the operand, not a boolean: `missing || "默认"` is the idiom for a fallback value
      if (!truthy(left)) left = right
    }
    return left
  }

  private and(): Value {
    let left = this.cmp()
    for (;;) {
      this.ws()
      if (!this.eat('&&')) break
      const right = this.cmp()
      if (truthy(left)) left = right
    }
    return left
  }

  private cmp(): Value {
    const left = this.add()
    this.ws()
    for (const op of ['==', '!=', '>=', '<=', '>', '<']) {
      if (this.eat(op)) {
        const right = this.add()
        return compare(left, op, right)
      }
    }
    return left
  }

  private add(): Value {
    let left = this.mul()
    for (;;) {
      this.ws()
      if (this.eat('+')) left = arith(left, '+', this.mul())
      else if (this.eat('-')) left = arith(left, '-', this.mul())
      else break
    }
    return left
  }

  private mul(): Value {
    let left = this.unary()
    for (;;) {
      this.ws()
      if (this.eat('*')) left = arith(left, '*', this.unary())
      else if (this.eat('/')) left = arith(left, '/', this.unary())
      else break
    }
    return left
  }

  private unary(): Value {
    this.ws()
    if (this.eat('!')) return !truthy(this.unary())
    if (this.eat('-')) {
      const v = this.unary()
      return typeof v === 'number' ? -v : null
    }
    return this.primary()
  }

  private primary(): Value {
    this.ws()
    const c = this.src[this.i]
    if (c === undefined) throw new Error('unexpected end of expression')
    if (c === '(') {
      this.i++
      const v = this.or()
      this.ws()
      if (this.src[this.i] !== ')') throw new Error('missing closing paren')
      this.i++
      return v
    }
    if (c === '"' || c === "'") return this.string(c)
    if (/[0-9]/.test(c)) return this.number()
    if (/[A-Za-z_]/.test(c)) return this.path()
    throw new Error(`unexpected character ${JSON.stringify(c)}`)
  }

  private string(quote: string): string {
    this.i++
    let out = ''
    while (this.i < this.src.length && this.src[this.i] !== quote) {
      if (this.src[this.i] === '\\' && this.i + 1 < this.src.length) this.i++
      out += this.src[this.i]
      this.i++
    }
    if (this.src[this.i] !== quote) throw new Error('unterminated string')
    this.i++
    return out
  }

  private number(): number {
    const start = this.i
    while (this.i < this.src.length && /[0-9.]/.test(this.src[this.i])) this.i++
    const n = Number(this.src.slice(start, this.i))
    if (!Number.isFinite(n)) throw new Error(`bad number ${this.src.slice(start, this.i)}`)
    return n
  }

  /** ident, then any number of `.ident` / `[expr]` segments */
  private path(): Value {
    const start = this.i
    while (this.i < this.src.length && /[A-Za-z0-9_]/.test(this.src[this.i])) this.i++
    const name = this.src.slice(start, this.i)
    if (name === 'true') return true
    if (name === 'false') return false
    if (name === 'null') return null
    let cur: Value = this.scope[name]
    for (;;) {
      this.ws()
      if (this.eat('.')) {
        const s = this.i
        while (this.i < this.src.length && /[A-Za-z0-9_]/.test(this.src[this.i])) this.i++
        const key = this.src.slice(s, this.i)
        if (!key) throw new Error('expected a property name after "."')
        cur = index(cur, key)
      } else if (this.peek('[')) {
        this.i++
        const idx = this.or()
        this.ws()
        if (this.src[this.i] !== ']') throw new Error('missing closing bracket')
        this.i++
        cur = index(cur, idx as string | number)
      } else break
    }
    return cur
  }
}

function index(cur: Value, key: string | number): Value {
  if (cur === null || cur === undefined) return undefined
  if (Array.isArray(cur)) {
    const n = typeof key === 'number' ? key : Number(key)
    return Number.isInteger(n) ? cur[n] : undefined
  }
  if (typeof cur === 'object') return (cur as Record<string, Value>)[String(key)]
  return undefined
}

function truthy(v: Value): boolean {
  if (v === undefined || v === null || v === false) return false
  if (v === '') return false
  if (typeof v === 'number') return v !== 0
  if (Array.isArray(v)) return v.length > 0
  return true
}

function num(v: Value): number | null {
  if (typeof v === 'number') return v
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
  return null
}

function arith(a: Value, op: string, b: Value): Value {
  const x = num(a)
  const y = num(b)
  if (x === null || y === null) {
    // String concatenation is the only non-numeric arithmetic worth supporting
    if (op === '+' && (typeof a === 'string' || typeof b === 'string')) return `${str(a)}${str(b)}`
    return null
  }
  if (op === '+') return x + y
  if (op === '-') return x - y
  if (op === '*') return x * y
  // Division by zero yields null rather than Infinity, which would render as "Infinity"
  return y === 0 ? null : x / y
}

function compare(a: Value, op: string, b: Value): boolean {
  if (op === '==') return looseEq(a, b)
  if (op === '!=') return !looseEq(a, b)
  const x = num(a)
  const y = num(b)
  if (x === null || y === null) return false
  if (op === '>') return x > y
  if (op === '<') return x < y
  if (op === '>=') return x >= y
  return x <= y
}

function looseEq(a: Value, b: Value): boolean {
  if (a === b) return true
  if (a === null || a === undefined) return b === null || b === undefined
  if (b === null || b === undefined) return false
  const x = num(a)
  const y = num(b)
  if (x !== null && y !== null) return x === y
  return str(a) === str(b)
}

function str(v: Value): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (Array.isArray(v) || typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/**
 * Evaluate an expression against a scope.
 * Returns undefined when the expression is malformed or references a missing variable - callers
 * keep the original text and emit a warning instead of failing the render.
 */
export function evaluate(expr: string, scope: Record<string, Value>): Value | undefined {
  const src = expr.trim()
  if (src === '') return undefined
  try {
    return new Parser(src, scope).parse()
  } catch {
    return undefined
  }
}

/** Render a value for display inside text or an attribute */
export function display(v: Value): string {
  return str(v)
}
