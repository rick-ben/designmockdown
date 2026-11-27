import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { loadAsset, looksLikeAsset, clearAssetCache } from '../src/render/assets.ts'
import { hasIcon, iconCount, iconSvg } from '../src/components/icons.ts'

const EXAMPLES = new URL('../examples/', import.meta.url)
// loadAsset needs a real directory, not a URL: CI runs on Linux, so no 'W:/...' literal may survive
const EXAMPLES_DIR = fileURLToPath(EXAMPLES)

function render(source: string, baseDir = EXAMPLES_DIR): string {
  const page = parse(source, 'test.dm')
  const { theme, canvas } = resolve(page)
  return renderSvg(page, theme, canvas, { baseDir })
}

test('bootstrap-icons is installed and loadable', () => {
  assert.ok(iconCount() > 1000, `expected thousands of icons, got ${iconCount()}`)
  assert.ok(hasIcon('bell'), 'bell should exist')
  assert.ok(hasIcon('search'), 'search should exist')
  assert.ok(!hasIcon('definitely-not-an-icon'), 'a missing icon should return false')
})

test('icon renders inline with the requested color and size', () => {
  const svg = iconSvg('bell', 24, '#FF0000')
  assert.ok(svg, 'should produce an icon')
  assert.match(svg!, /transform="scale\(1\.5\)"/, '24px / 16px viewBox = scale 1.5')
  assert.match(svg!, /fill="#FF0000"/, 'the color must reach the group')
  assert.match(svg!, /<path d=/, 'the bootstrap-icons path must be inlined')
})

test('icon name comes from content or the name attribute', () => {
  const svg = render('@page Page\n\n@row\n  @icon bell {size=24, color=brand}\n  @icon {name=search, size=24}')
  assert.match(svg, /scale\(1\.5\)/, 'both icons should render at 24px')
  assert.ok(svg.includes('M8 16a2'), 'the bell path should appear')
  assert.ok(svg.includes('M11.742 10.34'), 'the search path should appear')
})

test('unknown icon falls back instead of vanishing', () => {
  const svg = render('@page Page\n\n@icon {name=nope-not-real, size=24}')
  assert.match(svg, />\?</, 'a missing icon must draw a placeholder')
})

test('local png is embedded as a base64 data URI', () => {
  clearAssetCache()
  const asset = loadAsset('./assets/avatar.png', EXAMPLES_DIR)
  assert.ok(asset, 'avatar.png should load')
  assert.equal(asset!.kind, 'raster')
  assert.match(asset!.href, /^data:image\/png;base64,/, 'must be a self-contained data URI')
  // Verify base64 decodes back to the original file
  const b64 = asset!.href.slice('data:image/png;base64,'.length)
  const original = readFileSync(new URL('assets/avatar.png', EXAMPLES))
  assert.equal(Buffer.from(b64, 'base64').equals(original), true, 'base64 must round-trip back to the original file')
})

test('local svg is inlined so it can follow the theme color', () => {
  clearAssetCache()
  const asset = loadAsset('./assets/logo.svg', EXAMPLES_DIR)
  assert.ok(asset)
  assert.equal(asset!.kind, 'svg')
  assert.ok(asset!.body, 'an SVG must return its content without the outer tag')
  assert.match(asset!.body!, /currentColor/, 'the logo uses currentColor so it can be recolored')
  assert.equal(asset!.viewBox, '0 0 32 32')
})

test('missing file is reported, not silently dropped', () => {
  clearAssetCache()
  assert.equal(loadAsset('./assets/nope.png', EXAMPLES_DIR), undefined)
  const svg = render('@page Page\n\n@image {src=./assets/nope.png, w=100, h=100}')
  assert.ok(svg.includes('image missing'), 'a missing file must be drawn')
})

test('image component renders the picture with rounded clipping', () => {
  const svg = render('@page Page\n\n@image {src=./assets/cover.png, w=320, h=180, rounded=lg}')
  assert.match(svg, /<image href="data:image\/png;base64,/, 'the image should be inlined')
  assert.match(svg, /preserveAspectRatio="xMidYMid slice"/, 'should crop with cover')
  assert.match(svg, /clip-path="url\(#ic-/, 'should clip to the radius')
})

test('icon component accepts an image path', () => {
  const svg = render('@page Page\n\n@icon {src=./assets/logo.svg, size=32, color=brand}')
  assert.match(svg, /scale\(1\)/, '32px / 32px viewBox = scale 1')
  assert.match(svg, /fill="#4F6EF7"/, 'the SVG icon must follow color')
  assert.ok(svg.includes('M16 2 30 10v12L16 30 2 22V10z'), 'the logo path should be inlined')
})

test('bg accepts an image path on any component', () => {
  const svg = render('@page Page\n\n@box {w=200, h=110, rounded=lg, bg=./assets/cover.png}')
  assert.match(svg, /<image href="data:image\/png;base64,/, 'the bg image must be drawn')
  // Once the image takes over bg, the component must not paint a solid background over it
  assert.ok(!/fill="#EEF1F8"/.test(svg), 'a solid bg must not cover the image')
})

test('front-matter bg can be an image covering the whole canvas', () => {
  const svg = render('---\ncanvas: desktop\nbg: ./assets/cover.png\n---\n\n@page Page')
  assert.match(svg, /<clipPath id="ic-page"><rect x="0" y="0" width="1440" height="900"/, 'the page background must cover the canvas')
})

test('remote urls pass through untouched', () => {
  assert.equal(looksLikeAsset('https://a.com/b.png'), true)
  assert.equal(looksLikeAsset('http://a.com/b.png'), true)
  assert.equal(looksLikeAsset('data:image/png;base64,xxx'), true)
  assert.equal(looksLikeAsset('./a/b.png'), true)
  // A token name must not be mistaken for an image
  assert.equal(looksLikeAsset('brand'), false)
  assert.equal(looksLikeAsset('surface-2'), false)
  assert.equal(looksLikeAsset('#4F6EF7'), false)

  const svg = render('@page Page\n\n@image {src=https://example.com/a.png, w=100, h=100}')
  assert.match(svg, /<image href="https:\/\/example\.com\/a\.png"/, 'remote urls pass through untouched')
})

test('bg image is drawn inside the box own translate group', () => {
  // Regression: the bg image was once drawn before <g transform>, using the parent coordinate system,
  // so only the first box at x=0 looked right and the rest landed in the top-left corner
  const svg = render(
    '@page Page\n\n@row {gap=16}\n' +
      '  @box {w=200, h=110, rounded=lg, bg=./assets/cover.png}\n' +
      '  @box {w=200, h=110, rounded=lg, bg=./assets/cover.png, bw=2, border=brand}\n' +
      '  @box {w=200, h=110, rounded=full, bg=./assets/avatar.png}',
  )
  // Every box's image must sit immediately after its own translate
  const groups = [...svg.matchAll(/<g transform="translate\(([\d.]+),([\d.]+)\)"><defs><clipPath/g)]
  assert.equal(groups.length, 3, `all three boxes should inline the image, got ${groups.length}`)
  const xs = groups.map((g) => Number(g[1])).sort((a, b) => a - b)
  assert.deepEqual(xs, [0, 216, 432], `images should sit at 0/216/432, got ${xs.join('/')}`)
})

test('the assets example renders end to end', () => {
  const source = readFileSync(new URL('../examples/assets.dm', import.meta.url), 'utf8')
  const page = parse(source, 'assets.dm')
  const { theme, canvas, warnings } = resolve(page)
  const svg = renderSvg(page, theme, canvas, { baseDir: EXAMPLES_DIR })
  assert.equal(warnings.length, 0, warnings.join('; '))
  assert.ok(svg.includes('data:image/png;base64,'), 'the local image should be inlined')
  assert.ok(svg.includes('M8 16a2'), 'the bootstrap icon should be inlined')
})


test('a rewritten image is picked up without clearing the whole cache', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mk-asset-'))
  const file = join(dir, 'pic.png')
  writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]))
  try {
    const first = loadAsset('./pic.png', dir)
    // Same file, same mtime: the second call must hit the cache (same object identity)
    assert.equal(loadAsset('./pic.png', dir), first)

    // A different size changes the key, so the new bytes are read even though the path is the same
    writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9, 9, 9]))
    const second = loadAsset('./pic.png', dir)
    assert.notEqual(second, first)
    assert.ok(second && second.href !== first!.href, 'the new bytes must produce a different data URI')

    // Missing files are cached as misses, and appear as soon as they exist
    const ghost = loadAsset('./ghost.png', dir)
    assert.equal(ghost, undefined)
    writeFileSync(join(dir, 'ghost.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 7]))
    assert.ok(loadAsset('./ghost.png', dir)?.href.startsWith('data:image/png;base64,'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
    clearAssetCache()
  }
})