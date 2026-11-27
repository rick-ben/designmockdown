import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve as pathResolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { findConfigFile, loadConfig } from '../src/components/config.ts'
import { loadPlugins } from '../src/components/plugin.ts'
import { hasComponent, resetComponents } from '../src/components/registry.ts'
import { DesignMockdownError } from '../src/core/errors.ts'

const PLUGIN_SRC = `export default {
  name: 'rating',
  defaults: { value: 4 },
  intrinsic: () => ({ width: 40, height: 16 }),
  render: () => '<g data-rating="4"></g>',
}
`

const DOC_SRC = `---
width: 300
height: 200
---

@page P

@rating
`

/** A throwaway project tree; removed when the test ends */
function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'dm-plugin-'))
  for (const [name, content] of Object.entries(files)) {
    const full = join(dir, name)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
  return dir
}

function cleanup(dir: string): void {
  resetComponents()
  rmSync(dir, { recursive: true, force: true })
}

test('config lookup walks up from a subdirectory', () => {
  const dir = project({
    'designmockdown.config.ts': 'export default { components: [] }\n',
    'src/app/deep/.keep': '',
  })
  try {
    assert.equal(findConfigFile(join(dir, 'src/app/deep')), join(dir, 'designmockdown.config.ts'))
  } finally {
    cleanup(dir)
  }
})

test('config lookup stops at the repository root', () => {
  // A config above the .git belongs to something else: picking it up would let a home-directory
  // file change what an unrelated checkout considers valid
  const dir = project({
    'designmockdown.config.ts': 'export default { components: [] }\n',
    'repo/.git/HEAD': '',
    'repo/src/.keep': '',
  })
  try {
    assert.equal(findConfigFile(join(dir, 'repo/src')), null)
  } finally {
    cleanup(dir)
  }
})

test('a config in the starting directory wins over the .git boundary', () => {
  const dir = project({
    '.git/HEAD': '',
    'designmockdown.config.ts': 'export default { components: [] }\n',
  })
  try {
    assert.equal(findConfigFile(dir), join(dir, 'designmockdown.config.ts'))
  } finally {
    cleanup(dir)
  }
})

test('loadConfig reads a TypeScript config', async () => {
  const dir = project({
    'designmockdown.config.ts': `export default { components: ['./plugins/rating/index.ts'] }\n`,
  })
  try {
    const config = await loadConfig(dir)
    assert.ok(config)
    assert.deepEqual(config.components, ['./plugins/rating/index.ts'])
    assert.equal(config.file, join(dir, 'designmockdown.config.ts'))
  } finally {
    cleanup(dir)
  }
})

test('loadConfig reads a JSON config', async () => {
  const dir = project({ 'designmockdown.config.json': '{ "components": ["./a.ts"] }\n' })
  try {
    assert.deepEqual((await loadConfig(dir))?.components, ['./a.ts'])
  } finally {
    cleanup(dir)
  }
})

test('unknown config keys are reported, not silently accepted', async () => {
  const dir = project({ 'designmockdown.config.ts': `export default { components: [], component: [] }\n` })
  const warned: string[] = []
  try {
    const config = await loadConfig(dir, (m) => warned.push(m))
    assert.deepEqual(config?.components, [])
    assert.equal(warned.length, 1)
    assert.match(warned[0], /ignoring unknown key "component"/)
  } finally {
    cleanup(dir)
  }
})

test('a malformed components list is refused', async () => {
  const dir = project({ 'designmockdown.config.ts': `export default { components: './a.ts' }\n` })
  try {
    await assert.rejects(loadConfig(dir), /"components" must be an array of strings/)
  } finally {
    cleanup(dir)
  }
})

test('loadPlugins imports a relative path and registers what it exports', async () => {
  const dir = project({ 'rating.ts': PLUGIN_SRC })
  try {
    const result = await loadPlugins(['./rating.ts'], { baseDir: dir })
    assert.deepEqual(result.components, ['rating'])
    assert.equal(result.loaded.length, 1)
    assert.ok(hasComponent('rating'))
  } finally {
    cleanup(dir)
  }
})

test('loadPlugins expands a glob', async () => {
  const dir = project({ 'plugins/rating.ts': PLUGIN_SRC })
  try {
    const result = await loadPlugins(['plugins/*.ts'], { baseDir: dir })
    assert.deepEqual(result.components, ['rating'])
  } finally {
    cleanup(dir)
  }
})

test('loadPlugins ignores a file it has already loaded', async () => {
  const dir = project({ 'plugins/rating.ts': PLUGIN_SRC })
  try {
    const result = await loadPlugins(['plugins/*.ts', './plugins/rating.ts'], { baseDir: dir })
    assert.equal(result.loaded.length, 1, 'the same plugin listed twice must not register twice')
  } finally {
    cleanup(dir)
  }
})

test('a module that exports nothing is a clear error', async () => {
  const dir = project({ 'empty.ts': 'export const nope = 1\n' })
  try {
    await assert.rejects(loadPlugins(['./empty.ts'], { baseDir: dir }), /exports no component/)
  } finally {
    cleanup(dir)
  }
})

test('a missing plugin names both places that were tried', async () => {
  const dir = project({ '.keep': '' })
  try {
    await assert.rejects(
      loadPlugins(['./nope.ts'], { baseDir: dir }),
      (e: unknown) =>
        e instanceof DesignMockdownError &&
        /cannot find component plugin "\.\/nope\.ts"/.test(e.message) &&
        /looked for .*nope\.ts, and for a module named/.test(e.hint ?? ''),
    )
  } finally {
    cleanup(dir)
  }
})

test('the CLI loads a plugin and then accepts the document that uses it', () => {
  const dir = project({ 'rating.ts': PLUGIN_SRC, 'doc.dm': DOC_SRC })
  const cli = pathResolve('src/cli.ts')
  try {
    const ok = spawnSync(process.execPath, [cli, 'check', 'doc.dm', '--components', './rating.ts', '--no-config'], {
      cwd: dir,
      encoding: 'utf8',
    })
    assert.equal(ok.status, 0, ok.stderr)
    assert.match(ok.stdout, /OK doc\.dm/)

    const without = spawnSync(process.execPath, [cli, 'check', 'doc.dm', '--no-config'], {
      cwd: dir,
      encoding: 'utf8',
    })
    assert.equal(without.status, 1, 'without the plugin the document must fail')
    assert.match(without.stdout + without.stderr, /unknown component "@rating"/)
  } finally {
    cleanup(dir)
  }
})

test('the CLI reports a bad plugin entry with exit code 2', () => {
  const dir = project({ 'doc.dm': DOC_SRC })
  const cli = pathResolve('src/cli.ts')
  try {
    const run = spawnSync(process.execPath, [cli, 'check', 'doc.dm', '--components', './missing.ts', '--no-config'], {
      cwd: dir,
      encoding: 'utf8',
    })
    assert.equal(run.status, 2, 'a bad plugin is a usage error, not a document error')
    assert.match(run.stdout + run.stderr, /cannot find component plugin/)
  } finally {
    cleanup(dir)
  }
})

test('the CLI finds the config above the working directory', () => {
  const dir = project({
    'designmockdown.config.ts': `export default { components: ['./rating.ts'] }\n`,
    'rating.ts': PLUGIN_SRC,
    'pages/doc.dm': DOC_SRC,
  })
  const cli = pathResolve('src/cli.ts')
  try {
    const found = spawnSync(process.execPath, [cli, 'check', 'doc.dm'], { cwd: join(dir, 'pages'), encoding: 'utf8' })
    assert.equal(found.status, 0, found.stdout + found.stderr)

    const skipped = spawnSync(process.execPath, [cli, 'check', 'doc.dm', '--no-config'], {
      cwd: join(dir, 'pages'),
      encoding: 'utf8',
    })
    assert.equal(skipped.status, 1, '--no-config must ignore the file above')
  } finally {
    cleanup(dir)
  }
})

test('a plugin directory resolves its entry the way Node would', async () => {
  const dir = project({ 'rating/index.ts': PLUGIN_SRC })
  try {
    const result = await loadPlugins(['./rating'], { baseDir: dir })
    assert.deepEqual(result.components, ['rating'])
  } finally {
    cleanup(dir)
  }
})

test('a plugin directory may point at its entry through package.json', async () => {
  const dir = project({
    'rating/main.ts': PLUGIN_SRC,
    // "type": "module" keeps Node from warning about an ambiguous module type while testing
    'rating/package.json': '{ "type": "module", "exports": { ".": "./main.ts" } }\n',
  })
  try {
    assert.deepEqual((await loadPlugins(['./rating'], { baseDir: dir })).components, ['rating'])
  } finally {
    cleanup(dir)
  }
})

test('a plugin directory with no entry says what to add', async () => {
  const dir = project({ 'rating/README.md': '# nothing here\n' })
  try {
    await assert.rejects(loadPlugins(['./rating'], { baseDir: dir }), /has no entry/)
  } finally {
    cleanup(dir)
  }
})

test('one plugin reached as a file and as a directory loads once', async () => {
  // This is the shape the CLI creates: the config names the entry file, the flag names the folder
  const dir = project({ 'rating/index.ts': PLUGIN_SRC })
  try {
    const first = await loadPlugins(['./rating/index.ts'], { baseDir: dir })
    const second = await loadPlugins(['./rating'], { baseDir: dir })
    assert.deepEqual(first.components, ['rating'])
    assert.deepEqual(second.components, [], 'the same file must not register twice')
  } finally {
    cleanup(dir)
  }
})
