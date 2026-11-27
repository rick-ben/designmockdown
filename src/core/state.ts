/**
 * Interaction state application.
 *
 * `@state hover` declares a variant of a component. Applying a state overlays that variant's
 * attributes on top of the base ones, so the rest of the pipeline - layout, SVG, DOM, React -
 * renders the variant exactly as if it had been written inline. Nothing downstream needs to know
 * states exist.
 *
 * Only one state is applied at a time: a design review looks at one variant per export. The
 * preview shell switches between them by re-requesting the page with a different `?state=`.
 */

import type { AnyNode, ComponentNode } from './ast.ts'
import { isContainer } from './ast.ts'

/** Overlay `state` on every component that declares it. Unknown states are a warning, not an error. */
export function applyState(page: AnyNode, state: string, warnings: string[]): void {
  let matched = 0
  const walk = (node: AnyNode): void => {
    if (!isContainer(node)) return
    for (const child of node.children) {
      if (child.type === 'component' && child.states?.[state]) {
        child.attrs = { ...child.attrs, ...child.states[state] }
        // rawTail must go: L2 re-splits it against the data scope and would rebuild attrs from the
        // original text, silently discarding the overlay
        delete child.rawTail
        matched++
      }
      walk(child)
    }
    for (const list of Object.values(node.slots)) for (const child of list) walk(child)
  }
  walk(page)

  if (matched === 0) {
    // A typo here would otherwise silently export the base design, which looks like a success
    warnings.push(`no component declares state "${state}"; exported the base design`)
  }
}

/** Every state name declared anywhere in the tree, in declaration order */
export function collectStates(page: AnyNode): string[] {
  const names: string[] = []
  const walk = (node: AnyNode): void => {
    if (!isContainer(node)) return
    for (const child of node.children) {
      if (child.type === 'component' && child.states) {
        for (const name of Object.keys(child.states)) if (!names.includes(name)) names.push(name)
      }
      walk(child)
    }
    for (const list of Object.values(node.slots)) for (const child of list) walk(child)
  }
  walk(page)
  return names
}

/** The component node a state belongs to, for error messages */
export function stateOwner(node: ComponentNode): string {
  return `@${node.name}`
}
