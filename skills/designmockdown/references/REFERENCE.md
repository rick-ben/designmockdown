# DesignMockdown 速查（给 LLM）

> 由 `node src/cli.ts docs` 从 `src/core/spec.ts` 和组件注册表生成，**不要手改**。
> 这是写 `.dm` 时的完整事实表：语法、组件、属性、刻度、令牌。语义和取舍见 `docs/syntax.md`。

irVersion 1 · 组件 57 个 · 图标 2078 个 · 画布预设 8 个

## 语法

**frontMatter**

```designmockdown
---
canvas: phone
theme: light
title: 咖啡商城原型
---
```

**page**

```designmockdown
@page 登录页 {x=0, y=0, canvas=phone}
```

**section**

```designmockdown
@section 账号
```

**component**

```designmockdown
@button 提交 {primary}
```

**children**

```designmockdown
@box {p=16, bg=surface, rounded=lg}
  @text 内容
```

**attributeBlock**

```designmockdown
@button 提交 {primary, size=sm}
```

**flag**

```designmockdown
@button 提交 {primary}
```

**id**

```designmockdown
@card #hero 标题
@table {id=sales}
```

**slot**

```designmockdown
@input 手机号
  @button 获取验证码 {slot=append}
```

**table**

```designmockdown
@table {id=sales}
  | 月份 | 销量 |
  | 一月 | 12 |
```

**chart**

```designmockdown
@table {id=sales, hidden}
  | 月份 | 销量 |
  | 一月 | 12 |
@chart-bar {from=#sales}
```

**annotate**

```designmockdown
> 这里需要和产品确认
```

**comment**

```designmockdown
// 设计说明
# 也可以这样写注释
```

**theme**

```designmockdown
@theme
  brand: #4F6EF7
```

**interpolation**

```designmockdown
@text 当前用户：{user.name}
```

**condition**

```designmockdown
@if {user.active}
  @alert 账号已激活 {tone=success}
```

**loop**

```designmockdown
@for m in metrics
  @stat {label=m.label, value=m.value}
```

**state**

```designmockdown
@button 提交 {primary}
  @state hover
    loading: true
```

**anim**

```designmockdown
@text 欢迎回来
  @anim slide-up
    duration: 400ms
```

**define**

```designmockdown
@define stat-card
  @text {{label}} {size=sm}

@page 示例
@stat-card {label=日活}
```

**pin**

```designmockdown
@box {pin=top-right, offset=12}
  @text HOT
```

**onclick**

```designmockdown
@button 详情 {onclick=toggle:detail-panel}
```

## 全局样式属性

所有组件通用，和组件私有属性写在同一个 `{…}` 块里。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `dir` | `row` `column` | 主轴方向；`@row` / `@col` 已经预设 |
| `wrap` | 开关 | 行内放不下时换行，`justify` 在每一行内独立生效 |
| `justify` | `start` `center` `end` `between` `around` `evenly` | 主轴分布 |
| `align` | `start` `center` `end` `stretch` | 交叉轴对齐 |
| `align-self` | 同 `align` | 单个子元素覆盖父级的 `align` |
| `flex` | 数字 | 占据剩余空间的比例 |
| `order` | 整数 | 流式布局里的视觉顺序，没写的保持源码顺序 |
| `position` | `static` `abs` | 绝对定位；不占流式高度，但仍写在父组件下面 |
| `x` | 数字 | `position=abs` 时相对父内容区原点的横向偏移 |
| `y` | 数字 | `position=abs` 时相对父内容区原点的纵向偏移 |
| `z` | 整数 | 绝对定位元素的绘制顺序，大的在上 |
| `overflow` | `visible` `hidden` | 裁剪溢出内容（子元素一起裁） |
| `hidden` | 开关 | 留在源码里但不出现在画布上：图表还能引用它命名的表格 |
| `gap` | 刻度词 / 数字 | 子元素间距 |
| `w` | 数字 / `full` / `50%` | 宽度 |
| `h` | 数字 / `full` / `50%` | 高度 |
| `min-w` | 数字 | 最小宽度 |
| `max-w` | 数字 | 最大宽度 |
| `min-h` | 数字 | 最小高度 |
| `max-h` | 数字 | 最大高度 |
| `p` | 刻度词 / 数字 | 内边距，支持 CSS 1 / 2 / 3 / 4 值简写 |
| `pt` | 刻度词 / 数字 | 上内边距 |
| `pr` | 刻度词 / 数字 | 右内边距 |
| `pb` | 刻度词 / 数字 | 下内边距 |
| `pl` | 刻度词 / 数字 | 左内边距 |
| `m` | 刻度词 / 数字 | 外边距，简写形式与 `p` 相同 |
| `mt` | 刻度词 / 数字 | 上外边距 |
| `mr` | 刻度词 / 数字 | 右外边距 |
| `mb` | 刻度词 / 数字 | 下外边距 |
| `ml` | 刻度词 / 数字 | 左外边距 |
| `bg` | 令牌 / 颜色 / 路径 | 背景：令牌名、颜色、图片路径或 `none` |
| `rounded` | `none` `sm` `md` `lg` `full` | 圆角；`full` 会折算成短边一半，不会变成椭圆 |
| `bw` | 数字 | 边框宽度 |
| `border` | 令牌 / 颜色 | 边框颜色 |
| `shadow` | `none` `sm` `md` `lg` | 阴影层级 |
| `op` | 数字 | 透明度 0–1 |
| `size` | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | 字号；也是组件私有尺寸（如图标）唯一的入口，没有第二个 `size` |
| `weight` | `light` `normal` `medium` `semibold` `bold` | 字重 |
| `line` | 数字 | 行高，单位 px（渲染时是绝对值，不是倍率） |
| `ls` | 数字 | 字距 |
| `text-align` | `left` `center` `right` | 文本对齐 |
| `color` | 令牌 / 颜色 | 文字颜色 |

## 非样式属性

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `style` | 声明串 | CSS 逃生舱，在所有简写属性之后生效：`style="padding:16px;color:brand"` |
| `slot` | 插槽名 | 把子元素送进父组件的插槽，例如 `@input` 的 `append` |
| `id` | 名字 | 给节点起名（写在属性块里）；图表的 `from=#名字` 靠它引用表格 |
| `from` | `#id` | 图表的数据来源：`from=#表格id`，第一列当标签，其余数字列各一个系列 |
| `col` | `span N` | `@grid` 的子元素跨格：`col=span 2` |

## 刻度

**间距刻度（8pt 体系）。`p` / `m` / `gap` 都吃这套词**：`none` 0 · `xs` 4 · `sm` 8 · `md` 12 · `lg` 16 · `xl` 24 · `xxl` 32 · `xxxl` 48 · `huge` 64

**字号刻度。正文只有一个值（`md` 与 `base` 必须相等），否则同页会出现两种正文字号**：`xs` 11 · `sm` 12 · `md` 14 · `base` 14 · `lg` 16 · `xl` 20 · `xxl` 24 · `xxxl` 32

**字重刻度，也可以直接写数字**：`light` 300 · `normal` 400 · `medium` 500 · `semibold` 600 · `bold` 700

**圆角刻度，值最终指向主题里的半径令牌**：`none` 0 · `sm` radius-sm · `md` radius · `lg` radius-lg · `full` radius-full

**阴影刻度，值最终指向主题里的阴影令牌**：`none` none · `sm` shadow-sm · `md` shadow · `lg` shadow-lg

## 画布预设

- `phone` 375 × 812
- `phone-lg` 414 × 896
- `tablet` 768 × 1024
- `desktop` 1440 × 900
- `laptop` 1280 × 800
- `web` 1200 × 800
- `wide` 1920 × 1080
- `watch` 184 × 224

## 令牌

内置主题 `default` `light` `dark`。令牌名可以直接写进 `bg=` / `color=` / `rounded=` 之类的属性：

`brand` · `brand-strong` · `brand-soft` · `bg` · `surface` · `surface-2` · `text` · `text2` · `text3` · `placeholder` · `border` · `border-2` · `success` · `success-soft` · `warning` · `warning-soft` · `danger` · `danger-soft` · `info` · `white` · `black` · `radius` · `radius-sm` · `radius-lg` · `radius-full` · `font` · `font-sm` · `font-lg` · `font-xl` · `font-xxl` · `gap` · `gap-sm` · `gap-lg` · `shadow` · `shadow-sm` · `shadow-lg`

默认值见 `docs/reference.md`；`@theme` 块可以覆写任意一个，也能新增。

## 组件

每个组件都可以带属性块、`#id`、子节点和 `slot`。“子”列表示能接子节点；“私有属性”列是它自己的默认值——全局样式属性（`size` / `bg` / `w` …）对所有组件都能写，不在这里重复。

### 布局

| 组件 | 子 | 内容示例 | 私有属性（默认值 / 取值） |
| --- | --- | --- | --- |
| `@box` | ✓ | — | p=0 |
| `@row` | ✓ | — | dir:row\|column align:start\|center\|end\|stretch gap=8 |
| `@col` | ✓ | — | dir:row\|column gap=8 |
| `@grid` | ✓ | — | cols=2 gap=12 |
| `@divider` |  | — | m=16 0 |
| `@spacer` |  | — | h=16 |

### 内容

| 组件 | 子 | 内容示例 | 私有属性（默认值 / 取值） |
| --- | --- | --- | --- |
| `@text` |  | `标题文字` | — |
| `@image` |  | — | w=120 h=120 rounded:none\|sm\|md\|lg\|full bg=surface-2 |
| `@icon` |  | `star` | size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl color=text |
| `@svg` |  | — | — |
| `@code` |  | `const a = 1` | bg=surface-2 p=12 rounded:none\|sm\|md\|lg\|full size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl color=text |
| `@quote` |  | `引用的一段话` | p=16 bg=surface rounded:none\|sm\|md\|lg\|full color=text2 |

### 容器

| 组件 | 子 | 内容示例 | 私有属性（默认值 / 取值） |
| --- | --- | --- | --- |
| `@scroll` | ✓ | — | h=240 p=12 gap=8 bg=surface rounded:none\|sm\|md\|lg\|full border=border overflow:visible\|hidden |
| `@stack` | ✓ | — | w=280 h=180 rounded:none\|sm\|md\|lg\|full |
| `@sidebar` | ✓ | `导航` | panel=240 p=12 gap=4 bg=surface border=border |
| `@form` | ✓ | `表单` | gap=16 |
| `@tabs` | ✓ | `标签页` | h=40 items=Tab one\|Tab two… active=0 |
| `@accordion` | ✓ | `折叠面板` | items=Section one\|Sec… open=0 p=12 bg=bg rounded:none\|sm\|md\|lg\|full border=border |

### 控件

| 组件 | 子 | 内容示例 | 私有属性（默认值 / 取值） |
| --- | --- | --- | --- |
| `@button` |  | `按钮` | h=40 p=0 16 rounded:none\|sm\|md\|lg\|full size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl variant:primary\|secondary\|ghost\|danger\|link |
| `@icon-button` |  | — | w=40 h=40 rounded:none\|sm\|md\|lg\|full variant:primary\|secondary\|ghost\|danger\|link icon=three-dots |
| `@fab` |  | `＋` | w=56 h=56 rounded:none\|sm\|md\|lg\|full variant:primary\|secondary\|ghost\|danger\|link icon=plus |
| `@input` |  | `请输入内容` | h=44 p=0 12 rounded:none\|sm\|md\|lg\|full bg=surface border=border size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl overflow:visible\|hidden |
| `@textarea` |  | `多行文本` | h=96 p=12 rounded:none\|sm\|md\|lg\|full bg=surface border=border size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl |
| `@select` |  | `请选择` | h=44 p=0 12 rounded:none\|sm\|md\|lg\|full bg=surface border=border size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl |
| `@checkbox` |  | `同意条款` | box=18 gap=8 |
| `@radio` |  | `选项一` | box=18 gap=8 |
| `@switch` |  | `开关` | w=48 h=28 |
| `@slider` |  | — | w=200 h=24 |
| `@stepper` |  | `数量` | h=32 value=1 |
| `@search` |  | `搜索` | h=36 p=0 12 rounded:none\|sm\|md\|lg\|full bg=surface size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl ph=Search |
| `@segmented` |  | `选项` | h=32 rounded:none\|sm\|md\|lg\|full bg=surface-2 p=2 options=A\|B |

### 导航

| 组件 | 子 | 内容示例 | 私有属性（默认值 / 取值） |
| --- | --- | --- | --- |
| `@navbar` |  | `页面标题` | h=44 p=0 12 bg=bg border=border |
| `@tabbar` |  | `首页` | h=56 bg=bg border=border items=Home\|Messages\|Me icons=house\|bell\|pers… active=0 |
| `@breadcrumb` |  | `首页 / 列表` | h=20 size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl color=text2 items=Home\|Category\|D… |
| `@pagination` |  | `‹ 1 2 3 ›` | h=32 size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl total=5 current=1 |
| `@menu` |  | `菜单项` | p=4 bg=bg rounded:none\|sm\|md\|lg\|full border=border items=Option one\|Opti… active=-1 |
| `@drawer` | ✓ | `抽屉` | w=280 h=400 p=16 bg=bg shadow:none\|sm\|md\|lg |
| `@steps` |  | `第一步` | h=48 size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl items=Step one\|Step t… current=1 |

### 数据

| 组件 | 子 | 内容示例 | 私有属性（默认值 / 取值） |
| --- | --- | --- | --- |
| `@card` | ✓ | `卡片标题` | p=16 bg=bg rounded:none\|sm\|md\|lg\|full border=border gap=12 |
| `@stat` |  | `1,286` | p=16 bg=surface rounded:none\|sm\|md\|lg\|full border=border gap=4 size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl |
| `@list` |  | — | bg=bg rounded:none\|sm\|md\|lg\|full border=border items=Item one\|Item t… |
| `@table` |  | — | bg=bg rounded:none\|sm\|md\|lg\|full border=border size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl |
| `@chart-line` |  | — | w=320 h=160 p=12 data=12,18,15,26,22,… labels= color=brand from= |
| `@chart-bar` |  | — | w=320 h=160 p=12 data=12,18,15,26,22,… labels= color=brand from= |
| `@chart-pie` |  | — | w=200 h=160 p=12 data=40,30,20,10 labels=A\|B\|C\|D from= |
| `@progress` |  | — | w=240 h=8 rounded:none\|sm\|md\|lg\|full value=60 color=brand |
| `@avatar` |  | `A` | w=40 h=40 rounded:none\|sm\|md\|lg\|full bg=brand-soft color=brand |
| `@badge` |  | `12` | h=18 p=0 6 rounded:none\|sm\|md\|lg\|full bg=danger color=white size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl |
| `@tag` |  | `标签` | h=22 p=0 8 rounded:none\|sm\|md\|lg\|full size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl tone:brand\|success\|warning\|danger\|info\|neutral |
| `@timeline` |  | `事件` | p=8 items=Event one\|Event… |
| `@calendar` |  | `日历` | w=280 h=260 p=12 bg=bg rounded:none\|sm\|md\|lg\|full border=border days=31 |

### 反馈

| 组件 | 子 | 内容示例 | 私有属性（默认值 / 取值） |
| --- | --- | --- | --- |
| `@toast` |  | `操作成功` | h=36 p=0 14 rounded:none\|sm\|md\|lg\|full bg=text color=bg size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl |
| `@modal` | ✓ | `对话框标题` | w=280 p=20 bg=bg rounded:none\|sm\|md\|lg\|full shadow:none\|sm\|md\|lg gap=12 |
| `@skeleton` |  | — | w=200 h=14 rounded:none\|sm\|md\|lg\|full bg=surface-2 |
| `@empty` |  | `暂无数据` | w=200 h=140 gap=8 color=text3 |
| `@alert` |  | `提示信息` | p=12 14 rounded:none\|sm\|md\|lg\|full gap=10 tone:brand\|success\|warning\|danger\|info\|neutral size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl |
| `@loading` |  | `加载中` | h=40 gap=10 size:xs\|sm\|md\|base\|lg\|xl\|xxl\|xxxl color=text2 |

## 指令

- `@page` — 开始一页；可带 x / y / canvas，一个文件可以有多页
- `@section` — 页内分组标题，不占布局高度（不是 # 标题，# 是注释）
- `@theme` — 本页的令牌覆写，块内一行一个 `名字: 值`
- `@define` — 定义可复用组件；占位符写 {{名字}}，定义块本身不渲染
- `@state` — 交互状态覆写，写在组件下一级；一次应用一个，用 `--state` 或 `?state=` 选择
- `@anim` — 入场动效，写在组件下一级；SVG 默认不输出，开启 `animate` 后以 CSS 动画播放
- `@if` — 条件渲染，条件为假时整棵子树丢弃；求值失败时保留分支并警告
- `@for` — 循环渲染，循环变量 + index 自动可用，克隆 id 为 `${id}-${变量}-${序号}`
- `hidden` — {hidden} 让元素留在源码里但不出现在画布上（图表仍可引用它命名过的表格）
- `slot` — {slot=名字} 把子元素放进父组件的插槽，例如 input 的 append
- `table` — 管道表格行属于它上面最近的 @table；命名用 {id=名字}
- `annotation` — `>` 开头是黄色便签，`//` 或行首 `#` 是注释

## 自查

```bash
node src/cli.ts check design.dm --json    # 有错按 pos 修，不要猜
node src/cli.ts export design.dm -o design.svg
```
