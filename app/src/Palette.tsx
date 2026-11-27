/**
 * The component palette: everything you can put on a page, with a real render of each as its icon.
 *
 * Items are dragged onto the canvas rather than click-inserted, because where something goes is the
 * whole question - a click can only guess. The previews come from the server's own renderer
 * (`/api/thumb`), so what the palette shows is exactly what the canvas will draw.
 */

import { useMemo, useState } from 'react'
import type { Bootstrap } from './api.ts'
import { componentLabel } from './component-labels.ts'

/** What a palette row inserts */
export interface PaletteItem {
  /** Component name as written in the source, without the `@` */
  name: string
  /** Inline content inserted along with it, empty for components that draw no text */
  sample: string
  /** true for a user-defined `@define` template */
  define: boolean
}

export interface PaletteProps {
  components: Bootstrap['components']
  groups: Bootstrap['componentGroups']
  defines: Bootstrap['defines']
  /** Page theme, so the previews match the canvas */
  theme: string
  /** Bumped whenever the document changes; forces user-defined previews to be re-fetched */
  version: number
  onPick: (item: PaletteItem, e: React.PointerEvent) => void
}

export function Palette({ components, groups, defines, theme, version, onPick }: PaletteProps) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  const sections = useMemo(() => {
    const match = (name: string) => !q || name.toLowerCase().includes(q) || componentLabel(name).includes(query.trim())
    const custom = defines.filter((d) => match(d.name)).map((d) => ({ name: d.name, sample: '', define: true }))
    const built = groups.map((g) => ({
      label: g.label,
      items: components
        .filter((c) => c.group === g.label && match(c.name))
        .map((c) => ({ name: c.name, sample: c.sample, define: false })),
    }))
    return { custom, built: built.filter((s) => s.items.length > 0) }
  }, [q, query, components, groups, defines])

  const thumb = (item: { name: string; define: boolean }) => paletteThumb(item, theme, version)

  const row = (item: { name: string; sample: string; define: boolean }) => (
    <button
      key={`${item.define ? 'd' : 'b'}:${item.name}`}
      className="pal-item"
      title={`@${item.name}`}
      // Pointer-based, not HTML5 drag and drop: the drop target has to be computed from the layout
      // tree, and the native API gives no usable coordinates while dragging over a scaled canvas
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        onPick(item, e)
      }}
    >
      <span className="pal-thumb">
        <img src={thumb(item)} alt="" loading="lazy" draggable={false} />
      </span>
      <span className="pal-name">{item.define ? item.name : componentLabel(item.name)}</span>
    </button>
  )

  return (
    <div className="palette">
      <input
        className="pal-search"
        type="search"
        placeholder="搜索组件"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="pal-scroll">
        {sections.custom.length > 0 && (
          <section className="pal-group">
            <h4>自定义组件</h4>
            <div className="pal-grid">{sections.custom.map(row)}</div>
          </section>
        )}
        {sections.built.map((group) => (
          <section key={group.label} className="pal-group">
            <h4>{group.label}</h4>
            <div className="pal-grid">{group.items.map(row)}</div>
          </section>
        ))}
        {sections.custom.length === 0 && sections.built.length === 0 && (
          <p className="empty">没有匹配的组件。</p>
        )}
      </div>
    </div>
  )
}

/** The preview URL for one palette row: a real render, cached by the server per theme and source */
export function paletteThumb(item: { name: string; define: boolean }, theme: string, version: number): string {
  const base = `/api/thumb?name=${encodeURIComponent(item.name)}&theme=${encodeURIComponent(theme)}`
  return `${base}${item.define ? '&define=1' : ''}&v=${version}`
}
