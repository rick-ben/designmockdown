/**
 * Image asset loading.
 *
 * Design trade-offs:
 * - local paths are read into base64 data URIs so the exported SVG is self-contained and portable,
 *   with no dependency on external files;
 * - SVGs additionally return their content with the outer <svg> stripped, so icons can follow the theme color;
 * - http(s) / data: pass through untouched, making it easy to use images already online.
 *
 * Paths always resolve against the .dm file's directory, which is the most natural place to keep the art.
 */

import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, isAbsolute, resolve as pathResolve } from 'node:path'

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
}

const ASSET_EXT_RE = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i

export interface Asset {
  /** A value that can go straight into href: a data URI or a remote URL */
  href: string
  kind: 'raster' | 'svg' | 'remote'
  /** kind==='svg' only: the content with the outer <svg> tag stripped */
  body?: string
  /** kind==='svg' only: the viewBox, defaulting to 0 0 16 16 */
  viewBox?: string
}

const cache = new Map<string, Asset | undefined>()

/** Does this string look like an image asset rather than a token name? */
export function looksLikeAsset(v: string): boolean {
  const s = v.trim()
  if (s === '') return false
  return /^(?:https?:)?\/\//i.test(s) || s.startsWith('data:') || ASSET_EXT_RE.test(s)
}

/** In preview mode the file changes, so clear the cache before rendering */
export function clearAssetCache(): void {
  cache.clear()
}

/**
 * Cache key: the file's identity plus its mtime and size.
 *
 * A path-only key made every render call `clearAssetCache()`, which threw away every other image
 * too - a 10 page file re-read all of them per keystroke. With mtime in the key a rewritten file
 * simply gets a new key, so the cache can stay warm and still never serve a stale image.
 * A missing file caches the miss under its own key; it appears in the cache only once it exists.
 */
function cacheKey(abs: string): string {
  try {
    const stat = statSync(abs)
    return `${abs}\u0000${stat.mtimeMs}\u0000${stat.size}`
  } catch {
    return `${abs}\u0000missing`
  }
}

export function loadAsset(src: string, baseDir: string): Asset | undefined {
  const s = String(src).trim()
  if (s === '') return undefined
  if (/^(?:https?:)?\/\//i.test(s) || s.startsWith('data:')) {
    return { href: s, kind: 'remote' }
  }

  const abs = isAbsolute(s) ? s : pathResolve(baseDir || process.cwd(), s)
  const key = cacheKey(abs)
  const hit = cache.get(key)
  if (hit !== undefined || cache.has(key)) return hit

  const ext = extname(abs).slice(1).toLowerCase()
  const mime = MIME[ext]
  let asset: Asset | undefined
  if (mime && existsSync(abs)) {
    const buf = readFileSync(abs)
    const href = `data:${mime};base64,${buf.toString('base64')}`
    if (ext === 'svg') {
      const parsed = parseSvg(buf.toString('utf8'))
      asset = { href, kind: 'svg', body: parsed?.body, viewBox: parsed?.viewBox }
    } else {
      asset = { href, kind: 'raster' }
    }
  }
  cache.set(key, asset)
  return asset
}

/** Strip the outer <svg> and return the viewBox plus the content */
export function parseSvg(raw: string): { body: string; viewBox: string } | undefined {
  // A checkout gives the same file CRLF on Windows and LF elsewhere; the rendered bytes must not
  // depend on which one the author happened to have (golden hashes are compared across platforms)
  const text = raw.replace(/\r\n?/g, '\n')
  const svgStart = text.indexOf('<svg')
  if (svgStart < 0) return undefined
  const open = text.indexOf('>', svgStart)
  const close = text.lastIndexOf('</svg>')
  if (open < 0 || close < 0 || close < open) return undefined
  const body = text.slice(open + 1, close).trim()
  if (body === '') return undefined
  const vb = /viewBox="([^"]+)"/.exec(text)
  return { body, viewBox: vb?.[1] ?? '0 0 16 16' }
}

/** The viewBox width, used to scale an icon to its target size */
export function viewBoxWidth(viewBox: string): number {
  const parts = viewBox.trim().split(/[\s,]+/).map(Number)
  const w = parts[2]
  return Number.isFinite(w) && w > 0 ? w : 16
}

/** The viewBox height; @svg needs both axes to scale without distorting the artwork */
export function viewBoxHeight(viewBox: string): number {
  const parts = viewBox.trim().split(/[\s,]+/).map(Number)
  const h = parts[3]
  return Number.isFinite(h) && h > 0 ? h : 16
}
