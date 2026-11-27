/**
 * Human-readable names for attribute keys.
 *
 * The source language keeps its short keys (`bg`, `w`, `ph`) because they are cheap to type and
 * they are what an LLM should emit. The property panel is for humans reading a design, so it shows
 * `background` instead of `bg` - but only as a label: every callback still receives the original
 * key, so the source text and the API never change.
 *
 * Pure module on purpose: tests import it directly with `node --test`, without a React runtime.
 */

export const ATTRIBUTE_LABELS: Record<string, string> = {
  // Size
  w: 'width',
  h: 'height',
  'min-w': 'min width',
  'max-w': 'max width',
  'min-h': 'min height',
  'max-h': 'max height',

  // Spacing
  p: 'padding',
  pt: 'padding top',
  pr: 'padding right',
  pb: 'padding bottom',
  pl: 'padding left',
  m: 'margin',
  mt: 'margin top',
  mr: 'margin right',
  mb: 'margin bottom',
  ml: 'margin left',
  gap: 'gap',

  // Layout
  dir: 'direction',
  wrap: 'wrap',
  justify: 'justify content',
  align: 'align items',
  'align-self': 'align self',
  flex: 'flex',
  order: 'order',
  x: 'x position',
  y: 'y position',
  z: 'layer',
  position: 'position',
  overflow: 'overflow',
  hidden: 'hidden',
  cols: 'columns',

  // Appearance
  bg: 'background',
  rounded: 'corner radius',
  bw: 'border width',
  border: 'border color',
  shadow: 'shadow',
  op: 'opacity',

  // Text
  size: 'font size',
  weight: 'font weight',
  line: 'line height',
  ls: 'letter spacing',
  'text-align': 'text align',
  color: 'text color',

  // Component-specific
  ph: 'placeholder',
  box: 'checkbox size',
  src: 'image source',
  rows: 'table rows',
  items: 'items',
  options: 'options',
  labels: 'labels',
  icons: 'icons',
  data: 'data',
  total: 'total',
  value: 'value',
  current: 'current',
  variant: 'variant',
  tone: 'tone',
  active: 'active',
  open: 'open',
  icon: 'icon',
  panel: 'panel',
  id: 'name',
  /** Chart binding: which table the numbers come from */
  from: 'data source',
}

/** Display name for an attribute key. Unknown keys fall back to the key itself. */
export function attrLabel(key: string): string {
  return ATTRIBUTE_LABELS[key] ?? key
}

export type AttrGroup = '布局' | '间距' | '外观' | '文字' | '交互 / 数据' | '其他'

const GROUP_OF: Record<string, AttrGroup> = {}
const assign = (group: AttrGroup, keys: string[]) => keys.forEach((k) => (GROUP_OF[k] = group))

assign('布局', [
  'dir', 'wrap', 'justify', 'align', 'align-self', 'flex', 'order', 'gap',
  'w', 'h', 'min-w', 'max-w', 'min-h', 'max-h',
  'x', 'y', 'z', 'position', 'overflow', 'cols',
])
assign('间距', ['p', 'pt', 'pr', 'pb', 'pl', 'm', 'mt', 'mr', 'mb', 'ml'])
assign('外观', ['bg', 'rounded', 'bw', 'border', 'shadow', 'op'])
assign('文字', ['size', 'weight', 'line', 'ls', 'text-align', 'color'])
assign('交互 / 数据', [
  'onclick', 'ph', 'box', 'src', 'rows', 'items', 'options', 'labels', 'icons',
  'data', 'total', 'value', 'current', 'variant', 'tone', 'active', 'open', 'icon', 'panel',
])

const GROUP_ORDER: AttrGroup[] = ['布局', '间距', '外观', '文字', '交互 / 数据', '其他']

/** Which section of the add-attribute dropdown a key belongs to. */
export function attrGroup(key: string): AttrGroup {
  return GROUP_OF[key] ?? '其他'
}

/** Group keys for `<optgroup>`, preserving the category order and the incoming order inside each. */
export function groupedKeys(keys: string[]): { group: AttrGroup; keys: string[] }[] {
  const buckets = new Map<AttrGroup, string[]>()
  for (const key of keys) {
    const group = attrGroup(key)
    const list = buckets.get(group)
    if (list) list.push(key)
    else buckets.set(group, [key])
  }
  return GROUP_ORDER.filter((g) => buckets.has(g)).map((g) => ({ group: g, keys: buckets.get(g) ?? [] }))
}