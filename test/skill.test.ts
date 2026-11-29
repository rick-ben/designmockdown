import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { resolve } from '../src/core/resolver.ts'
import { parseDocument } from '../src/core/parser.ts'
import { renderSvg } from '../src/render/svg.ts'
import { renderSkillReference } from '../src/output/docs.ts'
import { installSkill, skillDir } from '../src/skill/install.ts'
import { componentNames } from '../src/components/registry.ts'

/**
 * The skill is what an agent reads before writing a .dm file, so its code has the same status as
 * the language itself: every snippet must execute and every `@name` it mentions must exist.
 * A skill that teaches a component that was renamed is worse than no skill at all.
 */

const DIR = 'skills/designmockdown'
const SKILL = `${DIR}/SKILL.md`
const REFERENCE = `${DIR}/references/REFERENCE.md`

/** Keywords that are not components: `@page` is syntax, `@row` is a component */
const KEYWORDS = ['page', 'section', 'theme', 'define', 'state', 'anim', 'if', 'for']

function frontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  assert.ok(match, 'SKILL.md must start with YAML frontmatter')
  const fields: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(':')
    if (at > 0) fields[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return fields
}

/** Every ```designmockdown block, in order */
function examples(text: string): string[] {
  return [...text.matchAll(/```designmockdown\r?\n([\s\S]*?)```/g)].map((m) => m[1].trimEnd())
}

/** A bare snippet becomes a page body, exactly like the CLI examples read */
function asDocument(snippet: string): string {
  if (/^(---|@define|@page)/.test(snippet)) return snippet
  return ['@page t', ...snippet.split('\n').map((line) => `  ${line}`)].join('\n')
}

test('the skill has the frontmatter NearWork needs to load it', () => {
  const fields = frontmatter(readFileSync(SKILL, 'utf8'))
  assert.equal(fields.name, 'designmockdown')
  assert.equal(fields.name, dirname(SKILL).split('/').pop(), 'name must match its directory')
  assert.ok((fields.description ?? '').length > 40, 'description is the trigger text; keep it specific')
  assert.match(fields.description ?? '', /REFERENCE\.md/, 'tell the agent where the facts live')
  assert.ok(existsSync(REFERENCE), 'the skill must ship its reference under references/')
})

test('every snippet in the skill parses and renders', () => {
  const snippets = examples(readFileSync(SKILL, 'utf8'))
  assert.ok(snippets.length >= 5, 'the skill should carry runnable recipes')
  for (const snippet of snippets) {
    const doc = parseDocument(asDocument(snippet), 'skill.dm')
    assert.ok(doc.pages.length > 0, `snippet produced no page:\n${snippet}`)
    for (const page of doc.pages) {
      const result = resolve(page)
      const errors = result.diagnostics.filter((d) => d.severity === 'error')
      assert.deepEqual(errors, [], `snippet failed to resolve:\n${snippet}`)
      assert.ok(renderSvg(result.page, result.theme, result.canvas).startsWith('<svg'))
    }
  }
})

test('every @name the skill mentions is a real component or keyword', () => {
  const allowed = new Set([...componentNames(), ...KEYWORDS])
  const text = readFileSync(SKILL, 'utf8')
  const unknown = [...new Set([...text.matchAll(/@([a-z][a-z0-9-]*)/g)].map((m) => m[1]))].filter(
    (name) => !allowed.has(name),
  )
  assert.deepEqual(unknown, [], 'the skill teaches components that do not exist')
})

test('the committed skill reference matches the generator', () => {
  assert.equal(
    readFileSync(REFERENCE, 'utf8'),
    renderSkillReference(),
    `${REFERENCE} is stale: run "node src/cli.ts docs"`,
  )
})

test('the skill reference lists every builtin component', () => {
  const text = readFileSync(REFERENCE, 'utf8')
  for (const name of componentNames()) assert.ok(text.includes(`\`@${name}\``), `REFERENCE.md is missing @${name}`)
})

test('install copies the skill, and replaces a previous copy instead of nesting', () => {
  // The package ships the skill, so `npx designmockdown skill install` must work without the repo
  const tmp = mkdtempSync(join(tmpdir(), 'dm-skill-'))
  try {
    const first = installSkill(tmp)
    assert.equal(first.linked, false, 'copying is the default: a link into node_modules would dangle')
    for (const file of ['SKILL.md', 'references/REFERENCE.md']) {
      assert.equal(readFileSync(join(first.target, file), 'utf8'), readFileSync(join(skillDir(), file), 'utf8'))
    }
    const second = installSkill(tmp)
    assert.equal(second.target, first.target)
    assert.deepEqual(readdirSync(second.target).sort(), ['SKILL.md', 'references'])
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('install refuses to wipe a directory that is not a skill', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dm-skill-'))
  try {
    mkdirSync(join(tmp, 'designmockdown'))
    writeFileSync(join(tmp, 'designmockdown', 'notes.txt'), 'mine')
    assert.throws(() => installSkill(tmp), /refusing to touch it/)
    assert.ok(existsSync(join(tmp, 'designmockdown', 'notes.txt')), 'the user file must survive')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('linking is what this repository uses, so edits take effect without reinstalling', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dm-skill-'))
  try {
    const result = installSkill(tmp, { link: true })
    // A platform without junctions/symlinks falls back to a copy: still correct, just not live
    if (result.linked) assert.ok(lstatSync(result.target).isSymbolicLink())
    assert.ok(readFileSync(join(result.target, 'SKILL.md'), 'utf8').startsWith('---'))
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('the skill command prints the bundled path and installs where asked', () => {
  const run = (args: string[]) =>
    spawnSync(process.execPath, ['src/cli.ts', ...args], { cwd: process.cwd(), encoding: 'utf8' })

  const bundled = run(['skill'])
  assert.equal(bundled.status, 0, bundled.stderr)
  assert.equal(bundled.stdout.trim().split('\n')[0], skillDir())

  const tmp = mkdtempSync(join(tmpdir(), 'dm-skill-'))
  try {
    const install = run(['skill', 'install', '--dir', tmp])
    assert.equal(install.status, 0, install.stderr)
    assert.match(install.stdout, /copied/)
    assert.ok(existsSync(join(tmp, 'designmockdown', 'references', 'REFERENCE.md')))
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }

  const unknown = run(['skill', 'delete'])
  assert.equal(unknown.status, 2, 'an unknown subcommand is a usage error')
})
