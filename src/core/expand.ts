/**
 * L2 expansion: data binding, `@if` / `@for` and `{}` interpolation.
 *
 * Runs between parse and resolve, and produces a plain AST with no control-flow nodes left.
 * Layout and both renderers therefore never learn that L2 exists.
 *
 * Two rules shape the whole module:
 * 1. A half-finished design draft must still render. A missing variable or a malformed
 *    expression keeps the original text and records a warning - it never throws.
 * 2. Ids must stay unique and deterministic. `@for` clones its subtree once per item, so every
 *    clone gets `${varName}-${index}-${baseId}`; ids anchor animation targets, event binding,
 *    test selectors and collab presence, so a collision is a correctness bug, not cosmetics.
 */

import type { AnyNode, Attrs, ContainerNode, DocNode, PageNode } from './ast.ts'
import { isContainer } from './ast.ts'
import type { AttrValue } from './ast.ts'
import { display, evaluate, type Value } from './expr.ts'
import { splitTail, looksLikeInterpolation } from './lexer.ts'

export interface ExpandResult {
  page: PageNode
  warnings: string[]
}

/** Expand control flow and interpolate every `{}` reference against the page's data scope */
export function expand(page: PageNode): ExpandResult {
  const warnings: string[] = []
  const scope: Record<string, Value> = { ...((page.meta.data ?? {}) as Record<string, Value>) }

  const cloneWithId = (node: AnyNode, idSuffix: string): AnyNode => structuredCloneNode(node, idSuffix)

  const expandChildren = (node: ContainerNode, scope: Record<string, Value>): void => {
    const out: DocNode[] = []
    for (const child of node.children) out.push(...expandNode(child, scope))
    node.children = out
    for (const [name, list] of Object.entries(node.slots)) {
      const slotOut: DocNode[] = []
      for (const child of list) slotOut.push(...expandNode(child, scope))
      node.slots[name] = slotOut
    }
  }

  /** Returns the nodes that replace `node` (0 for a false @if, N for an @for) */
  const expandNode = (node: DocNode, scope: Record<string, Value>): DocNode[] => {
    switch (node.type) {
      case 'if': {
        const v = evaluate(node.cond, scope)
        if (v === undefined) {
          warnings.push(`line ${node.pos.line}: @if condition "${node.cond}" could not be evaluated; keeping the branch`)
        } else if (!truthy(v)) {
          return []
        }
        expandChildren(node, scope)
        return node.children
      }

      case 'for': {
        const collection = evaluate(node.over, scope)
        if (collection === undefined) {
          warnings.push(`line ${node.pos.line}: @for collection "${node.over}" could not be evaluated; rendering nothing`)
          return []
        }
        const items = toArray(collection)
        if (items === null) {
          warnings.push(`line ${node.pos.line}: @for collection "${node.over}" is not a list; rendering nothing`)
          return []
        }
        const out: DocNode[] = []
        items.forEach((item, index) => {
          // The loop variable shadows the enclosing scope for this iteration only; `index` comes
          // along for free so a list can be numbered without extra data
          const iterScope = { ...scope, [node.varName]: item, index }
          const clone = cloneWithId(node, `${node.varName}-${index}`)
          // cloneWithId returns AnyNode; a @for node is always a container
          if (isContainer(clone)) {
            expandChildren(clone, iterScope)
            out.push(...clone.children)
          }
        })
        return out
      }

      case 'component': {
        interpolateNode(node, scope, warnings)
        expandChildren(node, scope)
        return [node]
      }

      case 'text': {
        node.content = interpolate(node.content, scope, warnings, node.pos.line)
        return [node]
      }

      case 'annotation': {
        node.content = interpolate(node.content, scope, warnings, node.pos.line)
        return [node]
      }

      case 'divider': {
        node.content = interpolate(node.content, scope, warnings, node.pos.line)
        node.attrs = interpolateAttrs(node.attrs, scope, warnings, node.pos.line)
        return [node]
      }

      default:
        // section / theme: recurse when it is a container, otherwise leave it alone
        if (isContainer(node)) expandChildren(node, scope)
        return [node]
    }
  }

  expandChildren(page, scope)
  return { page, warnings }
}

function truthy(v: Value): boolean {
  if (v === undefined || v === null || v === false) return false
  if (v === '') return false
  if (typeof v === 'number') return v !== 0
  if (Array.isArray(v)) return v.length > 0
  return true
}

function toArray(v: Value): Value[] | null {
  if (Array.isArray(v)) return v
  if (typeof v === 'string') {
    // A delimited string is the common case for `items=a|b|c` style data written inline
    return v.split(/[|,]/).map((s) => s.trim())
  }
  if (typeof v === 'object' && v !== null) return Object.values(v)
  return null
}

/**
 * Deep-clone a node and rewrite every id so clones cannot collide.
 * Ids are the anchor for animation targets, event binding, test selectors and presence.
 */
function structuredCloneNode(node: AnyNode, suffix: string): AnyNode {
  const copy = JSON.parse(JSON.stringify(node)) as AnyNode
  rewriteIds(copy, suffix)
  return copy
}

function rewriteIds(node: AnyNode, suffix: string): void {
  node.id = `${node.id}-${suffix}`
  if (isContainer(node)) {
    for (const c of node.children) rewriteIds(c, suffix)
    for (const list of Object.values(node.slots)) for (const c of list) rewriteIds(c, suffix)
  }
}

/** Replace every `{expr}` in a string with its evaluated value */
function interpolate(text: string, scope: Record<string, Value>, warnings: string[], line: number): string {
  if (!text.includes('{')) return text
  return text.replace(/\{([^{}]+)\}/g, (whole, expr: string) => {
    const v = evaluate(expr, scope)
    if (v === undefined) {
      warnings.push(`line ${line}: "{${expr}}" could not be evaluated; keeping the original text`)
      return whole
    }
    return display(v)
  })
}

function interpolateAttrs(attrs: Attrs, scope: Record<string, Value>, warnings: string[], line: number): Attrs {
  const out: Attrs = {}
  for (const [key, value] of Object.entries(attrs)) {
    out[key] = interpolateValue(value, scope, warnings, line)
  }
  return out
}

function interpolateValue(value: AttrValue, scope: Record<string, Value>, warnings: string[], line: number): AttrValue {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()

  // A single braced reference keeps its type: `value={m.value}` must stay a number so components
  // comparing it numerically keep working
  const braced = /^\{([^{}]+)\}$/.exec(trimmed)
  if (braced) {
    const v = evaluate(braced[1], scope)
    if (v === undefined) {
      warnings.push(`line ${line}: "{${braced[1]}}" could not be evaluated; keeping the original text`)
      return value
    }
    return typeof v === 'number' || typeof v === 'boolean' ? v : display(v)
  }

  // A bare path as the whole value is shorthand for the braced form: `label=m.label`
  if (looksLikePath(trimmed)) {
    const v = evaluate(trimmed, scope)
    if (v !== undefined) return typeof v === 'number' || typeof v === 'boolean' ? v : display(v)
  }

  // Otherwise interpolate any braced references embedded in the value
  return interpolate(value, scope, warnings, line)
}

/**
 * Does this string look like a bare data path (`m.label`, `user.tags[0]`) rather than prose?
 *
 * The character set MUST match the expression parser's identifier rule exactly (`[A-Za-z0-9_]`,
 * no hyphen). A hyphen is a subtraction operator there, so allowing it here made
 * `name=chevron-right` parse as `chevron - right`, evaluate to null and silently blank the
 * attribute. Every literal that fails to match simply stays a literal, which is the safe default.
 */
function looksLikePath(s: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[[^\]]+\])*$/.test(s)
}

function interpolateNode(node: AnyNode, scope: Record<string, Value>, warnings: string[]): void {
  if (node.type !== 'component') return
  const line = node.pos.line

  // Re-split the raw tail now that the scope is known. The lexer could only apply syntax, so a
  // lone `{t}` was read as a boolean flag; here it becomes a data reference when `t` is in scope.
  if (node.rawTail !== undefined) {
    const { content, attrs } = splitTail(node.rawTail, (group) => isDataReference(group, scope))
    node.content = content
    node.attrs = Object.fromEntries(attrs.map((a) => [a.key, a.value]))
  }

  node.content = interpolate(node.content, scope, warnings, line)
  node.attrs = interpolateAttrs(node.attrs, scope, warnings, line)
  if (node.rows) {
    node.rows = node.rows.map((row) => row.map((cell) => interpolate(cell, scope, warnings, line)))
  }
}

/**
 * Is this brace group a data reference rather than an attribute block?
 * Valid attribute syntax always wins (`{label=m.label}` is an attribute block even though `m.label`
 * is a data path). A lone bare identifier is the only ambiguous form - `{t}` and `{primary}` are
 * syntactically identical - so there the scope decides.
 */
function isDataReference(group: string, scope: Record<string, Value>): boolean {
  const trimmed = group.trim()
  if (/^[A-Za-z_][\w-]*$/.test(trimmed)) return trimmed in scope
  return looksLikeInterpolation(group)
}
