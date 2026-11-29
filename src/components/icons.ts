/**
 * Built-in icons: read the SVG source files from the package's own `dist/icons` copy, or - when
 * running from the source tree - straight from node_modules/bootstrap-icons.
 *
 * Why a copy instead of a runtime dependency:
 * - `require.resolve('bootstrap-icons')` depends on the consumer's hoisting rules, on whether the
 *   bundler kept it, and on whether the installer pruned it. Any of the three failing used to
 *   degrade silently to a `?` placeholder, which is the failure this design removes: a copy inside
 *   the package behaves the same for every consumer.
 * - the copy is produced by `npm run icons:sync` as the last step of `npm run build`, which fails
 *   when the copy is missing or short, so a package without its icons cannot be published;
 * - it also keeps bootstrap-icons (fonts, sprite, ~2.9MB) out of every consumer's install.
 *
 * The two paths are the same code in two legitimate shapes, exactly like `src/` and `dist/lib/`
 * above - a published tree has `dist/icons`, a checkout has bootstrap-icons. It is not a fallback
 * chain: one of them always exists, and `iconsDirInfo()` reports which one answered.
 *
 * Note that bootstrap-icons are 16x16 **filled** icons (fill="currentColor"),
 * unlike the earlier hand-drawn stroke style; after stripping the outer <svg> you must add fill on the group.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { parseSvg, viewBoxWidth } from '../render/assets.ts'
import { packageRootOf } from '../paths.ts'

export interface IconSource {
  body: string
  viewBox: string
}

/** Which shape answered, and how many icons it holds: for tests, schema output and diagnostics */
export interface IconsDirInfo {
  form: 'packed' | 'source' | 'none'
  dir: string | null
  count: number
}

let located: IconsDirInfo | undefined

/** Locate the directory that holds the .svg files; `form: 'none'` only if neither shape exists */
function locateIcons(): IconsDirInfo {
  if (located) return located
  // Packed form first: a published package carries dist/icons, so resolution never depends on the
  // consumer's dependency tree
  const packed = join(packageRootOf(import.meta.url), 'dist', 'icons')
  if (existsSync(packed)) {
    located = { form: 'packed', dir: packed, count: countSvgs(packed) }
    return located
  }
  try {
    const req = createRequire(import.meta.url)
    // resolve() returns a native path (W:\... on Windows), so no file URL conversion is needed
    const dir = join(dirname(req.resolve('bootstrap-icons/package.json')), 'icons')
    if (existsSync(dir)) {
      located = { form: 'source', dir, count: countSvgs(dir) }
      return located
    }
  } catch {
    // bootstrap-icons is not installed: degrade silently, components draw a placeholder
  }
  located = { form: 'none', dir: null, count: 0 }
  return located
}

function countSvgs(dir: string): number {
  try {
    return readdirSync(dir).filter((f) => f.endsWith('.svg')).length
  } catch {
    return 0
  }
}

const cache = new Map<string, IconSource | undefined>()

export function loadIcon(name: string): IconSource | undefined {
  const hit = cache.get(name)
  if (hit !== undefined) return hit
  const { dir } = locateIcons()
  let icon: IconSource | undefined
  if (dir) {
    // Icon names allow safe characters only, to avoid path traversal
    if (/^[a-z0-9][a-z0-9-]*$/i.test(name)) {
      const file = join(dir, `${name}.svg`)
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
  return locateIcons().count
}

/** Where the icons came from: the packed copy or the bootstrap-icons install */
export function iconsDirInfo(): IconsDirInfo {
  return { ...locateIcons() }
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
