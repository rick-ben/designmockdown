/**
 * The output backends, in one table.
 *
 * Four places used to know the mapping flag → extension → footer text: `cmdExport`, `cmdBuild`,
 * the USAGE text and the tests. Adding a backend (Vue, Figma) meant finding all four. Now it means
 * adding an entry here and one branch where the artifact is actually produced.
 */

export type BackendName = 'svg' | 'html' | 'dom' | 'react'

export interface BackendDef {
  name: BackendName
  /** File extension, without the dot */
  ext: string
  /** The CLI flag that selects it; empty for the default backend */
  flag: string
  /**
   * How several pages become files:
   * - `files`     one artifact per page (`login-1-home.svg`), no index
   * - `pages-dir` one module per page plus an index (`login.page-1.tsx` + `login.index.ts`)
   * - `document`  every page in a single document, pixels side by side
   */
  multiPage: 'files' | 'pages-dir' | 'document'
  /** One line for the CLI footer; states the trade-off, not the marketing */
  label: string
}

export const BACKENDS: Record<BackendName, BackendDef> = {
  svg: {
    name: 'svg',
    ext: 'svg',
    flag: '',
    multiPage: 'files',
    label: 'svg (vector, the source of truth for every other backend)',
  },
  html: {
    name: 'html',
    ext: 'html',
    flag: 'html',
    multiPage: 'document',
    label: 'html (svg pages in an interactive canvas shell)',
  },
  dom: {
    name: 'dom',
    ext: 'html',
    flag: 'dom',
    multiPage: 'pages-dir',
    label: 'dom (semantic flexbox, not pixel-identical to SVG)',
  },
  react: {
    name: 'react',
    ext: 'tsx',
    flag: 'react',
    multiPage: 'pages-dir',
    label: 'react (.tsx module, inline styles, not pixel-identical to SVG)',
  },
}

export const BACKEND_NAMES = Object.keys(BACKENDS) as BackendName[]

/** The backend a set of CLI options selects. Order matters: the most specific flag wins. */
export function pickBackend(opts: Record<string, string | boolean>): BackendDef {
  if (opts.react === true) return BACKENDS.react
  if (opts.dom === true) return BACKENDS.dom
  if (opts.html === true) return BACKENDS.html
  return BACKENDS.svg
}

/** Raster formats are not backends: they rasterise the SVG output through an external tool */
export function isRasterFlag(opts: Record<string, string | boolean>): 'png' | 'pdf' | undefined {
  if (opts.png === true) return 'png'
  if (opts.pdf === true) return 'pdf'
  return undefined
}
