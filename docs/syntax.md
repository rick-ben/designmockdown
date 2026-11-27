# DesignMockdown 语法规范（L0 + L1）

| 项 | 值 |
|---|---|
| 版本 | v1（对应 `irVersion: 1`） |
| 状态 | ✅ 已定稿 |
| 覆盖 | L0 静态描述 + L1 布局与样式 |
| 上游 | `plan/Mockdown-UI设计语言-2026-11-18.md` |
| 清单 | [reference.md](reference.md)：属性、刻度、画布、令牌、组件，全部由代码生成 |

---

## 1. 定位

用缩进和少量符号描述「页面里**有什么**」，渲染器负责「**长什么样**」。
需要更多控制时一层层往上加，而不是一次学完。

核心语法只有 7 个符号：`#` `@section` `@` `{}` `//` `>` `---`，外加**缩进**表达父子关系。

---

## 2. 文档结构

```designmockdown
---
canvas: phone                  ← 全文件默认画布
theme: default                 ← 全文件默认主题
bg: ./assets/bg.png            ← 可选：画布背景图
---

@theme                         ← 可选：令牌覆盖（对所有页生效）
  brand: #4F6EF7

@page 登录页 {x=0, y=0}         ← 第 1 页（页面名即跳转目标）

@section 区块标题
组件与文本……

@page 注册页 {x=460, canvas=phone}   ← 第 2 页，可覆盖画布

@section 区块标题
组件与文本……
```

规则：

- 一个 `.dm` 文件 = 一个原型，可以有多页；每一页都必须显式写 `@page 名称`；
- `@page` 必须顶格（column 1），名称全文件唯一——`goto:` 和画布都靠它寻址；
- `#` 是**行注释**：出现在行首（含缩进后）时整行被忽略；页内分组用 `@section 标题`，它只做分组标记，不占布局高度；
- front-matter、文件级 `@theme`、`@define` 必须位于第一个 `@page` 之前，对每一页生效；
- 第一个 `@page` 之前的组件或文本没有归属，会报错而不是被丢弃；
- front-matter 必须是扁平 `key: value`，没闭合时后面的 `@`/`#`/`|`/`>` 行会触发报错。

### 2.1 页面属性

`@page` 的属性块写在页面名后，只影响这一页：`x` / `y` 定位置，`canvas` / `width` / `height` 覆盖画布，
`theme` / `bg` 覆盖主题与背景。取值表见 [reference.md](reference.md#页面与文档)。

页内还可以再写 `@theme` 块，优先级高于文件级令牌（见第 6 节）。

### 2.2 front-matter 键

`title` / `canvas` / `theme` / `width` / `height` / `bg` 的含义见 [reference.md](reference.md#页面与文档)。

`data` 是唯一接受缩进块的键，块内是一个 YAML 扁平子集（嵌套对象、`- ` 列表、字符串 / 数字 / 布尔 / `null`）：

```
---
canvas: desktop
data:
  user:
    name: 林韵
    active: true
  metrics:
    - label: 日活
      value: 12847
  tags: [设计, 前端]
---
```

不支持锚点、多行标量、流式映射和带引号的键——遇到会报错而不是静默忽略。
---

## 3. 行类型

| 写法 | 含义 |
|---|---|
| `@page 名称 {x=, y=, canvas=}` | 页面边界，一页一个 |
| `@section 标题` | 页内分组 / 子分组（缩进嵌套），只做视觉分组，不占布局高度 |
| `@组件 内容 {属性}` | 组件；属性块可前可后 |
| `#id` | 节点 ID，写在组件名后或内容后；用于动画 target、事件绑定、测试选择器 |
| 普通行 | 文本段落，支持行内 Markdown 与 `{}` 插值（L2） |
| `---` | 分隔线；文档首部出现时是 front-matter 定界符 |
| `# 注释` | 行注释，写在行首（含缩进后）；不进入 AST |
| `> 批注` | 设计批注，渲染成黄色便签 |
| `\| A \| B \|` | 表格行，连续的 `\|` 行自动聚合成隐式 `@table` |
| `@theme` + 缩进 `key: value` | 令牌覆盖 |

### 3.1 缩进规则

- 只用空格，**Tab 会直接报错**；
- 缩进表达父子关系；
- 叶子行（文本 / 分隔线 / 批注）下面不能再加深缩进；
- `@section` 拥有后续同级缩进的行，不必把整个区块都缩进去。

### 3.2 属性块规则

- 写在 `{}` 里，逗号分隔；
- 值含逗号或花括号要加引号：`data="1,2,3"`；
- 裸词是布尔开关：`{primary}` `{checked}`；
- 短名与长名等价（见 [reference.md](reference.md#长名等价)）；- `slot=xxx` 把子节点送进父组件的指定插槽。

---

## 4. 组件库

### 4.1 清单

组件名、各自的属性与一个可运行示例，见 [reference.md](reference.md#组件)。
那份清单是从注册表生成的，所以不会漏写，也不会写出一个不存在的组件。

图标来自 `bootstrap-icons`（2078 个），`@icon {name=bell, size=24}` 里的 `name` 就是图标文件名（不含 `.svg`）。

### 4.2 三条扩展路径

1. `@define` 用 DesignMockdown 自举新组件（零代码，用语言组合语言）；
2. 组件注册表：TS 插件注册新组件（`registerComponent`，或 `--components` 加载外部文件）；
3. 逃生舱：`style="..."` 透传一小类 CSS、`@svg` 直接写矢量、`@box` 通用盒子。

第 2 条只影响「有哪些组件」，**不改语法**：注册之后 `@rating` 和内置组件写法完全一样
（属性块、`slot`、`@state`、`hidden` 全都照旧）。

---

## 5. 属性表（L1）

### 5.1 属性表

- **样式属性**（`dir` / `gap` / `p` / `w` / `bg` / `size` …）对所有组件通用，
  键与取值见 [reference.md](reference.md#属性)；
- **组件私有属性**（`variant` / `ph` / `items` …）写在同一种属性块里，见 [reference.md](reference.md#组件)；
- **刻度**（间距 / 字号 / 字重 / 圆角 / 阴影）与**长名等价**（`width→w` 之类）见
  [reference.md](reference.md#刻度)。

布局规则里有两条不看表也容易记错：`position=abs` 的子元素不占流式高度，但仍要写在父组件下面；
`justify` 在 `wrap` 换掉的每一行里独立生效。

### 5.2 `style=` 逃生舱

```designmockdown
@box {style="padding:16px;background:brand;border-radius:8px"}
```

- 分隔符是 `;`；当下一段看起来像 `prop:` 时也接受 `,`；
- 支持：`padding`/`margin`（含单边）、`background`/`background-color`、`border-radius`、`font-size`、`color`；
- **不支持** `calc()` / `var()` / `transform` 之类——布局引擎需要数值，消费不了它们；
- 解析不了的声明**静默跳过**，不报错：逃生舱的语义是「尽力而为」，设计稿不该因为一个坏值渲染不出来；
- 它在所有简写属性**之后**生效，所以能覆盖它们。

### 5.3 `@svg` 终极逃生舱

```designmockdown
@svg {w=48, h=48, color=brand} <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L2 22h20L12 2z"/></svg>
```

- 内容是完整 `<svg>`（viewBox 决定自然尺寸）或裸片段（按 16×16 算）；
- `w`/`h` 覆盖自然尺寸，随后**等比缩放并居中**，不会变形；
- `currentColor` 会替换成 `color` 指定的颜色。

---

## 6. 设计令牌

```designmockdown
@theme
  brand: #4F6EF7
  bg: #FFFFFF
  surface: #F8F9FC
  text: #1A1D29
  text2: #6B7280
  border: #E5E7EB
  success: #10B981
  warning: #F59E0B
  danger: #EF4444
  radius: 8
  font: 14
  gap: 16
```

换一套令牌就是换一套设计体系。令牌全表与三套内置预设见 [reference.md](reference.md#主题与令牌)。

---

## 7. 错误与警告

解析/校验错误抛出 `DesignMockdownError`，带 `line/col` 和修复提示；CLI 会打印源码框。

| 错误 | 触发条件 | 提示 |
|---|---|---|
| `tab indentation is not allowed, use spaces` | 用了 Tab 缩进 | 编辑器的「转换缩进为空格」 |
| `invalid component syntax` | `@` 后不是合法名字 | `@button Login {primary}` |
| `unclosed "{"` | 属性块没闭合 | 补上 `}` |
| `invalid attribute` / `invalid attribute name` | 属性不是 `key=value` 或裸标识符 | — |
| `attribute "x" has no value` | 写了 `key=` 却没给值 | 用裸开关形式 |
| `missing page title` | 第一个页面之前写了组件 | 先写 `@page 名字` |
| `duplicate page title` | 两页同名 | 页面名全文件唯一 |
| `unclosed front-matter block` | 漏了收尾 `---` | 在页面主体前补 `---` |
| `nested front-matter is not supported yet` | front-matter 里出现缩进行 | L2 的 `data:` 块会支持 |
| `invalid front-matter line` | 不是 `key: value` | — |
| `unknown front-matter key "x"` | 键不在白名单 | 支持 title/canvas/theme/width/height/bg/data |
| `unknown canvas "x"` | 画布预设名写错 | 列出可用预设 |
| `canvas needs both width and height` | 只给了一个 | 两个都给或用预设 |
| `unexpected indentation` | 叶子行下出现更深缩进 | 叶子不能有子节点 |
| `duplicate id "#x"` | 页内 ID 重复 | ID 页内唯一 |
| `unknown component "@x"` | 组件名不存在 | 带编辑距离建议 |
| `invalid line inside @theme` / `invalid theme token` | `@theme` 里不是 `key: value` | — |

**警告**（不中断，`check` 命令汇总）：

- 枚举属性值不在允许列表 → 用默认值；
- `span` 不是正整数 → 按 1 处理。

---

## 8. 坐标约定（改渲染器前必读）

- `LayoutBox.x/y` **相对父节点内容区原点**，不是绝对坐标；
- 渲染器每画一个 box 必须包一层 `<g transform="translate(x,y)">`，组件内部一律用局部坐标（自身原点 0,0）；
- `box.children` 由布局器定位；`box.slots` 只测量不定位，由组件渲染函数自行摆放；
- `position=abs` 的子元素**仍然留在 `box.children` 里**（渲染器只遍历这个数组），只是 x/y 改按 `x`/`y` 算，并且排在流式元素之后、按 `z` 升序绘制。

---

## 9. L2 数据绑定与控制流

L2 在 resolver 里一次性完成「求值 + 控制流展开 + 插值」，产出**已展开的普通 AST**。布局器和两个渲染器都不知道 L2 的存在。

### 9.1 插值

文本和属性值里写 `{表达式}`：

```
@text 当前用户：{user.name}
@stat {label=m.label, value=m.value}
```

属性值有两种等价写法：`label={m.label}`（显式花括号）和 `label=m.label`（裸路径简写）。
整个值就是单个引用时保留原类型——`value={m.value}` 出来仍是数字，组件里的数值比较不会坏。

### 9.2 表达式

手写递归下降求值，**不用 `new Function`**（保证确定性且无副作用）：

| 类别 | 支持 |
|---|---|
| 路径 | `user.name` `user.tags[0]` `metrics[1].value` |
| 字面量 | 数字、`"字符串"`、`true` `false` `null` |
| 算术 | `+ - * /`，`+` 在任一侧是字符串时做拼接 |
| 比较 | `== != > < >= <=` |
| 逻辑 | `&& \|\| !`，短路，**返回操作数**（`missing \|\| "默认"` 可取到兜底值） |
| 括号 | `(a + b) * c` |

优先级：`||` < `&&` < 比较 < `+ -` < `* /` < 一元 < 路径。

### 9.3 `@if` 条件渲染

```
@if {user.active}
  @alert 账号已激活 {tone=success}
```

条件为假时**整棵子树丢弃**。条件无法求值时保留分支并给警告（半成品设计稿不该渲染失败）。

### 9.4 `@for` 循环渲染

```
@for m in metrics
  @stat {label=m.label, value=m.value}
```

- 每次迭代克隆子树，循环变量遮蔽外层作用域；`index` 免费可用（`{index}` 从 0 开始）；
- 集合可以是数组、`\|` / `,` 分隔的字符串、或对象（取 values）；空数组渲染 nothing；
- 克隆出的 id 是 `${原id}-${变量名}-${序号}`，**确定且唯一**——id 是动画目标、事件绑定、测试选择器和协同 presence 的锚点，碰撞即正确性 bug；
- 循环可以出现在组件的插槽里，`slot=xxx` 的子元素由循环产出也能正确归集。

### 9.5 失败策略

| 情况 | 行为 |
|---|---|
| 变量不存在 / 表达式写错 | 保留原文 + `check` 输出警告，**不抛错** |
| `@if` 条件无法求值 | 保留分支 + 警告 |
| `@for` 集合无法求值或不是列表 | 渲染 nothing + 警告 |
| 除零 | 得到 `null`（渲染为空），不会出现 `Infinity` |

设计稿允许先写结构后补数据，所以任何求值失败都不能让渲染中断。

---

## 10. 渲染后端

同一棵 LayoutBox 树有三个后端，取舍不同，不要互相「修齐」：

| 后端 | 入口 | 布局方式 | 用途 |
|---|---|---|---|
| SVG | `render/svg.ts` | 绝对坐标，像素确定 | 静态设计稿、交付图、版本管理 |
| DOM | `render/dom.ts` | flexbox，语义化 | 可审查、可响应式、可复制进真实代码库 |
| React | `render/react.ts` | flexbox，内联 style 对象 | 直接落地成 `.tsx` 组件 |

- **DOM 和 React 都不与 SVG 像素一致**，这是既定决策：字体度量和换行规则不同，强行复刻会让输出变得不可读。
- 样式映射只有一处：`render/css.ts`。三个后端都走它，彼此不会漂移。
- 每个盒子带 `data-mk-id` / `data-mk-kind`，测试选择器和事件绑定都锚在它上面。
- 内容等价性有测试保障：SVG 里出现的每一段文字，DOM 和 React 输出里也必须出现（反引号除外——SVG 把它当行内代码标记剥掉，另外两个保留）。
