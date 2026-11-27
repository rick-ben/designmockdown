/**
 * PNG / PDF export via an external converter.
 *
 * The project rule is "no third-party runtime JS dependencies", and the only sanctioned exception is
 * bootstrap-icons (a pure asset, no code). Node's standard library has no SVG rasteriser, and
 * writing one means writing a font rasteriser too - otherwise every Chinese glyph comes out as a
 * box. So instead of adding a dependency, this module shells out to a converter the user already
 * has, and says so plainly when they do not.
 *
 * The trade-off is stated up front rather than hidden: PNG/PDF export needs `rsvg-convert`,
 * `inkscape`, `magick` or `cairosvg` on PATH. If none is present the command fails with the exact
 * install command for the user's platform, instead of silently producing nothing.
 *
 * SVG, HTML, DOM and React export stay dependency-free and always work; this path is additive.
 */

import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type RasterFormat = 'png' | 'pdf'

interface Converter {
  name: string
  /** Build the argv for a given input SVG and output path */
  args(input: string, output: string, format: RasterFormat): string[]
  /** How to install it, per platform, for the error message */
  install: string
}

/**
 * Converters in preference order. `rsvg-convert` and `resvg` are the fastest and produce the most
 * faithful output; `inkscape` and `magick` are slower but more commonly already installed;
 * `cairosvg` covers machines that only have Python.
 */
const CONVERTERS: Converter[] = [
  {
    name: 'rsvg-convert',
    args: (input, output, format) => (format === 'pdf' ? ['-f', 'pdf', '-o', output, input] : ['-o', output, input]),
    install: 'librsvg2-bin (Debian/Ubuntu) or rsvg (Homebrew)',
  },
  {
    name: 'resvg',
    args: (input, output) => [input, output],
    install: 'resvg (cargo install resvg)',
  },
  {
    name: 'inkscape',
    args: (input, output, format) =>
      format === 'pdf'
        ? [input, '--export-type=pdf', '--export-filename', output]
        : [input, '--export-type=png', '--export-filename', output],
    install: 'inkscape',
  },
  {
    name: 'magick',
    args: (input, output) => ['-density', '192', input, output],
    install: 'imagemagick',
  },
  {
    name: 'cairosvg',
    args: (input, output, format) => ['-f', format, '-o', output, input],
    install: 'cairosvg (pip install cairosvg)',
  },
]

/** True when the binary exists on PATH */
function hasBinary(name: string): boolean {
  const probe = process.platform === 'win32' ? 'where' : 'which'
  try {
    execFileSync(probe, [name], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/**
 * Resolve a converter name to the path that can actually be executed.
 *
 * On Windows `execFileSync('rsvg-convert', ...)` fails even when `where rsvg-convert` succeeds,
 * because Node does not search PATHEXT - the real file is `rsvg-convert.cmd` or `.bat`. Resolving
 * through `where` first and calling the full path is the portable fix.
 */
function resolveBinary(name: string): string {
  if (process.platform !== 'win32') return name
  try {
    const out = execFileSync('where', [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const first = out.split(/\r?\n/).find((l) => l.trim().length > 0)
    return first ? first.trim() : name
  } catch {
    return name
  }
}

/**
 * Run a converter.
 *
 * On Windows a `.cmd` / `.bat` converter cannot be spawned directly - Node rejects it with EINVAL
 * since the CVE-2024-27980 fix - so it goes through a shell. Every other platform calls the binary
 * directly, which avoids a shell and the quoting problems that come with one.
 *
 * The arguments are converter names and file paths this program built itself, never user input, so
 * the shell-injection surface of `shell: true` does not apply here.
 */
function runConverter(bin: string, args: string[]): void {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin)) {
    const r = spawnSync(bin, args, { stdio: 'ignore', shell: true })
    if (r.status !== 0) throw new Error(`${bin} exited with ${r.status ?? 'a signal'}`)
    return
  }
  execFileSync(bin, args, { stdio: 'ignore' })
}

/** The first converter available on this machine, or null when none is */
export function findConverter(): Converter | null {
  for (const c of CONVERTERS) if (hasBinary(c.name)) return c
  return null
}

/** Every converter name, for docs and error messages */
export function converterNames(): string[] {
  return CONVERTERS.map((c) => c.name)
}

export class NoConverterError extends Error {
  constructor() {
    const list = CONVERTERS.map((c) => `  - ${c.name}  (${c.install})`).join('\n')
    super(
      'PNG/PDF export needs an external SVG converter, and none was found on PATH.\n' +
        'Install one of:\n' +
        list +
        '\n\nSVG, HTML, DOM and React export need no extra tools and always work.',
    )
    this.name = 'NoConverterError'
  }
}

/**
 * Rasterise an SVG string to PNG or PDF.
 *
 * The SVG is written to a temp file because every converter takes a path, not stdin. The temp
 * directory is removed on both the success and the failure path so a failed export does not litter.
 */
export function rasterize(svg: string, format: RasterFormat, outputPath: string): void {
  const converter = findConverter()
  if (!converter) throw new NoConverterError()

  const dir = mkdtempSync(join(tmpdir(), 'designmockdown-raster-'))
  const input = join(dir, 'page.svg')
  try {
    writeFileSync(input, svg, 'utf8')
    runConverter(resolveBinary(converter.name), converter.args(input, outputPath, format))
    // A converter can exit 0 and still write nothing (a bad option, a silent failure). Checking the
    // output exists turns that into a real error instead of a missing file the user discovers later.
    try {
      readFileSync(outputPath)
    } catch {
      throw new Error(`${converter.name} reported success but wrote no output to ${outputPath}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
