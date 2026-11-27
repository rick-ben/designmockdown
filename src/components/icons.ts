/**
 * Built-in icons: read the SVG source files straight from node_modules/bootstrap-icons.
 *
 * Why this instead of a hand-drawn icon set:
 * - 2078 icons cover almost every design case, with no path list to maintain;
 * - pure SVG assets, no JS runtime dependency;
 * - the files are inlined into the output, so the result stays self-contained and deterministic
 *   (the same input always produces the same output).
 *
 * Note that bootstrap-icons are 16x16 **filled** icons (fill="currentColor"),
 * unlike the earlier hand-drawn stroke style; after stripping the outer <svg> you must add fill on the group.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { parseSvg, viewBoxWidth } from '../render/assets.ts'

export interface IconSource {
  body: string
  viewBox: string
}

let iconsDir: string | null | undefined

/** Locate the installed bootstrap-icons directory; returns null when absent so callers degrade on their own */
function findIconsDir(): string | null {
  if (iconsDir !== undefined) return iconsDir
  iconsDir = null
  try {
    const req = createRequire(import.meta.url)
    // resolve() returns a native path (W:\... on Windows), so no file URL conversion is needed
    const dir = dirname(req.resolve('bootstrap-icons/package.json'))
    if (existsSync(join(dir, 'icons'))) iconsDir = dir
  } catch {
    // bootstrap-icons is not installed: degrade silently, components draw a placeholder
  }
  return iconsDir
}

const cache = new Map<string, IconSource | undefined>()

export function loadIcon(name: string): IconSource | undefined {
  const hit = cache.get(name)
  if (hit !== undefined) return hit
  const dir = findIconsDir()
  let icon: IconSource | undefined
  if (dir) {
    // Icon names allow safe characters only, to avoid path traversal
    if (/^[a-z0-9][a-z0-9-]*$/i.test(name)) {
      const file = join(dir, 'icons', `${name}.svg`)
      if (existsSync(file)) icon = parseSvg(readFileSync(file, 'utf8'))
    }
  }
  cache.set(name, icon)
  return icon
}

export function hasIcon(name: string): boolean {
  return loadIcon(name) !== undefined
}

/** Total number of installed icons (for schema and docs) */
export function iconCount(): number {
  const dir = findIconsDir()
  if (!dir) return 0
  try {
    return readdirSync(join(dir, 'icons')).filter((f) => f.endsWith('.svg')).length
  } catch {
    return 0
  }
}

/**
 * Build an icon SVG sized size x size with its origin at (0,0).
 * Returns undefined when the icon is missing so the caller can draw a placeholder.
 */
export function iconSvg(name: string, size: number, color: string): string | undefined {
  const icon = loadIcon(name)
  if (!icon) return undefined
  const scale = size / viewBoxWidth(icon.viewBox)
  const body = icon.body.replaceAll('currentColor', color)
  return `<g transform="scale(${scale})" fill="${color}">${body}</g>`
}

/** Placeholder for a missing icon, so it is never silently dropped */
export function iconFallback(size: number, color: string): string {
  const fs = Math.max(9, Math.round(size * 0.55))
  return `<text x="0" y="${size * 0.82}" font-size="${fs}" fill="${color}" text-anchor="middle">?</text>`
}
