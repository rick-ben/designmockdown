/**
 * Benchmark: parse / resolve / layout+render, reported as p50 / p95.
 *
 * Budget from the plan: a 10 page document must survive one edit in under 150 ms (CI gets 2x).
 * The workbench re-parses and re-renders the whole document on every edit, so this number is the
 * interactive latency a designer actually feels. Run: `npm run bench` (or `node tools/bench.ts`).
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseDocument } from '../src/core/parser.ts'
import { resolve } from '../src/core/resolver.ts'
import { renderSvg } from '../src/render/svg.ts'
import { layoutPage } from '../src/layout/engine.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const ITERATIONS = Number(process.env.BENCH_ITERATIONS ?? 40)

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))
  return sorted[index]
}

function measure(run: () => void): { p50: number; p95: number } {
  const samples: number[] = []
  for (let i = 0; i < ITERATIONS; i++) {
    const start = performance.now()
    run()
    samples.push(performance.now() - start)
  }
  return { p50: quantile(samples, 0.5), p95: quantile(samples, 0.95) }
}

function benchFile(file: string): { file: string; pages: number; parse: ReturnType<typeof measure>; render: ReturnType<typeof measure>; total: ReturnType<typeof measure> } {
  const source = readFileSync(file, 'utf8')
  const doc = parseDocument(source, 'bench.dm')
  const pages = doc.pages
  const parsed = measure(() => {
    parseDocument(source, 'bench.dm')
  })
  const render = measure(() => {
    for (const page of pages) {
      const result = resolve(page)
      renderSvg(result.page, result.theme, result.canvas, { baseDir: join(file, '..') })
    }
  })
  const total = measure(() => {
    const d = parseDocument(source, 'bench.dm')
    for (const page of d.pages) {
      const result = resolve(page)
      layoutPage(result.page, result.theme, result.canvas)
      renderSvg(result.page, result.theme, result.canvas, { baseDir: join(file, '..') })
    }
  })
  return { file, pages: pages.length, parse: parsed, render, total }
}

const targets = process.argv.slice(2)
const files = targets.length > 0 ? targets : [join(root, 'examples', 'app.dm'), join(root, 'examples', 'dashboard.dm')]
const budget = Number(process.env.BENCH_BUDGET_MS ?? 150)

let slowest = 0
process.stdout.write(`iterations: ${ITERATIONS}\n\n`)
process.stdout.write(`${'file'.padEnd(28)} pages  parse p50/p95   render p50/p95   total p50/p95\n`)
for (const file of files) {
  const row = benchFile(file)
  slowest = Math.max(slowest, row.total.p95)
  const fmt = (m: { p50: number; p95: number }): string => `${m.p50.toFixed(1)} / ${m.p95.toFixed(1)}`.padEnd(16)
  process.stdout.write(
    `${row.file.replace(root, '').padEnd(28)} ${String(row.pages).padStart(5)}  ${fmt(row.parse)} ${fmt(row.render)} ${fmt(row.total)}\n`,
  )
}

const ok = slowest <= budget
process.stdout.write(`\nslowest total p95: ${slowest.toFixed(1)} ms (budget ${budget} ms) ${ok ? 'OK' : 'OVER BUDGET'}\n`)
if (!ok) process.exitCode = 1
