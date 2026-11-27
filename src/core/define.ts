/**
 * `@define` expansion: user-defined component templates.
 *
 * A definition is a subtree of ordinary nodes. A usage `@my-card {p=24}` clones that subtree and
 * merges the usage's attributes into the clone's root, so the result is a plain AST that layout and
 * both renderers handle without knowing `@define` exists.
 *
 * Expansion happens before L2 interpolation, so a template body may itself contain `{}` references
 * and `@if` / `@for` - those are resolved afterwards against the data scope.
 */

import type { AnyNode, Attrs, ComponentNode, ContainerNode, DocNode, PageNode } from './ast.ts'
import { isContainer } from './ast.ts'
import { DesignMockdownError } from './errors.ts'

/** Expand every `@<defined>` usage in the tree. Mutates and returns the page. */
export function expandDefs(page: PageNode): void {
  const defs = page.defs ?? {}
  if (Object.keys(defs).length === 0) return

  const walk = (node: ContainerNode): void => {
    const out: DocNode[] = []
    for (const child of node.children) {
      if (child.type === 'component' && defs[child.name] && child.name !== 'define') {
        out.push(...instantiate(defs[child.name], child))
        continue
      }
      if (isContainer(child)) walk(child)
      out.push(child)
    }
    node.children = out
    for (const [key, list] of Object.entries(node.slots)) {
      const slotOut: DocNode[] = []
      for (const child of list) {
        if (child.type === 'component' && defs[child.name]) {
          slotOut.push(...instantiate(defs[child.name], child))
          continue
        }
        if (isContainer(child)) walk(child)
        slotOut.push(child)
      }
      node.slots[key] = slotOut
    }
  }

  walk(page)
}

/**
 * Clone a template and merge the usage's attributes into the clone's root.
 *
 * The template's holder is a synthetic container, so the real root is its first child. When the
 * body is a single component (the common case) that component is promoted and becomes the root,
 * which keeps the output identical to hand-writing it. A multi-root body keeps a neutral wrapper.
 *
 * Inline content on the usage is pushed down to the template's first text-bearing descendant: the
 * root is usually a container, and hanging text off a container is not what the author meant.
 */
function instantiate(template: ComponentNode, usage: ComponentNode): DocNode[] {
  const body = template.children
  const root = body.length === 1 ? (cloneNode(body[0]) as ComponentNode) : (cloneNode(template) as ComponentNode)
  // Computed from the template, before any substitution: afterwards the {{key}} markers are gone
  const consumed = new Set(consumedKeys(template, usage.attrs))

  if (body.length === 1) {
    root.attrs = { ...root.attrs, ...usage.attrs }
    root.pos = usage.pos
    // Remember where it came from: the expanded root wears the template's component name, so
    // without this the workbench cannot tell an instance from a hand-written card
    root.definedAs = usage.name
    if (usage.id && !usage.id.startsWith(`${usage.name}-`)) root.id = usage.id
    bindPlaceholders(root, usage.attrs)
    // Keys the template referenced as {{key}} are template inputs, not attributes of the root:
    // `label` on a `box` would trip the unknown-attribute warning
    for (const key of consumed) delete root.attrs[key]
    if (usage.content) applyContent(root, usage.content)
    return [root]
  }

  // Multi-root body: the wrapper stands in for the template itself
  const wrapper = cloneNode(template) as ComponentNode
  wrapper.name = 'box'
  wrapper.attrs = { ...wrapper.attrs, ...usage.attrs }
  wrapper.pos = usage.pos
  wrapper.definedAs = usage.name
  if (usage.id && !usage.id.startsWith(`${usage.name}-`)) wrapper.id = usage.id
  bindPlaceholders(wrapper, usage.attrs)
  for (const key of consumed) delete wrapper.attrs[key]
  if (usage.content) applyContent(wrapper, usage.content)
  return [wrapper]
}

/** Put the usage's inline text on the first descendant that already carries text */
function applyContent(root: ComponentNode, content: string): void {
  const target = findTextCarrier(root)
  if (target) target.content = content
  else root.content = content
}

function findTextCarrier(node: AnyNode): ComponentNode | null {
  if (!isContainer(node)) return null
  for (const child of node.children) {
    if (child.type === 'component' && child.content !== '') return child
    const found = findTextCarrier(child)
    if (found) return found
  }
  for (const list of Object.values(node.slots)) {
    for (const child of list) {
      if (child.type === 'component' && child.content !== '') return child
      const found = findTextCarrier(child)
      if (found) return found
    }
  }
  return null
}

/**
 * Which of the caller's keys the template referenced as `{{key}}`.
 *
 * Those keys are template inputs, not attributes of the root component, so they must be dropped
 * from the root - otherwise `label` would sit on a `box` and trip the unknown-attribute warning.
 */
function consumedKeys(template: ComponentNode, usage: Attrs): string[] {
  const used = new Set<string>()
  const scan = (node: AnyNode): void => {
    if (node.type === 'component') {
      for (const m of node.content.matchAll(/\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g)) used.add(m[1])
    }
    if (!isContainer(node)) return
    for (const child of node.children) scan(child)
    for (const list of Object.values(node.slots)) for (const child of list) scan(child)
  }
  scan(template)
  return Object.keys(usage).filter((k) => used.has(k))
}

/** Deep clone, with fresh ids so two instances of the same template never collide */
function cloneNode<T extends AnyNode>(node: T): T {
  const copy = { ...node } as T
  if (isContainer(copy)) {
    copy.children = copy.children.map((c) => cloneNode(c))
    const slots: Record<string, DocNode[]> = {}
    for (const [k, list] of Object.entries(copy.slots)) slots[k] = list.map((c) => cloneNode(c))
    copy.slots = slots
  }
  if (copy.type === 'component') {
    copy.attrs = { ...copy.attrs }
    // states must be deep-copied: two instances of the same template must not share one map, or
    // applying a state to one would silently change the other
    if (copy.states) {
      const states: Record<string, Attrs> = {}
      for (const [k, v] of Object.entries(copy.states)) states[k] = { ...v }
      copy.states = states
    }
    // rawTail must NOT survive the clone: L2 re-splits it against the data scope, which would
    // resurrect the template's original `{label}` attribute and undo bindPlaceholders. The clone
    // carries its attributes directly, so the re-split path is not needed.
    delete copy.rawTail
    if (copy.rows) copy.rows = copy.rows.map((r) => [...r])
    if (copy.tokens) copy.tokens = { ...copy.tokens }
  }
  return copy
}


/**
 * Rewrite `{{name}}` placeholders inside a cloned template body.
 *
 * A template needs a way to say "the caller's text goes here" that is unambiguous. `{name}` is
 * already taken (it is the attribute-block syntax, and `{primary}` must keep working as a flag),
 * and `{expr}` is the L2 interpolation syntax. So a template uses `{{name}}` - a double brace -
 * which the lexer passes through as literal text and only this module interprets.
 *
 * Keys the caller passed are substituted immediately, because the caller's attributes live on the
 * usage node and L2 has no way to see them. Keys the caller did not pass stay as `{name}` so L2
 * resolves them against the data scope (a `@for` variable, say).
 */
function bindPlaceholders(node: AnyNode, usage: Attrs): void {
  if (node.type === 'component') {
    const rewritten = node.content.replace(/\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g, (_whole, key: string) =>
      key in usage ? String(usage[key]) : `{${key}}`,
    )
    if (rewritten !== node.content) node.content = rewritten
  }
  if (!isContainer(node)) return
  for (const child of node.children) bindPlaceholders(child, usage)
  for (const list of Object.values(node.slots)) for (const child of list) bindPlaceholders(child, usage)
}

/** Guard against a template that expands into itself, which would loop forever */
export function checkDefCycles(page: PageNode): void {
  const defs = page.defs ?? {}
  const visiting = new Set<string>()
  const done = new Set<string>()

  const visit = (name: string, chain: string[]): void => {
    if (done.has(name)) return
    if (visiting.has(name)) {
      throw new DesignMockdownError(
        `"@${name}" expands into itself`,
        { line: defs[name]?.pos.line ?? 1, col: 1 },
        `cycle: ${[...chain, name].join(' -> ')}`,
      )
    }
    visiting.add(name)
    const body = defs[name]
    if (body) for (const child of body.children) scan(child, [...chain, name])
    visiting.delete(name)
    done.add(name)
  }

  const scan = (node: AnyNode, chain: string[]): void => {
    if (node.type === 'component' && defs[node.name]) visit(node.name, chain)
    if (isContainer(node)) for (const c of node.children) scan(c, chain)
  }

  for (const name of Object.keys(defs)) visit(name, [])
}
