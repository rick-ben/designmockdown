/**
 * The skill ships inside the package (`skills/designmockdown`), and this module moves it into a
 * directory an agent actually watches.
 *
 * Two decisions worth keeping:
 *
 * - **Copy by default, link on request.** A package install is read-only in practice (npm replaces
 *   the directory on update), so a link from `~/.LingXi/skills` into `node_modules` would dangle
 *   after the next `npm i`. Inside this repository the opposite is true: linking means editing
 *   `SKILL.md` takes effect in the next session instead of silently ageing a copy.
 * - **Only remove what looks like ours.** An existing directory is replaced only when it holds a
 *   `SKILL.md`; anything else means the user put it there, and the install stops.
 */

import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { packageRootOf } from '../paths.ts'

export const SKILL_NAME = 'designmockdown'

/**
 * Files the skill needs, relative to the skill directory; anything else there is not part of the
 * contract. The generated facts live in `references/`, the layout an agent looks for.
 */
const FILES = ['SKILL.md', 'references/REFERENCE.md'] as const

/** Where the shipped skill lives - inside the package, so `npm i designmockdown` carries it too */
export function skillDir(): string {
  return join(packageRootOf(import.meta.url), 'skills', SKILL_NAME)
}

/** NearWork reads `$LINGXI_HOME/skills`; a single repository can keep its own under `.lingxi/skills` */
export function defaultSkillsDir(project: boolean): string {
  if (project) return resolve(process.cwd(), '.lingxi', 'skills')
  const home = process.env.LINGXI_HOME ?? join(homedir(), '.LingXi')
  return join(home, 'skills')
}

export interface InstallResult {
  /** The skill directory an agent reads */
  target: string
  /** True when a junction/symlink was made, false when the files were copied */
  linked: boolean
}

function exists(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

function clearTarget(target: string): void {
  if (!exists(target)) return
  if (lstatSync(target).isSymbolicLink()) {
    rmSync(target, { force: true })
    return
  }
  if (!lstatSync(target).isDirectory()) {
    throw new Error(`${target} exists and is not a directory; refusing to touch it`)
  }
  if (!existsSync(join(target, 'SKILL.md'))) {
    throw new Error(`${target} exists and does not look like an installed skill; refusing to touch it`)
  }
  rmSync(target, { recursive: true, force: true })
}

function link(source: string, target: string): boolean {
  try {
    // A junction works without elevation on Windows; a symlink does not
    if (process.platform === 'win32') execFileSync('cmd', ['/c', 'mklink', '/J', target, source], { stdio: 'pipe' })
    else symlinkSync(source, target, 'dir')
    return true
  } catch {
    return false
  }
}

export function installSkill(targetDir: string, opts: { link?: boolean } = {}): InstallResult {
  const source = skillDir()
  if (!existsSync(join(source, 'SKILL.md'))) throw new Error(`the package is missing its skill at ${source}`)

  mkdirSync(targetDir, { recursive: true })
  const target = join(targetDir, SKILL_NAME)
  clearTarget(target)

  const linked = opts.link === true ? link(source, target) : false
  if (!linked) {
    for (const file of FILES) {
      mkdirSync(dirname(join(target, file)), { recursive: true })
      copyFileSync(join(source, file), join(target, file))
    }
  }

  // Verify through the target path: a link that resolves nowhere would still look installed
  if (!readFileSync(join(target, 'SKILL.md'), 'utf8').startsWith('---')) {
    throw new Error('installed SKILL.md does not look like a skill')
  }
  return { target, linked }
}
