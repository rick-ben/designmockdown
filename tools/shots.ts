/**
 * Re-render the README gallery: every built-in playground example goes through the real
 * layout+SVG pipeline and comes out as docs/screenshots/<slug>.png.
 *
 * Chrome is the only rasteriser available here (Node core has no SVG rasteriser, and the project
 * refuses runtime dependencies), so this shells out to headless Chrome and fails loudly when the
 * binary is missing instead of writing half a gallery.
 *
 * Usage: npm run shots
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { PLAYGROUND_EXAMPLES, renderPlayground } from '../src/playground/index.ts'

const OUT_DIR = 'docs/screenshots'
const TMP_DIR = '.run/shots'

/** One slug per example, in PLAYGROUND_EXAMPLES order; a mismatch means the gallery is stale */
const SLUGS = ['login', 'shop', 'detail', 'dashboard', 'settings', 'form', 'schedule', 'states', 'flow']

const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
].find((p): p is string => Boolean(p) && existsSync(p))

function toUrl(path: string): string {
  return `file:///${resolve(path).replace(/\\/g, '/')}`
}

function shoot(target: string, out: string, width: number, height: number, scale: number): void {
  const res = spawnSync(
    CHROME!,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      `--force-device-scale-factor=${scale}`,
      `--window-size=${width},${height}`,
      '--virtual-time-budget=1500',
      `--screenshot=${resolve(out)}`,
      toUrl(target),
    ],
    { encoding: 'utf8' },
  )
  if (res.status !== 0) throw new Error(`chrome failed for ${out}: ${res.stderr || res.status}`)
}

/** Several pages side by side, with the canvas tint behind them so the frames read as cards */
function compose(pages: { svg: string; width: number; height: number }[]): { html: string; width: number; height: number } {
  const gap = 24
  const pad = 32
  const imgs = pages
    .map((p, i) => {
      writeFileSync(`${TMP_DIR}/page-${i}.svg`, p.svg, 'utf8')
      return `<img src="page-${i}.svg" width="${p.width}" height="${p.height}">`
    })
    .join('')
  const width = pages.reduce((a, p) => a + p.width, 0) + gap * (pages.length - 1) + pad * 2
  const height = Math.max(...pages.map((p) => p.height)) + pad * 2
  return {
    html: `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:${pad}px;background:#EEF1F8;display:flex;gap:${gap}px;align-items:flex-start;font:0/0 a">${imgs}</body>`,
    width,
    height,
  }
}

if (!CHROME) {
  console.error('No Chrome found. Set CHROME=/path/to/chrome and re-run.')
  process.exit(1)
}
if (PLAYGROUND_EXAMPLES.length !== SLUGS.length) {
  console.error(`Expected ${SLUGS.length} examples, got ${PLAYGROUND_EXAMPLES.length} - update SLUGS.`)
  process.exit(1)
}

rmSync(TMP_DIR, { recursive: true, force: true })
mkdirSync(TMP_DIR, { recursive: true })
mkdirSync(OUT_DIR, { recursive: true })

PLAYGROUND_EXAMPLES.forEach((example, i) => {
  const slug = SLUGS[i]
  const rendered = renderPlayground(example.source)
  if (rendered.pages.length > 1) {
    const { html, width, height } = compose(rendered.pages)
    writeFileSync(`${TMP_DIR}/compose-${slug}.html`, html, 'utf8')
    shoot(`${TMP_DIR}/compose-${slug}.html`, `${OUT_DIR}/${slug}.png`, width, height, 2)
  } else {
    const page = rendered.pages[0]
    writeFileSync(`${TMP_DIR}/${slug}.svg`, page.svg, 'utf8')
    shoot(`${TMP_DIR}/${slug}.svg`, `${OUT_DIR}/${slug}.png`, page.width, page.height, 2)
  }
  console.log(`  ${slug.padEnd(10)} ${rendered.pages.length} page(s)  <- ${example.name}`)
})

rmSync(TMP_DIR, { recursive: true, force: true })
console.log(`wrote ${SLUGS.length} screenshots to ${OUT_DIR}/`)
