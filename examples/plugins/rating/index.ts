/**
 * designmockdown-plugin-rating - a five-star rating, as a reference component plugin.
 *
 * Two things are deliberate:
 *
 * 1. One import, and it is a type. A plugin needs the contract and nothing else; reaching into the
 *    host's `src/` would break the moment the host is installed from npm instead of linked.
 *    Published plugins write `import type { ComponentPlugin } from 'designmockdown'` - the
 *    relative path below is how this in-repo example stays type-checked without a build step.
 * 2. Three backends. `render` draws SVG, `dom` / `react` draw the semantic version. Both are
 *    optional: without them the component still renders in every backend, as the generic styled
 *    box - and `schema` reports `backends: ["svg"]` so a reader knows what is missing.
 */

import type { ComponentPlugin } from '../../../src/components/types.ts'

const DEFAULT_MAX = 5
const DEFAULT_VALUE = 4
const DEFAULT_SPACE = 2
/** Fallbacks are only used when a theme has no `warning` token */
const FALLBACK_ON = '#F59E0B'
const FALLBACK_OFF = '#D1D5DB'

function num(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function round(n: number): string {
  return (Math.round(n * 100) / 100).toString()
}

/** One filled star, drawn as a polygon: ten points, outer and inner radius alternating */
function starSvg(size: number, fill: string): string {
  const c = size / 2
  const outer = size / 2
  const inner = outer * 0.44
  const points: string[] = []
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    points.push(`${round(c + radius * Math.cos(angle))},${round(c + radius * Math.sin(angle))}`)
  }
  return `<polygon points="${points.join(' ')}" fill="${fill}"/>`
}

/** What the three backends read out of a box */
function read(box: { style: { fontSize: number; extra: Record<string, unknown> } }): {
  value: number
  max: number
  space: number
  size: number
} {
  const max = Math.max(1, Math.round(num(box.style.extra.max, DEFAULT_MAX)))
  const value = Math.min(max, Math.max(0, Math.round(num(box.style.extra.value, DEFAULT_VALUE))))
  // `size` is the global font-size attribute, so the star size is font-size - not `extra.size`,
  // which the resolver would have swallowed before the component ever saw it
  return { value, max, space: num(box.style.extra.space, DEFAULT_SPACE), size: box.style.fontSize }
}

const rating: ComponentPlugin = {
  name: 'rating',
  api: 1,
  doc: '五角星评分：value 点亮几颗，max 共几颗，星星大小跟随字号（size）',
  group: '扩展组件',
  category: 'content',
  defaults: { value: DEFAULT_VALUE, max: DEFAULT_MAX, space: DEFAULT_SPACE },
  // What the palette draws as this component’s thumbnail; without it the tile is an empty box
  preview: ['@rating {value=4, size=20}'],

  intrinsic: (attrs, style) => {
    const max = Math.max(1, Math.round(num(attrs.max, DEFAULT_MAX)))
    const size = style.fontSize
    const space = num(attrs.space, DEFAULT_SPACE)
    return { width: max * size + (max - 1) * space, height: style.lineHeight }
  },

  render: (box, ctx) => {
    const { value, max, space, size } = read(box)
    const on = ctx.theme.tokens.warning ?? FALLBACK_ON
    const off = ctx.theme.tokens['border-2'] ?? FALLBACK_OFF
    const top = Math.max(0, (box.height - size) / 2)
    const out: string[] = []
    for (let i = 0; i < max; i++) {
      const x = i * (size + space)
      out.push(`<g transform="translate(${round(x)},${round(top)})">${starSvg(size, i < value ? on : off)}</g>`)
    }
    return out.join('')
  },

  // Semantic backends: two spans beat ten polygons, and the characters stay selectable and
  // readable in the emitted source, which is the whole point of the DOM / React output
  dom: (box, ctx) => {
    const { value, max, space } = read(box)
    const on = ctx.theme.tokens.warning ?? FALLBACK_ON
    const off = ctx.theme.tokens['border-2'] ?? FALLBACK_OFF
    // The box carries its parent flow (a column, usually): a rating is a row of stars, so the
    // direction and alignment are overridden instead of inherited
    const outer = ctx.style({ ...box.style, direction: 'row', alignItems: 'center', gap: space })
    return (
      `<span class="dm-rating" ${outer} aria-label="${value}/${max}">` +
      `<span style="color:${on}">${ctx.escape('★'.repeat(value))}</span>` +
      `<span style="color:${off}">${ctx.escape('★'.repeat(max - value))}</span>` +
      '</span>'
    )
  },

  react: (box, ctx) => {
    const { value, max, space } = read(box)
    const on = ctx.theme.tokens.warning ?? FALLBACK_ON
    const off = ctx.theme.tokens['border-2'] ?? FALLBACK_OFF
    const outer = ctx.style({ ...box.style, direction: 'row', alignItems: 'center', gap: space })
    return (
      `<span className="dm-rating" ${outer} aria-label="${value}/${max}">` +
      `<span style={{ color: '${on}' }}>{'${'★'.repeat(value)}'}</span>` +
      `<span style={{ color: '${off}' }}>{'${'★'.repeat(max - value)}'}</span>` +
      '</span>'
    )
  },
}

export default [rating]
