// Verifies rasterize's argv construction and output guard against a stub converter on PATH.
// The real converters are not installed on this machine, so the wire format is checked with a fake.
// The stub is a Node script rather than a shell script so it works on Windows too.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const isWin = process.platform === 'win32'

/**
 * Write a stub converter that records its argv and writes a magic-numbered file.
 *
 * A `.cmd` shim on Windows and a shell script elsewhere, both delegating to the same Node stub so
 * the recorded argv is identical on every platform.
 */
function makeStub(name: string, magic: number[], mode: 'ok' | 'silent'): { dir: string; log: string } {
  const dir = mkdtempSync(join(tmpdir(), 'designmockdown-stub-'))
  const log = join(dir, 'argv.log')
  const stubJs = join(dir, 'stub.mjs')
  // The output path is the last argument ending in the target extension: rsvg-convert's png form is
  // `-o <out> <in>`, so the last argv entry is the input, not the output.
  const writeOutput = `const out = [...argv].reverse().find((a) => /\\.(png|pdf)$/i.test(a))\nif (out) fs.writeFileSync(out, Buffer.from([${magic.join(',')}]))`
  writeFileSync(
    stubJs,
    [
      "import fs from 'node:fs'",
      'const argv = process.argv.slice(2)',
      `fs.writeFileSync(${JSON.stringify(log)}, argv.join(' '))`,
      mode === 'silent' ? '// silent: exits 0 and writes nothing' : writeOutput,
    ].join('\n'),
    'utf8',
  )

  if (isWin) {
    // A .cmd shim: %* forwards every argument, and the last one is the output path
    writeFileSync(join(dir, `${name}.cmd`), `@echo off\r\nnode "${stubJs}" %*\r\n`, 'utf8')
  } else {
    const sh = join(dir, name)
    writeFileSync(sh, `#!/bin/sh\nexec node "${stubJs}" "$@"\n`, 'utf8')
    chmodSync(sh, 0o755)
  }
  return { dir, log }
}

/** Run rasterize in a child process with the stub first on PATH */
function runRaster(stubDir: string, format: 'png' | 'pdf', out: string) {
  return spawnSync(
    'node',
    ['-e', `import('./src/export/raster.ts').then(m=>{try{m.rasterize('<svg/>',${JSON.stringify(format)},${JSON.stringify(out)})}catch(e){console.log('THREW:'+e.message.slice(0,120))}})`],
    // cwd must be the project root: the child imports ./src/export/raster.ts by relative path
    { encoding: 'utf8', cwd: process.cwd(), env: { ...process.env, PATH: `${stubDir}${isWin ? ';' : ':'}${process.env.PATH}` } },
  )
}

test('rasterize builds the right argv for rsvg-convert png', () => {
  const stub = makeStub('rsvg-convert', [0x89, 0x50, 0x4e, 0x47], 'ok')
  const out = join(stub.dir, 'page.png')
  try {
    const r = runRaster(stub.dir, 'png', out)
    assert.equal(r.status, 0, r.stderr)
    assert.ok(existsSync(out), 'the stub must have written the output')
    assert.equal(readFileSync(out).subarray(0, 4).toString('latin1'), '\x89PNG')
    const argv = readFileSync(stub.log, 'utf8').trim()
    // rsvg-convert png form is `-o <out> <in>`
    assert.match(argv, /^-o /, `unexpected argv: ${argv}`)
    assert.ok(argv.includes('page.svg'), 'the input SVG path must be passed')
  } finally {
    rmSync(stub.dir, { recursive: true, force: true })
  }
})

test('rasterize builds the right argv for rsvg-convert pdf', () => {
  const stub = makeStub('rsvg-convert', [...'%PDF-'].map((c) => c.charCodeAt(0)), 'ok')
  const out = join(stub.dir, 'page.pdf')
  try {
    const r = runRaster(stub.dir, 'pdf', out)
    assert.equal(r.status, 0, r.stderr)
    const argv = readFileSync(stub.log, 'utf8').trim()
    // rsvg-convert pdf form is `-f pdf -o <out> <in>`
    assert.match(argv, /^-f pdf -o /, `unexpected argv: ${argv}`)
  } finally {
    rmSync(stub.dir, { recursive: true, force: true })
  }
})

test('rasterize builds the right argv for inkscape', () => {
  const stub = makeStub('inkscape', [0x89, 0x50, 0x4e, 0x47], 'ok')
  const out = join(stub.dir, 'page.png')
  try {
    const r = runRaster(stub.dir, 'png', out)
    assert.equal(r.status, 0, r.stderr)
    const argv = readFileSync(stub.log, 'utf8').trim()
    // inkscape form is `<in> --export-type=png --export-filename <out>`
    assert.match(argv, /--export-type=png --export-filename /, `unexpected argv: ${argv}`)
  } finally {
    rmSync(stub.dir, { recursive: true, force: true })
  }
})

test('rasterize builds the right argv for cairosvg', () => {
  const stub = makeStub('cairosvg', [0x89, 0x50, 0x4e, 0x47], 'ok')
  const out = join(stub.dir, 'page.png')
  try {
    const r = runRaster(stub.dir, 'png', out)
    assert.equal(r.status, 0, r.stderr)
    const argv = readFileSync(stub.log, 'utf8').trim()
    // cairosvg form is `-f png -o <out> <in>`
    assert.match(argv, /^-f png -o /, `unexpected argv: ${argv}`)
  } finally {
    rmSync(stub.dir, { recursive: true, force: true })
  }
})

test('rasterize reports a converter that exits 0 but writes nothing', () => {
  const stub = makeStub('rsvg-convert', [], 'silent')
  const out = join(stub.dir, 'page.png')
  try {
    const r = runRaster(stub.dir, 'png', out)
    if (r.status !== 0) assert.fail(`child failed: ${r.stderr}`)
    assert.match(r.stdout, /THREW:.*wrote no output/, `unexpected stdout: ${r.stdout}`)
  } finally {
    // Kept on purpose when the assertion fails, so the generated stub can be inspected
    if (process.env.DM_KEEP_STUB !== '1') rmSync(stub.dir, { recursive: true, force: true })
  }
})

test('the stub mechanism itself works', () => {
  // Guards the harness: if the stub cannot write a file, the tests above would pass vacuously
  const stub = makeStub('rsvg-convert', [1, 2, 3, 4], 'ok')
  const out = join(stub.dir, 'x.png')
  try {
    const r = runRaster(stub.dir, 'png', out)
    assert.equal(r.status, 0, r.stderr)
    assert.ok(existsSync(out), 'the stub must write the output file')
    assert.deepEqual([...readFileSync(out)], [1, 2, 3, 4])
  } finally {
    rmSync(stub.dir, { recursive: true, force: true })
  }
})
