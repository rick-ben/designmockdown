import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { converterNames, findConverter, NoConverterError, rasterize } from '../src/export/raster.ts'

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><rect width="120" height="80" fill="#4F6EF7"/><text x="60" y="44" font-size="14" fill="#fff" text-anchor="middle">DesignMockdown</text></svg>`

function tmp(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'designmockdown-raster-test-'))
  return join(dir, name)
}

test('the converter list is ordered by output fidelity', () => {
  // rsvg-convert and resvg first: they are the fastest and the most faithful
  const names = converterNames()
  assert.equal(names[0], 'rsvg-convert')
  assert.equal(names[1], 'resvg')
  assert.ok(names.includes('inkscape'))
  assert.ok(names.includes('magick'))
  assert.ok(names.includes('cairosvg'))
})

test('findConverter returns a real binary or null', () => {
  const c = findConverter()
  if (c === null) return // no converter on this machine; the rest of the suite skips
  assert.ok(converterNames().includes(c.name))
})

test('NoConverterError names every option and its install command', () => {
  const e = new NoConverterError()
  // The message is the whole feature when no converter is installed: it must say what to install
  for (const name of converterNames()) assert.ok(e.message.includes(name), `must mention ${name}`)
  assert.match(e.message, /SVG, HTML, DOM and React export need no extra tools/)
})

test('rasterize throws NoConverterError when no converter exists', () => {
  const c = findConverter()
  if (c) return // a converter is present, so this path cannot be exercised here
  const out = tmp('x.png')
  assert.throws(() => rasterize(SVG, 'png', out), NoConverterError)
})

test('rasterize writes a real PNG when a converter exists', () => {
  const c = findConverter()
  if (!c) return
  const out = tmp('page.png')
  try {
    rasterize(SVG, 'png', out)
    assert.ok(existsSync(out), 'the PNG must exist')
    const bytes = readFileSync(out)
    // The PNG magic number, so a converter that wrote an error page is caught
    assert.equal(bytes[0], 0x89)
    assert.equal(bytes[1], 0x50)
    assert.equal(bytes[2], 0x4e)
    assert.equal(bytes[3], 0x47)
    assert.ok(bytes.length > 100, 'a 120x80 PNG cannot be tiny')
  } finally {
    rmSync(join(out, '..'), { recursive: true, force: true })
  }
})

test('rasterize writes a real PDF when a converter exists', () => {
  const c = findConverter()
  if (!c) return
  const out = tmp('page.pdf')
  try {
    rasterize(SVG, 'pdf', out)
    assert.ok(existsSync(out), 'the PDF must exist')
    const head = readFileSync(out).subarray(0, 5).toString('latin1')
    assert.equal(head, '%PDF-', 'the file must start with the PDF magic')
  } finally {
    rmSync(join(out, '..'), { recursive: true, force: true })
  }
})

test('rasterize cleans up its temp directory', () => {
  const c = findConverter()
  if (!c) return
  const before = new Set(
    // Snapshot the temp dir so a leaked designmockdown-raster-* directory is detectable
    require('node:fs').readdirSync(tmpdir()).filter((f: string) => f.startsWith('designmockdown-raster-')),
  )
  const out = tmp('page.png')
  try {
    rasterize(SVG, 'png', out)
  } finally {
    rmSync(join(out, '..'), { recursive: true, force: true })
  }
  const after = require('node:fs').readdirSync(tmpdir()).filter((f: string) => f.startsWith('designmockdown-raster-'))
  const leaked = after.filter((f: string) => !before.has(f))
  assert.deepEqual(leaked, [], 'no temp directory may survive an export')
})

test('rasterize reports a converter that writes nothing', () => {
  const c = findConverter()
  if (!c) return
  // Point the output at a path inside a non-existent directory: the converter cannot write there,
  // and the guard must turn that into an error rather than a missing file
  const out = join(tmpdir(), 'designmockdown-no-such-dir-xyz', 'page.png')
  assert.throws(() => rasterize(SVG, 'png', out))
})

test('the SVG round-trips through a temp file unchanged', () => {
  // The converter reads a path, so the SVG must survive the write/read cycle byte for byte,
  // otherwise a font-family list with quotes or a Chinese label would be mangled
  const c = findConverter()
  if (!c) return
  const dir = mkdtempSync(join(tmpdir(), 'designmockdown-rt-'))
  try {
    const p = join(dir, 'page.svg')
    writeFileSync(p, SVG, 'utf8')
    assert.equal(readFileSync(p, 'utf8'), SVG)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
