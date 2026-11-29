/**
 * Copy bootstrap-icons into `dist/icons` as the last step of `npm run build`.
 *
 * The published package carries its own icon set so that a consumer never depends on how a bundler
 * or a package manager resolved `bootstrap-icons` (see `src/components/icons.ts` for why a silent
 * miss there is unacceptable). `dist/icons` is git-ignored: it is rebuilt from the installed
 * bootstrap-icons, whose version is pinned in package.json, so the copy cannot drift from what the
 * tests exercise.
 *
 *   node scripts/sync-icons.mjs               # build: (re)write dist/icons
 *   node scripts/sync-icons.mjs --check      # verify only, for CI or a post-build gate
 *   node scripts/sync-icons.mjs --out <dir>  # write elsewhere; the tests use a temp dir, because
 *                                            # rewriting dist/icons while other test processes read
 *                                            # it hands them a half-copied set
 *
 * Either mode fails when the copy is short or stale: a package without its icons must not ship.
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Below this the copy is broken rather than merely different: bootstrap-icons ships ~2078 icons */
const MIN_ICONS = 2000

const root = fileURLToPath(new URL('..', import.meta.url))
const checkOnly = process.argv.includes('--check')
const outArg = process.argv.indexOf('--out')
const target =
  outArg > 0 && process.argv[outArg + 1] ? resolve(process.argv[outArg + 1]) : join(root, 'dist', 'icons')

function fail(message, hint) {
  process.stderr.write(`sync-icons: ${message}\n${hint ? `  ${hint}\n` : ''}`)
  process.exit(1)
}

/** Where the installed icon set lives; resolving through the package keeps pnpm layouts working */
function sourceDir() {
  try {
    const req = createRequire(import.meta.url)
    return join(dirname(req.resolve('bootstrap-icons/package.json')), 'icons')
  } catch {
    return fail('bootstrap-icons is not installed', 'run "npm install" first')
  }
}

/** `name:size` for every .svg in a directory, so a truncated copy is caught as well as a missing one */
function fingerprint(dir) {
  const out = new Set()
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.svg')) continue
    out.add(`${name}:${statSync(join(dir, name)).size}`)
  }
  return out
}

const source = sourceDir()
if (!existsSync(source)) fail(`${source} does not exist`, 'the bootstrap-icons install is incomplete')

const sourceIcons = [...readdirSync(source)].filter((f) => f.endsWith('.svg')).sort()
if (sourceIcons.length < MIN_ICONS) {
  fail(`only ${sourceIcons.length} icons in ${source}`, `expected at least ${MIN_ICONS}`)
}

if (!checkOnly) {
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  for (const name of sourceIcons) copyFileSync(join(source, name), join(target, name))
}

if (!existsSync(target)) fail(`${target} is missing`, 'run "npm run icons:sync"')

const copied = fingerprint(target)
const expected = fingerprint(source)
const missing = [...expected].filter((entry) => !copied.has(entry))
if (missing.length > 0) {
  fail(
    `${target} is out of date (${missing.length} of ${expected.size} icons missing or wrong)`,
    `first mismatch: ${missing[0]?.split(':')[0]} - run "npm run icons:sync"`,
  )
}

process.stdout.write(
  checkOnly
    ? `icons: ${target} is up to date (${copied.size} icons)\n`
    : `icons: copied ${copied.size} icons -> ${target}\n`,
)
