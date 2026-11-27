/**
 * Where the package is, no matter how the module is being run.
 *
 * The same module is executed from `src/…` (no build step) and from `dist/lib/…` (published
 * package), so anything the package owns - `dist/app`, `skills/` - has to be found by walking up to
 * the nearest `package.json`. Counting `..` segments would point at `dist/dist/app` once emitted.
 */

import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Walk up from `from` until a directory owns a package.json */
export function packageRoot(from: string): string {
  let dir = resolve(from)
  for (;;) {
    if (existsSync(resolve(dir, 'package.json'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return process.cwd()
    dir = parent
  }
}

/** Package root of the module whose `import.meta.url` is passed in */
export function packageRootOf(moduleUrl: string): string {
  return packageRoot(dirname(fileURLToPath(moduleUrl)))
}
