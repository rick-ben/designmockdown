/**
 * The machine-readable schema handed to an LLM.
 *
 * The schema is a contract, so every example in it is executable: `test/schema.test.ts` parses
 * and renders each one. That guard exists because the previous version shipped `"page": "# Page
 * name"` long after `#` had become a line comment - an LLM following the schema produced a blank
 * canvas, and nothing in the pipeline complained.
 */

import type { AttrValue } from '../core/ast.ts'
import { getComponent, componentSummaries } from '../components/registry.ts'
import { ENUMS, IR_VERSION } from '../core/resolver.ts'
import { STYLE_KEYS } from '../layout/engine.ts'
import { CANVAS_PRESETS, THEME_NAMES } from '../core/tokens.ts'
import { iconCount } from '../components/icons.ts'
import { DIRECTIVES, SYNTAX } from '../core/spec.ts'
import { renderReference } from './docs.ts'

export type AttrType = 'string' | 'number' | 'boolean' | 'enum'

export interface SchemaAttr {
  name: string
  type: AttrType
  values?: string[]
  default?: AttrValue
}

export interface SchemaComponent {
  name: string
  group: string
  category: string
  container: boolean
  /** `builtin` or `plugin`: an LLM should not assume a registered component exists everywhere */
  origin: 'builtin' | 'plugin'
  /** Backends that draw the component's own artwork (svg always; dom / react when supported) */
  backends: ('svg' | 'dom' | 'react')[]
  /** One-line description, from the plugin that registered it */
  doc?: string
  /** Inline content the component usually carries */
  sample: string
  attrs: SchemaAttr[]
  /** A ready-to-paste snippet; parsed and rendered by the test suite */
  example: string[]
}

export interface DesignMockdownSchema {
  language: 'designmockdown'
  irVersion: number
  canvases: Record<string, { width: number; height: number }>
  themes: string[]
  /** One-line snippets, keyed by the construct they demonstrate */
  syntax: Record<string, string>
  /** Block-level constructs that are not components */
  directives: Record<string, string>
  style: { attributes: string[]; note: string }
  components: SchemaComponent[]
  icons: { count: number; usage: string }
}

function attrSchema(name: string, value: AttrValue | undefined): SchemaAttr {
  if (value === undefined) return { name, type: 'string' }
  if (typeof value === 'boolean') return { name, type: 'boolean', default: value }
  if (typeof value === 'number') return { name, type: 'number', default: value }
  const values = ENUMS[name]
  if (values) return { name, type: 'enum', values, default: value }
  return { name, type: 'string', default: value }
}

export function buildSchema(): DesignMockdownSchema {
  const components: SchemaComponent[] = componentSummaries().map((summary) => {
    const def = getComponent(summary.name)
    const attrs = Object.entries(def?.defaults ?? {}).map(([key, value]) => attrSchema(key, value))
    // The sample gives the snippet something to say; a container without content draws nothing
    const example = summary.preview ?? [`@${summary.name}${summary.sample === '' ? '' : ` ${summary.sample}`}`]
    return {
      name: summary.name,
      group: summary.group,
      category: summary.category,
      container: summary.container,
      origin: summary.origin,
      backends: summary.backends,
      ...(summary.doc ? { doc: summary.doc } : {}),
      sample: summary.sample,
      attrs,
      example,
    }
  })

  return {
    language: 'designmockdown',
    irVersion: IR_VERSION,
    canvases: CANVAS_PRESETS,
    themes: [...THEME_NAMES],
    syntax: SYNTAX,
    directives: DIRECTIVES,
    style: {
      attributes: [...STYLE_KEYS],
      note: '样式属性对所有组件通用，可以和组件属性写在同一个 {…} 块里',
    },
    components,
    icons: { count: iconCount(), usage: '@icon {name=star, size=20}；名字来自 bootstrap-icons' },
  }
}

/** Every snippet worth executing, with the name used in failure messages */
export function schemaExamples(schema: DesignMockdownSchema = buildSchema()): { name: string; source: string }[] {
  const out: { name: string; source: string }[] = []
  for (const [name, snippet] of Object.entries(schema.syntax)) {
    // Attribute fragments (slot / hidden) are not statements on their own
    if (!/^[@|>]|^\/\//.test(snippet)) continue
    out.push({ name: `syntax:${name}`, source: snippet })
  }
  for (const c of schema.components) out.push({ name: `component:${c.name}`, source: c.example.join('\n') })
  return out
}

/**
 * Human-readable rendering.
 *
 * Deliberately the same document `docs` writes: an LLM and a person should never read two
 * descriptions of one language that quietly disagree.
 */
export function schemaMarkdown(_schema: DesignMockdownSchema = buildSchema()): string {
  return renderReference()
}
