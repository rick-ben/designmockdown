/**
 * Plugin loading: turns `--components` entries (and config entries) into registered components.
 *
 * Two entry shapes are accepted, because both are already conventional elsewhere: a path relative to
 * the working directory (`./plugins/rating/index.ts`, globs allowed) and a package name
 * (`designmockdown-plugin-rating`). Paths win when they exist, so a local folder that happens to
 * share a package's name still works.
 *
 * Everything is resolved before the first import, so a typo is reported as a typo instead of as a
 * module-not-found halfway through a plugin set that has already changed the registry.
 */

import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DesignMockdownError } from '../core/errors.ts'
import { hasComponent, registerComponents, type ComponentPlugin } from './registry.ts'

/**
 * Files already imported, and the components each one registered.
 *
 * Two entries can point at the same file without meaning it twice: the config may say
 * `./examples/plugins/rating/index.ts` while the command line says `./examples/plugins/rating`.
 * Loading it twice would trip the duplicate-name check for a plugin that is in fact unique.
 * The names are remembered so `resetComponents()` still lets a host reload what it unloaded.
 */
const LOADED = new Map<string, string[]>()

function fileKey(file: string): string {
  return process.platform === 'win32' ? file.toLowerCase() : file
}

export interface LoadPluginsResult {
  /** Module files that were imported, in load order */
  loaded: string[]
  /** Component names registered, in load order (one module may register several) */
  components: string[]
}

/** What a plugin module may export: one component, or a list of them */
interface PluginModule {
  default?: ComponentPlugin | ComponentPlugin[]
  components?: ComponentPlugin | ComponentPlugin[]
}

/**
 * Entry file of a plugin directory: index.* first, then whatever its package.json points at.
 *
 * The same order Node uses for a directory import, minus the "no exports" fallbacks that would
 * make a broken package look like a broken plugin.
 */
function directoryEntry(dir: string): string {
  for (const name of ['index.ts', 'index.mts', 'index.mjs', 'index.js']) {
    const candidate = join(dir, name)
    if (existsSync(candidate)) return candidate
  }
  const pkgPath = join(dir, 'package.json')
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { exports?: unknown; main?: unknown }
      const exports = pkg.exports
      const dot = exports && typeof exports === 'object' ? (exports as Record<string, unknown>)["."] : undefined
      const target =
        typeof exports === 'string'
          ? exports
          : typeof dot === 'string'
            ? dot
            : typeof pkg.main === 'string'
              ? pkg.main
              : undefined
      if (target) {
        const candidate = resolve(dir, target)
        if (existsSync(candidate)) return candidate
      }
    } catch {
      // A package.json that does not parse is not worth a second error message: the one below
      // already says what has to be fixed
    }
  }
  throw new DesignMockdownError(
    `component plugin directory ${dir} has no entry`,
    undefined,
    'add index.ts, or point package.json "exports" at the entry file',
  )
}

/**
 * Resolve one entry to concrete files.
 *
 * `createRequire(...).resolve()` returns a native path (on Windows `W:\...`), which is exactly what
 * `pathToFileURL` wants - do not run it through `fileURLToPath` first.
 */
function resolveEntry(entry: string, baseDir: string): string[] {
  if (entry.includes('*')) {
    const hits = globSync(entry, { cwd: baseDir }).sort()
    if (!hits.length) {
      throw new DesignMockdownError(
        `--components "${entry}" matched no files`,
        undefined,
        `nothing matched under ${baseDir}`,
      )
    }
    return hits.map((hit) => resolve(baseDir, hit))
  }

  const absolute = isAbsolute(entry) ? entry : resolve(baseDir, entry)
  if (existsSync(absolute)) {
    // A directory is what people pass when a plugin is a folder (--components ./plugins/rating),
    // so resolve it the way Node would instead of handing a directory to import()
    return statSync(absolute).isDirectory() ? [directoryEntry(absolute)] : [absolute]
  }

  try {
    const req = createRequire(join(baseDir, 'noop.js'))
    return [req.resolve(entry)]
  } catch {
    throw new DesignMockdownError(
      `cannot find component plugin "${entry}"`,
      undefined,
      `looked for ${absolute}, and for a module named "${entry}" from ${baseDir}`,
    )
  }
}

function normalize(mod: PluginModule, file: string): ComponentPlugin[] {
  const raw = mod.default ?? mod.components
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []
  if (!list.length) {
    throw new DesignMockdownError(
      `${file} exports no component`,
      undefined,
      'export default a component object, or an array of them',
    )
  }
  for (const def of list) {
    if (!def || typeof def !== 'object' || typeof def.name !== 'string') {
      throw new DesignMockdownError(
        `${file} exports something that is not a component`,
        undefined,
        'a plugin is an object with at least { name, render }',
      )
    }
  }
  return list
}

/**
 * Import and register every entry.
 *
 * Loading is sequential on purpose: plugins may extend each other (`extends: 'rating'`), so the
 * order the author lists them in is meaningful and must not be raced by `Promise.all`.
 */
export async function loadPlugins(entries: string[], opts: { baseDir: string }): Promise<LoadPluginsResult> {
  const out: LoadPluginsResult = { loaded: [], components: [] }

  for (const entry of entries) {
    for (const file of resolveEntry(entry, opts.baseDir)) {
      const key = fileKey(file)
      if (out.loaded.includes(file)) continue
      // Already loaded by an earlier call (config and flag naming the same plugin) and still
      // registered: nothing to do. A file whose components were unregistered loads again.
      const registered = LOADED.get(key)
      if (registered && registered.every((name) => hasComponent(name))) continue

      let mod: PluginModule
      try {
        mod = (await import(pathToFileURL(file).href)) as PluginModule
      } catch (e) {
        const detail = e instanceof Error ? e.message : String(e)
        throw new DesignMockdownError(
          `failed to load component plugin ${file}`,
          undefined,
          detail,
        )
      }

      const defs = normalize(mod, file)
      registerComponents(defs)
      LOADED.set(key, defs.map((d) => d.name))
      out.loaded.push(file)
      out.components.push(...defs.map((d) => d.name))
    }
  }

  return out
}
