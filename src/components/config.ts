/**
 * Project config: `designmockdown.config.*`.
 *
 * The lookup walks up from the working directory and stops at the repository root (a `.git`), for
 * the same reason tsconfig and Vite do it: a config two levels up is the project's, while one in a
 * home directory belonging to an unrelated checkout would silently change what `check` accepts.
 *
 * Only `components` is read. Any other key is reported and ignored rather than silently accepted,
 * so a typo (`component:` singular) does not look like a plugin that failed to load.
 */

import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DesignMockdownError } from '../core/errors.ts'

/** In the order Node itself would prefer them: the first match wins */
const NAMES = [
  'designmockdown.config.ts',
  'designmockdown.config.mts',
  'designmockdown.config.js',
  'designmockdown.config.mjs',
  'designmockdown.config.json',
]

const KNOWN_KEYS = new Set(['components'])

export interface ProjectConfig {
  /** Absolute path of the file that was read */
  file: string
  /** Plugin entries, to be resolved relative to the config file's directory */
  components: string[]
}

/**
 * Walk up from `start` until a config file or the repository root is found.
 *
 * The config in the starting directory is checked before the `.git` in the same directory: a repo
 * root is exactly where a config belongs.
 */
export function findConfigFile(start: string): string | null {
  let dir = resolve(start)
  for (;;) {
    for (const name of NAMES) {
      const candidate = join(dir, name)
      if (existsSync(candidate)) return candidate
    }
    if (existsSync(join(dir, '.git'))) return null
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

/** Read the config, if there is one. `warn` receives keys that are recognised but not understood. */
export async function loadConfig(
  start: string,
  warn: (message: string) => void = () => {},
): Promise<ProjectConfig | null> {
  const file = findConfigFile(start)
  if (!file) return null

  let data: unknown
  if (file.endsWith('.json')) {
    try {
      data = JSON.parse(readFileSync(file, 'utf8'))
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e)
      throw new DesignMockdownError(`cannot read ${basename(file)}`, undefined, detail)
    }
  } else {
    try {
      const mod = (await import(pathToFileURL(file).href)) as { default?: unknown }
      data = mod.default ?? mod
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e)
      throw new DesignMockdownError(`cannot load ${basename(file)}`, undefined, detail)
    }
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new DesignMockdownError(
      `${basename(file)} must export an object`,
      undefined,
      'export default { components: ["./plugins/rating/index.ts"] }',
    )
  }

  for (const key of Object.keys(data)) {
    if (!KNOWN_KEYS.has(key)) warn(`${basename(file)}: ignoring unknown key "${key}"`)
  }

  const raw = (data as { components?: unknown }).components
  if (raw === undefined) return { file, components: [] }
  if (!Array.isArray(raw) || raw.some((v) => typeof v !== 'string')) {
    throw new DesignMockdownError(
      `${basename(file)}: "components" must be an array of strings`,
      undefined,
      'components: ["./plugins/rating/index.ts", "designmockdown-plugin-extra"]',
    )
  }

  return { file, components: raw as string[] }
}
