/**
 * Entrance animations.
 *
 * `@anim fade-in` declares that a component should animate in. The animation is expressed as CSS
 * `@keyframes` plus an `animation` shorthand, so every backend uses the same definition.
 *
 * The SVG backend emits animations only when asked (`RenderOptions.animate`): a design draft is
 * normally a still image, and a still export must stay byte-identical, which is what lets the
 * golden hashes keep guarding the renderer. With the option on, the same keyframes are attached
 * to the same `<g>`; no SMIL, no second code path, no drift between preview and export.
 */

import type { AnyNode, Attrs } from './ast.ts'
import { isContainer } from './ast.ts'

/** A named animation: the keyframe body plus its defaults */
interface AnimDef {
  /** CSS keyframe body, e.g. `from { opacity: 0 }` */
  frames: string
  duration: string
  easing: string
}

/** The built-in animation set. Names are kebab-case to match component and state names. */
export const ANIMATIONS: Record<string, AnimDef> = {
  'fade-in': {
    frames: 'from { opacity: 0 }',
    duration: '300ms',
    easing: 'ease-out',
  },
  'slide-up': {
    frames: 'from { opacity: 0; transform: translateY(12px) }',
    duration: '320ms',
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  },
  'slide-down': {
    frames: 'from { opacity: 0; transform: translateY(-12px) }',
    duration: '320ms',
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  },
  'slide-left': {
    frames: 'from { opacity: 0; transform: translateX(16px) }',
    duration: '320ms',
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  },
  'slide-right': {
    frames: 'from { opacity: 0; transform: translateX(-16px) }',
    duration: '320ms',
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  },
  'scale-in': {
    frames: 'from { opacity: 0; transform: scale(0.94) }',
    duration: '260ms',
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  },
  'pop-in': {
    frames: 'from { opacity: 0; transform: scale(0.8) }',
    duration: '380ms',
    easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  },
}

/** Every animation name, for schema output and error messages */
export function animationNames(): string[] {
  return Object.keys(ANIMATIONS)
}

/** The `animation` shorthand for one declared animation, or undefined if the name is unknown */
export function animationDecl(name: string, overrides: Attrs): string | undefined {
  const def = ANIMATIONS[name]
  if (!def) return undefined
  const duration = String(overrides.duration ?? def.duration)
  const easing = String(overrides.easing ?? def.easing)
  const delay = overrides.delay !== undefined ? String(overrides.delay) : '0ms'
  const fill = overrides.fill !== undefined ? String(overrides.fill) : 'both'
  return `${name} ${duration} ${easing} ${delay} ${fill}`
}

/**
 * The `animation` shorthand for a component's first declared @anim, or undefined when it has none.
 *
 * Only the first one is applied: CSS runs one `animation` shorthand per element, and a design
 * draft that stacks three entrance animations on one box is a mistake worth surfacing rather than
 * silently picking the last one. An unknown name is a typo, so emitting nothing beats a broken rule.
 */
export function firstAnimation(node: AnyNode): string | undefined {
  if (node.type !== 'component' || !node.anims) return undefined
  const name = Object.keys(node.anims)[0]
  if (!name) return undefined
  return animationDecl(name, node.anims[name])
}

/** The `@keyframes` rules for every animation used on the page, ready to drop into a <style> */
export function keyframesCss(used: Iterable<string>): string {
  const names = [...new Set(used)].filter((n) => ANIMATIONS[n])
  if (names.length === 0) return ''
  return names
    .map((n) => `@keyframes ${n} {\n  ${ANIMATIONS[n].frames}\n}`)
    .join('\n')
}

/** Collect every animation name declared anywhere in the tree, in declaration order */
export function collectAnims(root: AnyNode): string[] {
  const names: string[] = []
  const walk = (node: AnyNode): void => {
    if (node.type === 'component' && node.anims) {
      for (const name of Object.keys(node.anims)) if (!names.includes(name)) names.push(name)
    }
    if (!isContainer(node)) return
    for (const child of node.children) walk(child)
    for (const list of Object.values(node.slots)) for (const child of list) walk(child)
  }
  walk(root)
  return names
}
