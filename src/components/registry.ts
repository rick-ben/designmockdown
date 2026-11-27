/**
 * The component registry: the single entry point for every component, built-in or registered.
 *
 * Built-ins are declared in the sibling files and grouped here; plugins arrive at runtime through
 * `registerComponent`. Both share one lookup table, so a registered component is visible to
 * validation, layout, rendering, the palette and the schema at the same moment.
 *
 * Registration happens at start-up, before anything parses (see components/plugin.ts and
 * components/config.ts). That ordering is what keeps "same input, same output" true: the table is
 * fixed for the whole life of the process, exactly like the built-in one used to be.
 */

import { DesignMockdownError } from '../core/errors.ts'
import type { ComponentDef, ComponentCategory, ComponentPlugin } from './types.ts'
import { BASIC_COMPONENTS } from './basic.ts'
import { CONTROL_COMPONENTS } from './controls.ts'
import { NAV_COMPONENTS } from './nav.ts'
import { DATA_COMPONENTS } from './data.ts'
import { FEEDBACK_COMPONENTS } from './feedback.ts'
import { LAYOUT_COMPONENTS } from './layout.ts'
import { CONTAINER_COMPONENTS } from './containers.ts'

// Re-exported so a plugin author has one import to remember: the registry is the surface they use
export type { ComponentPlugin } from './types.ts'

/**
 * Palette sections, in the order the panel shows them.
 *
 * The grouping lives here rather than on each definition: the source files already encode it, and
 * a second copy per component would drift the moment one of them is moved.
 */
const GROUPS: { category: ComponentCategory; label: string; list: ComponentDef[] }[] = [
  { category: 'layout', label: '布局', list: BASIC_COMPONENTS.filter((d) => ['box', 'row', 'col', 'grid', 'divider', 'spacer'].includes(d.name)) },
  { category: 'content', label: '内容', list: BASIC_COMPONENTS.filter((d) => !['box', 'row', 'col', 'grid', 'divider', 'spacer'].includes(d.name)) },
  { category: 'layout', label: '容器', list: [...LAYOUT_COMPONENTS, ...CONTAINER_COMPONENTS] },
  { category: 'form', label: '控件', list: CONTROL_COMPONENTS },
  { category: 'nav', label: '导航', list: NAV_COMPONENTS },
  { category: 'data', label: '数据', list: DATA_COMPONENTS },
  { category: 'feedback', label: '反馈', list: FEEDBACK_COMPONENTS },
]

/**
 * Inline content each component renders with in the palette thumbnail.
 *
 * A thumbnail of a bare `@button` is an empty rounded rectangle, which tells the user nothing; a
 * label does. Components that draw no text are simply absent from the map.
 */
const SAMPLES: Record<string, string> = {
  text: '标题文字',
  code: 'const a = 1',
  quote: '引用的一段话',
  icon: 'star',
  button: '按钮',
  fab: '＋',
  input: '请输入内容',
  textarea: '多行文本',
  select: '请选择',
  checkbox: '同意条款',
  radio: '选项一',
  switch: '开关',
  stepper: '数量',
  search: '搜索',
  segmented: '选项',
  navbar: '页面标题',
  breadcrumb: '首页 / 列表',
  pagination: '‹ 1 2 3 ›',
  menu: '菜单项',
  drawer: '抽屉',
  steps: '第一步',
  tabs: '标签页',
  accordion: '折叠面板',
  card: '卡片标题',
  stat: '1,286',
  avatar: 'A',
  badge: '12',
  tag: '标签',
  timeline: '事件',
  calendar: '日历',
  toast: '操作成功',
  modal: '对话框标题',
  alert: '提示信息',
  loading: '加载中',
  empty: '暂无数据',
  tabbar: '首页',
  sidebar: '导航',
  form: '表单',
}

const ALL: ComponentDef[] = GROUPS.flatMap((g) => g.list)

/** Which section a component belongs to; duplicate names cannot happen, the registry keys by name */
const GROUP_OF = new Map<string, { category: ComponentCategory; label: string }>()
for (const g of GROUPS) for (const d of g.list) GROUP_OF.set(d.name, { category: g.category, label: g.label })

const BY_NAME = new Map<string, ComponentDef>(ALL.map((d) => [d.name, d]))

/** The built-in table as it was before any registration, so a removed override can be restored */
const ORIGINAL = new Map<string, ComponentDef>(BY_NAME)

/** Palette metadata for a registered component; built-ins keep theirs in GROUPS / SAMPLES / PREVIEWS */
interface PluginMeta {
  group?: string
  category?: ComponentCategory
  sample?: string
  preview?: string[]
  container?: boolean
  doc?: string
}

const PLUGINS = new Map<string, PluginMeta>()
/** name -> what it extends, kept for cycle detection and for error messages that name the chain */
const PARENT = new Map<string, string>()
let version = 0

export function getComponent(name: string): ComponentDef | undefined {
  return BY_NAME.get(name)
}

export function hasComponent(name: string): boolean {
  return BY_NAME.has(name)
}

export function componentNames(): string[] {
  // Map iteration keeps insertion order: built-ins first, then registration order
  return [...BY_NAME.keys()]
}

/**
 * Bumped on every registration and removal.
 *
 * Downstream caches key on it. The palette renders each component thumbnail once and would
 * otherwise keep showing the old artwork for a name a plugin has just replaced.
 */
export function registryVersion(): number {
  return version
}

/** Palette section for registered components, shown only when at least one exists */
export const PLUGIN_GROUP = '扩展组件'

/** Plugin contract version; raised only by a breaking change to ComponentPlugin */
export const PLUGIN_API = 1

const NAME_RE = /^[A-Za-z][A-Za-z0-9-]*$/

/** Smallest edit distance, used for spelling suggestions on a bad `extends` target */
function closest(input: string, candidates: string[]): string | undefined {
  let best: string | undefined
  let bestScore = Infinity
  for (const c of candidates) {
    const d = editDistance(input, c)
    if (d < bestScore) {
      bestScore = d
      best = c
    }
  }
  return bestScore <= Math.max(2, Math.floor(input.length / 3)) ? best : undefined
}

function editDistance(a: string, b: string): number {
  const row = new Array<number>(b.length + 1)
  for (let j = 0; j <= b.length; j++) row[j] = j
  for (let i = 1; i <= a.length; i++) {
    let diag = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = above
    }
  }
  return row[b.length]
}

/**
 * Register one component.
 *
 * Every check runs here rather than at render time: a plugin that is wrong should fail the moment
 * it is loaded, with the plugin's own name in the message, not three renders later with a
 * "cannot read properties of undefined" from somewhere inside the layout engine.
 */
export function registerComponent(def: ComponentPlugin, opts: { override?: boolean } = {}): void {
  const api = def.api ?? PLUGIN_API
  if (api > PLUGIN_API) {
    throw new DesignMockdownError(
      `plugin "@${def.name}" needs plugin API ${api}, this build supports ${PLUGIN_API}`,
      undefined,
      'upgrade designmockdown, or use an older version of the plugin',
    )
  }
  if (!NAME_RE.test(def.name)) {
    throw new DesignMockdownError(
      `invalid component name "${def.name}"`,
      undefined,
      'component names use letters, digits and dashes, and start with a letter',
    )
  }
  if (BY_NAME.has(def.name) && !opts.override) {
    throw new DesignMockdownError(
      `component "@${def.name}" already exists`,
      undefined,
      'pass { override: true } to replace it',
    )
  }

  let base: ComponentDef | undefined
  if (def.extends) {
    base = BY_NAME.get(def.extends)
    if (!base) {
      const names = componentNames()
      const guess = closest(def.extends, names)
      throw new DesignMockdownError(
        `"@${def.name}" extends "@${def.extends}", which is not a component`,
        undefined,
        guess ? `did you mean "@${guess}"?` : `available: ${names.slice(0, 12).join(', ')}…`,
      )
    }
    // Bases are flattened at registration, so the chain below is usually one hop. Re-registering a
    // name with override is the one way it can close into a loop, and that is what this walk catches.
    const chain = [def.name]
    let cursor: string | undefined = def.extends
    while (cursor) {
      chain.push(cursor)
      if (cursor === def.name) {
        throw new DesignMockdownError(
          `"@${chain[0]}" extends itself: ${chain.map((n) => `@${n}`).join(' extends ')}`,
          undefined,
          'remove one of the extends in the chain',
        )
      }
      cursor = PARENT.get(cursor)
    }
  }

  const render = def.render ?? base?.render
  if (!render) {
    throw new DesignMockdownError(
      `"@${def.name}" has no render function`,
      undefined,
      'a plugin must provide render(), or extend a component that has one',
    )
  }

  const merged: ComponentDef = { ...(base ?? ({} as ComponentDef)), name: def.name, render }
  // Defaults merge shallowly: a derived component keeps its base's attributes and only adds to them
  if (def.defaults || base?.defaults) merged.defaults = { ...(base?.defaults ?? {}), ...(def.defaults ?? {}) }
  if (def.intrinsic) merged.intrinsic = def.intrinsic
  if (def.textAsChild !== undefined) merged.textAsChild = def.textAsChild
  if (def.dom) merged.dom = def.dom
  if (def.react) merged.react = def.react
  if (def.doc !== undefined) merged.doc = def.doc

  BY_NAME.set(def.name, merged)
  if (def.extends) PARENT.set(def.name, def.extends)
  else PARENT.delete(def.name)
  PLUGINS.set(def.name, {
    group: def.group,
    category: def.category,
    sample: def.sample,
    preview: def.preview,
    container: def.container,
    doc: def.doc,
  })
  version++
}

export function registerComponents(defs: ComponentPlugin[], opts: { override?: boolean } = {}): void {
  for (const def of defs) registerComponent(def, opts)
}

/**
 * Remove a registered component. Returns false for built-ins: a built-in has no plugin to undo,
 * and silently deleting one would leave documents that render today failing tomorrow.
 */
export function unregisterComponent(name: string): boolean {
  if (!PLUGINS.has(name)) return false
  PLUGINS.delete(name)
  PARENT.delete(name)
  const original = ORIGINAL.get(name)
  if (original) BY_NAME.set(name, original)
  else BY_NAME.delete(name)
  version++
  return true
}

/** Back to built-ins only. Tests use it; a long-running host can use it to unload a plugin set */
export function resetComponents(): void {
  for (const name of [...PLUGINS.keys()]) unregisterComponent(name)
}

/**
 * Register for the duration of one call, then restore the previous table.
 *
 * The registry is a singleton, so "load these plugins for this document only" cannot be expressed
 * by loading and unloading by hand: an exception in between would leave the process with
 * components it did not start with. The snapshot lives in a finally for that reason.
 */
export function withComponents<T>(defs: ComponentPlugin[], fn: () => T): T {
  const snapshot = {
    byName: new Map(BY_NAME),
    plugins: new Map(PLUGINS),
    parent: new Map(PARENT),
    version,
  }
  try {
    registerComponents(defs)
    return fn()
  } finally {
    BY_NAME.clear()
    for (const [k, v] of snapshot.byName) BY_NAME.set(k, v)
    PLUGINS.clear()
    for (const [k, v] of snapshot.plugins) PLUGINS.set(k, v)
    PARENT.clear()
    for (const [k, v] of snapshot.parent) PARENT.set(k, v)
    version = snapshot.version
  }
}

/**
 * Call a plugin-supplied function, keeping the plugin's name on the error.
 *
 * Without this a broken hook surfaces as "Cannot read properties of undefined" from deep inside the
 * renderer, and the author has no idea which plugin to look at.
 */
export function callPlugin<T>(name: string, what: 'render' | 'dom' | 'react', fn: () => T): T {
  try {
    return fn()
  } catch (e) {
    if (e instanceof DesignMockdownError) throw e
    const detail = e instanceof Error ? e.message : String(e)
    throw new DesignMockdownError(
      `plugin "@${name}" failed in ${what}(): ${detail}`,
      undefined,
      'fix the plugin, or drop it from --components',
    )
  }
}

/** One row of the palette: everything the client needs to draw and insert a component */
export interface ComponentSummary {
  name: string
  attrs: string[]
  category: ComponentCategory
  /** Section title, so the client keeps no copy of the grouping order */
  group: string
  /** Inline content the thumbnail renders with, empty when the component draws no text */
  sample: string
  /**
   * Whether the component is meant to hold children.
   *
   * A drop target needs this: pointing at a leaf means "beside it", while pointing at an empty
   * container means "inside it". The layout tree cannot tell the two apart - both have no
   * children - so the palette metadata has to.
   */
  container: boolean
  /**
   * Source lines the thumbnail renders instead of the bare component.
   *
   * A `@box` on its own draws nothing at all, and a preview that shows nothing tells the user
   * nothing: these bodies give the empty containers something to hold and the white panels a
   * tinted page to sit on, so each thumbnail shows a shape rather than a blank card.
   */
  preview?: string[]
  /** Where the component came from: the language itself, or a registered plugin */
  origin: 'builtin' | 'plugin'
  /**
   * Backends that draw this component's own artwork.
   *
   * Built-ins appear in all three; a plugin gets `svg` for free and has to supply `dom` / `react`
   * hooks to appear in the semantic backends. Saying so here keeps `schema` honest - a plugin that
   * only renders SVG should not be advertised as a full component.
   */
  backends: ('svg' | 'dom' | 'react')[]
  /** One-line description; plugins usually write one */
  doc?: string
}

/** Components whose point is to contain something, used by the canvas drop rule */
const CONTAINERS = new Set([
  'box',
  'row',
  'col',
  'grid',
  'scroll',
  'stack',
  'sidebar',
  'form',
  'card',
  'tabs',
  'accordion',
  'modal',
  'drawer',
])

/** Used by `designmockdown schema`, the palette, and error hints */
export function componentSummaries(): ComponentSummary[] {
  return [...BY_NAME.entries()].map(([name, d]) => ({
    name,
    attrs: Object.keys(d.defaults ?? {}),
    category: GROUP_OF.get(name)?.category ?? PLUGINS.get(name)?.category ?? 'content',
    // A plugin joins its own section unless it asked for one, so a pack of related components
    // groups together instead of scattering through the built-in sections
    group: GROUP_OF.get(name)?.label ?? PLUGINS.get(name)?.group ?? PLUGIN_GROUP,
    sample: SAMPLES[name] ?? PLUGINS.get(name)?.sample ?? '',
    container: CONTAINERS.has(name) || PLUGINS.get(name)?.container === true,
    preview: PREVIEWS[name] ?? PLUGINS.get(name)?.preview,
    origin: PLUGINS.has(name) ? 'plugin' : 'builtin',
    backends: componentBackends(name, d),
    doc: PLUGINS.get(name)?.doc ?? d.doc,
  }))
}

/**
 * Which backends draw this component's own artwork.
 *
 * Built-ins have a branch in dom.ts and react.ts by definition; a plugin only has what it brought.
 */
function componentBackends(name: string, def: ComponentDef): ('svg' | 'dom' | 'react')[] {
  const out: ('svg' | 'dom' | 'react')[] = ['svg']
  if (!PLUGINS.has(name) || def.dom) out.push('dom')
  if (!PLUGINS.has(name) || def.react) out.push('react')
  return out
}

/**
 * Thumbnail bodies for the components whose default render is empty.
 *
 * Everything here is written with the same vocabulary a document uses - no special-casing in the
 * renderer - so what the palette shows is what an inserted component looks like once it has content.
 */
const PREVIEWS: Record<string, string[]> = {
  box: ['@box {p=10, bg=surface, rounded=8}', '  @text 内容'],
  row: ['@row {gap=8}', '  @button 一', '  @button 二'],
  col: ['@col {gap=8}', '  @button 一', '  @button 二'],
  grid: ['@grid {cols=2, gap=8}', '  @card 甲', '  @card 乙', '  @card 丙', '  @card 丁'],
  stack: ['@stack {h=92}', '  @card 底层 {p=10}', '  @card 上层 {x=16, y=14, p=10}'],
  card: ['@card 卡片标题 {p=10}', '  @text 副标题 {size=sm}'],
  form: ['@form {gap=8, p=10}', '  @input 手机号', '  @button 提交 {primary}'],
  divider: ['@divider 分 隔'],
  // A spacer is a gap: two blocks with air between them is the only honest way to draw one
  spacer: ['@box {p=8, bg=surface, rounded=8}', '  @text 上', '  @spacer {h=14}', '  @text 下'],
  table: ['@table {w=252}', '  | 名称 | 数量 |', '  | 咖啡 | 2 |', '  | 面包 | 1 |'],
  drawer: ['@drawer 标题', '  @text 抽屉内容'],
  modal: ['@modal 确认', '  @text 弹窗内容'],
  sidebar: ['@sidebar {h=96}', '  @text 侧栏'],
  scroll: ['@scroll {h=96}', '  @text 滚动内容'],
}

/** Palette section titles, in display order */
export function componentGroups(): { category: ComponentCategory; label: string }[] {
  const groups = GROUPS.map((g) => ({ category: g.category, label: g.label }))
  // Plugin sections come from the plugins themselves, in registration order. Deriving them here
  // instead of naming a single section is what keeps a component visible: the palette drops a
  // component whose group has no entry, so each distinct plugin label needs its own entry.
  for (const meta of PLUGINS.values()) {
    const label = meta.group ?? PLUGIN_GROUP
    if (!groups.some((g) => g.label === label)) groups.push({ category: meta.category ?? 'content', label })
  }
  return groups
}

/** The built-in components only; registered ones are reachable through componentNames() */
export { ALL as ALL_COMPONENTS }
