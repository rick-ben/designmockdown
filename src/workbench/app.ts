/**
 * Static access to the built canvas app.
 *
 * Vite writes the bundle to dist/app. The server reads it from disk at request time instead of
 * bundling the front-end into the Node process, so rebuilding the app does not require restarting
 * the workbench.
 *
 * The directory is located relative to the package root rather than to this file: the same
 * module runs from `src/workbench/app.ts` (no build step) and from `dist/lib/workbench/app.js`
 * (published package), and a fixed `../../dist/app` would point at `dist/dist/app` once emitted.
 */

import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve as pathResolve, sep } from 'node:path'
import { packageRootOf } from '../paths.ts'

const DIR = pathResolve(packageRootOf(import.meta.url), 'dist', 'app')

export function appDir(): string {
  return DIR
}

/**
 * Read a file below dist/app.
 *
 * `requestPath` comes from the URL, so the resolved path is checked against the app root: anything
 * that escapes it (via `..` or an absolute path) is refused, which keeps this from becoming an
 * arbitrary file reader.
 */
export function readAppAsset(requestPath: string): { path: string; body: Buffer } | null {
  const clean = requestPath.replace(/\\/g, '/').replace(/^\/+/, '')
  if (clean === '' || clean.includes('\0')) return null
  const root = DIR.endsWith(sep) ? DIR : DIR + sep
  const full = pathResolve(DIR, clean)
  if (full !== DIR && !full.startsWith(root)) return null
  if (!existsSync(full)) return null
  try {
    if (!statSync(full).isFile()) return null
  } catch {
    return null
  }
  return { path: clean, body: readFileSync(full) }
}
