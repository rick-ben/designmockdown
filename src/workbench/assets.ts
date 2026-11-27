/**
 * CodeMirror assets, read from node_modules and served as static files.
 *
 * The project has no build step - `node src/cli.ts` runs the TypeScript directly - so the editor
 * has to be a bundle that works as-is in a browser. CodeMirror 5 ships a UMD build, which is the
 * same shape as bootstrap-icons: a file on disk that gets read and served, with no bundler and no
 * second copy of the code in the repository.
 *
 * CodeMirror 6 would be nicer, but it is pure ESM with bare module specifiers, and using it would
 * mean adding a bundler. That is a much bigger change to the project than the editor is worth.
 */

import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(import.meta.url)

/** Locate the codemirror package, or null when it is not installed */
function packageDir(): string | null {
  try {
    // resolve() returns a native path on Windows, so it must not go through fileURLToPath
    return join(require.resolve('codemirror/package.json'), '..')
  } catch {
    return null
  }
}

export interface EditorAsset {
  path: string
  body: string
  contentType: string
}

/** The JS and CSS the shell asks for, or an empty list when the package is missing */
export function editorAssets(): EditorAsset[] {
  const dir = packageDir()
  if (!dir) return []
  const out: EditorAsset[] = []
  const js = join(dir, 'lib', 'codemirror.js')
  const css = join(dir, 'lib', 'codemirror.css')
  if (existsSync(js)) out.push({ path: '/vendor/codemirror.js', body: readFileSync(js, 'utf8'), contentType: 'text/javascript' })
  if (existsSync(css)) out.push({ path: '/vendor/codemirror.css', body: readFileSync(css, 'utf8'), contentType: 'text/css' })
  return out
}

/** True when the editor package is installed, so the CLI can warn early */
export function hasEditor(): boolean {
  return packageDir() !== null
}
