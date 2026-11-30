/**
 * The language, described once.
 *
 * Everything a reader needs to look up - attribute names, allowed values, scales, canvases,
 * themes, snippets, directives - is written here *once*, and `src/output/docs.ts` renders it into
 * `docs/reference.md`. The README, the syntax spec and the cheat sheet link to that file instead
 * of repeating the tables: five copies of a component list is five chances to be wrong, and the
 * old `docs/syntax.md` proved it by advertising an `@title` component that never existed.
 *
 * Facts that live in code (which keys exist, which values are legal, how big a canvas is) are
 * *read from* that code, never retyped here: an attribute can be documented wrongly only by
 * writing a wrong sentence, not by writing a wrong value list. A key with no sentence at all is
 * caught by `test/spec.test.ts`.
 */

import type { AttrValue } from './ast.ts'
import { componentSummaries } from '../components/registry.ts'
import { ENUMS, IR_VERSION } from './resolver.ts'
import { STYLE_KEYS } from '../layout/engine.ts'
import {
  ATTR_ALIASES,
  CANVAS_PRESETS,
  FONT_SIZE_SCALE,
  FONT_WEIGHT_SCALE,
  PRESET_THEMES,
  RADIUS_SCALE,
  SHADOW_SCALE,
  SPACE_SCALE,
  THEME_NAMES,
} from './tokens.ts'
import { iconCount } from '../components/icons.ts'

/** Which table in the code supplies a row's legal values */
export type ValueSource = 'enum' | 'font-weight' | 'canvas' | 'theme'

export interface AttrDoc {
  key: string
  /** One sentence. What it does, and the trap if there is one */
  doc: string
  /** Legal values come from code; `hint` is the fallback wording for free-form attributes */
  values?: ValueSource
  hint?: string
}

/**
 * Global style attributes, in the order a reader should meet them.
 *
 * `STYLE_KEYS` is the authority on which keys exist; this array decides only wording and order.
 * The two must cover each other exactly - see `test/spec.test.ts`.
 */
export const STYLE_ATTR_DOCS: AttrDoc[] = [
  // Layout
  { key: 'dir', doc: '主轴方向；`@row` / `@col` 已经预设', values: 'enum' },
  { key: 'wrap', doc: '行内放不下时换行，`justify` 在每一行内独立生效', hint: '开关' },
  { key: 'justify', doc: '主轴分布', values: 'enum' },
  { key: 'align', doc: '交叉轴对齐', values: 'enum' },
  { key: 'align-self', doc: '单个子元素覆盖父级的 `align`', hint: '同 `align`' },
  { key: 'flex', doc: '占据剩余空间的比例', hint: '数字' },
  { key: 'order', doc: '流式布局里的视觉顺序，没写的保持源码顺序', hint: '整数' },
  { key: 'position', doc: '绝对定位；不占流式高度，但仍写在父组件下面', values: 'enum' },
  { key: 'x', doc: '`position=abs` 时相对父内容区原点的横向偏移', hint: '数字' },
  { key: 'y', doc: '`position=abs` 时相对父内容区原点的纵向偏移', hint: '数字' },
  { key: 'z', doc: '绝对定位元素的绘制顺序，大的在上', hint: '整数' },
  { key: 'overflow', doc: '裁剪溢出内容（子元素一起裁）', values: 'enum' },
  { key: 'hidden', doc: '留在源码里但不出现在画布上：图表还能引用它命名的表格', hint: '开关' },
  { key: 'gap', doc: '子元素间距', hint: '刻度词 / 数字' },

  // Size
  { key: 'w', doc: '宽度', hint: '数字 / `full` / `50%`' },
  { key: 'h', doc: '高度', hint: '数字 / `full` / `50%`' },
  { key: 'min-w', doc: '最小宽度', hint: '数字' },
  { key: 'max-w', doc: '最大宽度', hint: '数字' },
  { key: 'min-h', doc: '最小高度', hint: '数字' },
  { key: 'max-h', doc: '最大高度', hint: '数字' },

  // Spacing
  { key: 'p', doc: '内边距，支持 CSS 1 / 2 / 3 / 4 值简写', hint: '刻度词 / 数字' },
  { key: 'pt', doc: '上内边距', hint: '刻度词 / 数字' },
  { key: 'pr', doc: '右内边距', hint: '刻度词 / 数字' },
  { key: 'pb', doc: '下内边距', hint: '刻度词 / 数字' },
  { key: 'pl', doc: '左内边距', hint: '刻度词 / 数字' },
  { key: 'm', doc: '外边距，简写形式与 `p` 相同', hint: '刻度词 / 数字' },
  { key: 'mt', doc: '上外边距', hint: '刻度词 / 数字' },
  { key: 'mr', doc: '右外边距', hint: '刻度词 / 数字' },
  { key: 'mb', doc: '下外边距', hint: '刻度词 / 数字' },
  { key: 'ml', doc: '左外边距', hint: '刻度词 / 数字' },

  // Appearance
  { key: 'bg', doc: '背景：令牌名、颜色、图片路径或 `none`', hint: '令牌 / 颜色 / 路径' },
  { key: 'rounded', doc: '圆角；`full` 会折算成短边一半，不会变成椭圆', values: 'enum' },
  { key: 'bw', doc: '边框宽度；不写时只有自带描边的组件（`@icon-button` 等）会画', hint: '数字' },
  { key: 'border', doc: '边框颜色：`none` 去掉描边；只写颜色时 `@button` / `@icon-button` 按 1px 画', hint: '令牌 / 颜色' },
  { key: 'shadow', doc: '阴影层级', values: 'enum' },
  { key: 'op', doc: '透明度 0–1', hint: '数字' },

  // Text
  { key: 'size', doc: '字号；也是组件私有尺寸（如图标）唯一的入口，没有第二个 `size`', values: 'enum' },
  { key: 'weight', doc: '字重', values: 'font-weight' },
  { key: 'line', doc: '行高，单位 px（渲染时是绝对值，不是倍率）', hint: '数字' },
  { key: 'ls', doc: '字距', hint: '数字' },
  { key: 'text-align', doc: '文本对齐', values: 'enum' },
  { key: 'color', doc: '文字颜色', hint: '令牌 / 颜色' },
]

/**
 * Attributes that are not style: the parser or a specific component consumes them, so they are
 * deliberately absent from `STYLE_KEYS` (they must not be resolved into `Style`).
 */
export const EXTRA_ATTR_DOCS: AttrDoc[] = [
  { key: 'style', doc: 'CSS 逃生舱，在所有简写属性之后生效：`style="padding:16px;color:brand"`', hint: '声明串' },
  { key: 'slot', doc: '把子元素送进父组件的插槽，例如 `@input` 的 `append`', hint: '插槽名' },
  { key: 'id', doc: '给节点起名（写在属性块里）；图表的 `from=#名字` 靠它引用表格', hint: '名字' },
  { key: 'from', doc: '图表的数据来源：`from=#表格id`，第一列当标签，其余数字列各一个系列', hint: '`#id`' },
  { key: 'col', doc: '`@grid` 的子元素跨格：`col=span 2`', hint: '`span N`' },
]

export interface KeyDoc {
  key: string
  doc: string
  /** Only the sources the renderer can resolve; everything else is prose in `hint` */
  values?: 'canvas' | 'theme'
  hint?: string
}

export const FRONTMATTER_DOCS: KeyDoc[] = [
  { key: 'title', doc: '文档标题：预览 / 导出 HTML 的浏览器标签名，缺省用文件名', hint: '字符串' },
  { key: 'canvas', doc: '全文件默认画布', values: 'canvas' },
  { key: 'width', doc: '自定义画布宽，必须与 `height` 同时给', hint: '正整数' },
  { key: 'height', doc: '自定义画布高，必须与 `width` 同时给', hint: '正整数' },
  { key: 'theme', doc: '全文件默认主题', values: 'theme' },
  { key: 'bg', doc: '画布背景图，相对 `.dm` 所在目录解析', hint: '图片路径' },
  { key: 'data', doc: '页面数据作用域，唯一接受缩进块的键（YAML 扁平子集）', hint: '缩进块' },
]

export const PAGE_ATTR_DOCS: KeyDoc[] = [
  { key: 'x', doc: '在无限画布上的横向位置；省略则自动排到右侧', hint: '整数' },
  { key: 'y', doc: '在无限画布上的纵向位置', hint: '整数' },
  { key: 'canvas', doc: '覆盖本页画布', values: 'canvas' },
  { key: 'width', doc: '本页自定义宽，必须与 `height` 同时给', hint: '正整数' },
  { key: 'height', doc: '本页自定义高，必须与 `width` 同时给', hint: '正整数' },
  { key: 'theme', doc: '覆盖本页主题', values: 'theme' },
  { key: 'bg', doc: '覆盖本页背景', hint: '图片路径' },
]

/** Scales, read from the tables the layout engine actually uses */
export const SCALE_DOCS: { scale: Record<string, string | number>; doc: string }[] = [
  { scale: SPACE_SCALE, doc: '间距刻度（8pt 体系）。`p` / `m` / `gap` 都吃这套词' },
  { scale: FONT_SIZE_SCALE, doc: '字号刻度。正文只有一个值（`md` 与 `base` 必须相等），否则同页会出现两种正文字号' },
  { scale: FONT_WEIGHT_SCALE, doc: '字重刻度，也可以直接写数字' },
  { scale: RADIUS_SCALE, doc: '圆角刻度，值最终指向主题里的半径令牌' },
  { scale: SHADOW_SCALE, doc: '阴影刻度，值最终指向主题里的阴影令牌' },
]

/**
 * Component notes: the attribute a reader would otherwise not find, because it lives on the
 * *child* or is a binding rather than a default. Kept short and prose-only - a list here would
 * need its own drift guard.
 */
export const COMPONENT_NOTES: Record<string, string> = {
  grid: '子元素写 `col=span N` 跨格；超过列数时按整行算，剩下的格数放不下就换到下一行。',
  table: '用 `{id=名字}` 命名（行尾 `#名字` 会被当成内容）；图表可以用 `from=#名字` 引用，`{hidden}` 后仍可引用。',
  input: '`@button {slot=append}` 会放进右侧插槽。',
  form: '子元素写 `label=字段名` 生成字段标题。',
}

/** One example per construct, all in the current syntax; every one is executed by the tests */
export const SYNTAX: Record<string, string> = {
  frontMatter: '---\ncanvas: phone\ntheme: light\ntitle: 咖啡商城原型\n---',
  page: '@page 登录页 {x=0, y=0, canvas=phone}',
  section: '@section 账号',
  component: '@button 提交 {primary}',
  children: '@box {p=16, bg=surface, rounded=lg}\n  @text 内容',
  attributeBlock: '@button 提交 {primary, size=sm}',
  flag: '@button 提交 {primary}',
  id: '@card #hero 标题\n@table {id=sales}',
  slot: '@input 手机号\n  @button 获取验证码 {slot=append}',
  table: '@table {id=sales}\n  | 月份 | 销量 |\n  | 一月 | 12 |',
  chart: '@table {id=sales, hidden}\n  | 月份 | 销量 |\n  | 一月 | 12 |\n@chart-bar {from=#sales}',
  annotate: '> 这里需要和产品确认',
  comment: '// 设计说明\n# 也可以这样写注释',
  theme: '@theme\n  brand: #4F6EF7',
  interpolation: '@text 当前用户：{user.name}',
  condition: '@if {user.active}\n  @alert 账号已激活 {tone=success}',
  loop: '@for m in metrics\n  @stat {label=m.label, value=m.value}',
  state: '@button 提交 {primary}\n  @state hover\n    loading: true',
  anim: '@text 欢迎回来\n  @anim slide-up\n    duration: 400ms',
  // A define alone is not a document: the parser wants a page to hang the usage on, and an LLM
  // copying a snippet that fails is exactly the failure this reference is supposed to prevent
  define: '@define stat-card\n  @text {{label}} {size=sm}\n\n@page 示例\n@stat-card {label=日活}',
  pin: '@box {pin=top-right, offset=12}\n  @text HOT',
  onclick: '@button 详情 {onclick=toggle:detail-panel}',
}

export const DIRECTIVES: Record<string, string> = {
  '@page': '开始一页；可带 x / y / canvas，一个文件可以有多页',
  '@section': '页内分组标题，不占布局高度（不是 # 标题，# 是注释）',
  '@theme': '本页的令牌覆写，块内一行一个 `名字: 值`',
  '@define': '定义可复用组件；占位符写 {{名字}}，定义块本身不渲染',
  '@state': '交互状态覆写，写在组件下一级；一次应用一个，用 `--state` 或 `?state=` 选择',
  '@anim': '入场动效，写在组件下一级；SVG 默认不输出，开启 `animate` 后以 CSS 动画播放',
  '@if': '条件渲染，条件为假时整棵子树丢弃；求值失败时保留分支并警告',
  '@for': '循环渲染，循环变量 + index 自动可用，克隆 id 为 `${id}-${变量}-${序号}`',
  hidden: '{hidden} 让元素留在源码里但不出现在画布上（图表仍可引用它命名过的表格）',
  slot: '{slot=名字} 把子元素放进父组件的插槽，例如 input 的 append',
  table: '管道表格行属于它上面最近的 @table；命名用 {id=名字}',
  annotation: '`>` 开头是黄色便签，`//` 或行首 `#` 是注释',
}

/** Resolve a row's legal values from the code that defines them */
export function valuesOf(doc: AttrDoc | KeyDoc): string[] | undefined {
  const source = doc.values
  if (!source) return undefined
  switch (source) {
    case 'enum':
      return ENUMS[doc.key]
    case 'font-weight':
      return Object.keys(FONT_WEIGHT_SCALE)
    case 'canvas':
      return Object.keys(CANVAS_PRESETS)
    case 'theme':
      return [...THEME_NAMES]
    default:
      return undefined
  }
}

/** `w→width` pairs, minus the identity ones (`color→color` is not an alias) */
export function aliasPairs(): [string, string][] {
  return Object.entries(ATTR_ALIASES).filter(([long, short]) => long !== short)
}

export interface SpecFacts {
  irVersion: number
  styleKeys: string[]
  canvases: Record<string, { width: number; height: number }>
  themes: string[]
  tokens: Record<string, string>
  icons: number
  components: ReturnType<typeof componentSummaries>
}

/** A snapshot of the code-side facts, so the renderer never imports the engine directly */
export function specFacts(): SpecFacts {
  return {
    irVersion: IR_VERSION,
    styleKeys: [...STYLE_KEYS],
    canvases: CANVAS_PRESETS,
    themes: [...THEME_NAMES],
    tokens: PRESET_THEMES.default ?? {},
    icons: iconCount(),
    // Builtins only: a plugin present in the local config must not change the committed reference
    components: componentSummaries().filter((c) => c.origin === 'builtin'),
  }
}

/** Attribute metadata for a component, typed from its own defaults */
export function componentAttrs(defaults: Record<string, AttrValue> | undefined): { key: string; type: string; values?: string[]; default?: AttrValue }[] {
  return Object.entries(defaults ?? {}).map(([key, value]) => {
    const values = ENUMS[key]
    const type = typeof value === 'boolean' ? '开关' : typeof value === 'number' ? '数字' : values ? '枚举' : '文本'
    return { key, type, ...(values ? { values } : {}), default: value }
  })
}
