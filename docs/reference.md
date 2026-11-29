# DesignMockdown 语言参考

> 本文件由代码生成，**不要手工编辑**：改 `src/core/spec.ts`（属性说明、刻度、语法片段）或组件注册表，
> 然后跑 `node src/cli.ts docs`。CI 里的 `docs --check` 会拦住忘记重新生成的情况。
>
> 规则与语义（缩进、属性块、错误、坐标约定、L2、三个后端的取舍）在 [syntax.md](syntax.md)。

irVersion: 1 · 组件 57 个 · 图标 2078 个

## 属性

样式属性对所有组件通用，可以和组件私有属性写在同一个 `{…}` 块里。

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

### 非样式属性

这些不进入 `Style`：由解析器或特定组件消费，所以不会出现在上面的表里。

| 属性 | 取值 | 说明 |
| --- | --- | --- |
| `style` | 声明串 | CSS 逃生舱，在所有简写属性之后生效：`style="padding:16px;color:brand"` |
| `slot` | 插槽名 | 把子元素送进父组件的插槽，例如 `@input` 的 `append` |
| `id` | 名字 | 给节点起名（写在属性块里）；图表的 `from=#名字` 靠它引用表格 |
| `from` | `#id` | 图表的数据来源：`from=#表格id`，第一列当标签，其余数字列各一个系列 |
| `col` | `span N` | `@grid` 的子元素跨格：`col=span 2` |

### 长名等价

左边是读起来顺口的写法，右边是源码里的规范名。两者等价，`fmt` 不会替你换掉。

`width`→`w` · `height`→`h` · `background`→`bg` · `placeholder`→`ph` · `padding`→`p` · `margin`→`m` · `letter-spacing`→`ls` · `line-height`→`line` · `font-size`→`size` · `font-weight`→`weight` · `text-align`→`align` · `border-radius`→`rounded` · `border-color`→`border` · `border-width`→`bw` · `opacity`→`op` · `direction`→`dir` · `flex-grow`→`flex` · `align-items`→`align` · `justify-content`→`justify` · `flex-wrap`→`wrap` · `z-index`→`z`

## 刻度

**间距刻度（8pt 体系）。`p` / `m` / `gap` 都吃这套词**

`none` 0 · `xs` 4 · `sm` 8 · `md` 12 · `lg` 16 · `xl` 24 · `xxl` 32 · `xxxl` 48 · `huge` 64

**字号刻度。正文只有一个值（`md` 与 `base` 必须相等），否则同页会出现两种正文字号**

`xs` 11 · `sm` 12 · `md` 14 · `base` 14 · `lg` 16 · `xl` 20 · `xxl` 24 · `xxxl` 32

**字重刻度，也可以直接写数字**

`light` 300 · `normal` 400 · `medium` 500 · `semibold` 600 · `bold` 700

**圆角刻度，值最终指向主题里的半径令牌**

`none` 0 · `sm` radius-sm · `md` radius · `lg` radius-lg · `full` radius-full

**阴影刻度，值最终指向主题里的阴影令牌**

`none` none · `sm` shadow-sm · `md` shadow · `lg` shadow-lg

## 页面与文档

### front-matter 键

写在文件最前面的 `---` 块里，对每一页生效。

| 键 | 取值 | 说明 |
| --- | --- | --- |
| `title` | 字符串 | 文档标题：预览 / 导出 HTML 的浏览器标签名，缺省用文件名 |
| `canvas` | `phone` `phone-lg` `tablet` `desktop` `laptop` `web` `wide` `watch` | 全文件默认画布 |
| `width` | 正整数 | 自定义画布宽，必须与 `height` 同时给 |
| `height` | 正整数 | 自定义画布高，必须与 `width` 同时给 |
| `theme` | `default` `light` `dark` | 全文件默认主题 |
| `bg` | 图片路径 | 画布背景图，相对 `.dm` 所在目录解析 |
| `data` | 缩进块 | 页面数据作用域，唯一接受缩进块的键（YAML 扁平子集） |

### `@page` 属性

写在页面名后，只影响这一页。

| 键 | 取值 | 说明 |
| --- | --- | --- |
| `x` | 整数 | 在无限画布上的横向位置；省略则自动排到右侧 |
| `y` | 整数 | 在无限画布上的纵向位置 |
| `canvas` | `phone` `phone-lg` `tablet` `desktop` `laptop` `web` `wide` `watch` | 覆盖本页画布 |
| `width` | 正整数 | 本页自定义宽，必须与 `height` 同时给 |
| `height` | 正整数 | 本页自定义高，必须与 `width` 同时给 |
| `theme` | `default` `light` `dark` | 覆盖本页主题 |
| `bg` | 图片路径 | 覆盖本页背景 |

### 画布预设

| 名字 | 尺寸 |
| --- | --- |
| `phone` | 375 × 812 |
| `phone-lg` | 414 × 896 |
| `tablet` | 768 × 1024 |
| `desktop` | 1440 × 900 |
| `laptop` | 1280 × 800 |
| `web` | 1200 × 800 |
| `wide` | 1920 × 1080 |
| `watch` | 184 × 224 |

### 主题与令牌

内置主题：`default` `light` `dark`。`@theme` 块按名字覆写下面这套令牌，换一套就是换一套设计体系。

| 令牌 | default（light） |
| --- | --- |
| `brand` | `#4F6EF7` |
| `brand-strong` | `#3B56D9` |
| `brand-soft` | `#EBEFFE` |
| `bg` | `#FFFFFF` |
| `surface` | `#F7F8FC` |
| `surface-2` | `#EEF1F8` |
| `text` | `#1A1D29` |
| `text2` | `#5F6672` |
| `text3` | `#86868B` |
| `placeholder` | `#AEB4BE` |
| `border` | `#E5E7EB` |
| `border-2` | `#D1D5DB` |
| `success` | `#10B981` |
| `success-soft` | `#E7F8F1` |
| `warning` | `#F59E0B` |
| `warning-soft` | `#FEF4E6` |
| `danger` | `#EF4444` |
| `danger-soft` | `#FDECEC` |
| `info` | `#3B82F6` |
| `white` | `#FFFFFF` |
| `black` | `#000000` |
| `radius` | `8` |
| `radius-sm` | `6` |
| `radius-lg` | `12` |
| `radius-full` | `9999` |
| `font` | `14` |
| `font-sm` | `12` |
| `font-lg` | `16` |
| `font-xl` | `20` |
| `font-xxl` | `28` |
| `gap` | `16` |
| `gap-sm` | `8` |
| `gap-lg` | `24` |
| `shadow` | `0 1px 3px rgba(16,24,40,.08)` |
| `shadow-sm` | `0 1px 2px rgba(16,24,40,.06)` |
| `shadow-lg` | `0 8px 24px rgba(16,24,40,.12)` |

## 组件

每个组件都可以带属性块、`#id`、子节点和 `slot`；下面是它自己的属性和一个能直接跑的示例。

### 布局（6）

#### `@box`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `p` | 数字 | — | `0` |

```designmockdown
@box {p=10, bg=surface, rounded=8}
  @text 内容
```

#### `@row`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `dir` | 枚举 | `row` `column` | `row` |
| `align` | 枚举 | `start` `center` `end` `stretch` | `center` |
| `gap` | 数字 | — | `8` |

```designmockdown
@row {gap=8}
  @button 一
  @button 二
```

#### `@col`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `dir` | 枚举 | `row` `column` | `column` |
| `gap` | 数字 | — | `8` |

```designmockdown
@col {gap=8}
  @button 一
  @button 二
```

#### `@grid`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `cols` | 数字 | — | `2` |
| `gap` | 数字 | — | `12` |

子元素写 `col=span N` 跨格；超过列数时按整行算，剩下的格数放不下就换到下一行。

```designmockdown
@grid {cols=2, gap=8}
  @card 甲
  @card 乙
  @card 丙
  @card 丁
```

#### `@divider`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `m` | 文本 | — | `16 0` |

```designmockdown
@divider 分 隔
```

#### `@spacer`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `16` |

```designmockdown
@box {p=8, bg=surface, rounded=8}
  @text 上
  @spacer {h=14}
  @text 下
```

### 内容（6）

#### `@text`

```designmockdown
@text 标题文字
```

#### `@image`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `120` |
| `h` | 数字 | — | `120` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `bg` | 文本 | — | `surface-2` |

```designmockdown
@image
```

#### `@icon`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `size` | 数字 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `20` |
| `color` | 文本 | — | `text` |

```designmockdown
@icon star
```

#### `@svg`

```designmockdown
@svg
```

#### `@code`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `bg` | 文本 | — | `surface-2` |
| `p` | 数字 | — | `12` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `sm` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |
| `color` | 文本 | — | `text` |

```designmockdown
@code const a = 1
```

#### `@quote`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `p` | 数字 | — | `16` |
| `bg` | 文本 | — | `surface` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `color` | 文本 | — | `text2` |

```designmockdown
@quote 引用的一段话
```

### 容器（6）

#### `@scroll`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `240` |
| `p` | 数字 | — | `12` |
| `gap` | 数字 | — | `8` |
| `bg` | 文本 | — | `surface` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `border` | 文本 | — | `border` |
| `overflow` | 枚举 | `visible` `hidden` | `hidden` |

```designmockdown
@scroll {h=96}
  @text 滚动内容
```

#### `@stack`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `280` |
| `h` | 数字 | — | `180` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |

```designmockdown
@stack {h=92}
  @card 底层 {p=10}
  @card 上层 {x=16, y=14, p=10}
```

#### `@sidebar`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `panel` | 数字 | — | `240` |
| `p` | 数字 | — | `12` |
| `gap` | 数字 | — | `4` |
| `bg` | 文本 | — | `surface` |
| `border` | 文本 | — | `border` |

```designmockdown
@sidebar {h=96}
  @text 侧栏
```

#### `@form`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `gap` | 数字 | — | `16` |

子元素写 `label=字段名` 生成字段标题。

```designmockdown
@form {gap=8, p=10}
  @input 手机号
  @button 提交 {primary}
```

#### `@tabs`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `40` |
| `items` | 文本 | — | `Tab one\|Tab two\|Tab three` |
| `active` | 数字 | — | `0` |

```designmockdown
@tabs 标签页
```

#### `@accordion`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `items` | 文本 | — | `Section one\|Section two\|Section three` |
| `open` | 数字 | — | `0` |
| `p` | 数字 | — | `12` |
| `bg` | 文本 | — | `bg` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `border` | 文本 | — | `border` |

```designmockdown
@accordion 折叠面板
```

### 控件（13）

#### `@button`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `40` |
| `p` | 文本 | — | `0 16` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `md` |
| `variant` | 枚举 | `primary` `secondary` `ghost` `danger` `link` | `primary` |

```designmockdown
@button 按钮
```

#### `@icon-button`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `40` |
| `h` | 数字 | — | `40` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `variant` | 枚举 | `primary` `secondary` `ghost` `danger` `link` | `ghost` |
| `icon` | 文本 | — | `three-dots` |

```designmockdown
@icon-button
```

#### `@fab`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `56` |
| `h` | 数字 | — | `56` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `full` |
| `variant` | 枚举 | `primary` `secondary` `ghost` `danger` `link` | `primary` |
| `icon` | 文本 | — | `plus` |

```designmockdown
@fab ＋
```

#### `@input`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `44` |
| `p` | 文本 | — | `0 12` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `bg` | 文本 | — | `surface` |
| `border` | 文本 | — | `border` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `md` |
| `overflow` | 枚举 | `visible` `hidden` | `hidden` |

`@button {slot=append}` 会放进右侧插槽。

```designmockdown
@input 请输入内容
```

#### `@textarea`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `96` |
| `p` | 数字 | — | `12` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `bg` | 文本 | — | `surface` |
| `border` | 文本 | — | `border` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `md` |

```designmockdown
@textarea 多行文本
```

#### `@select`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `44` |
| `p` | 文本 | — | `0 12` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `bg` | 文本 | — | `surface` |
| `border` | 文本 | — | `border` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `md` |

```designmockdown
@select 请选择
```

#### `@checkbox`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `box` | 数字 | — | `18` |
| `gap` | 数字 | — | `8` |

```designmockdown
@checkbox 同意条款
```

#### `@radio`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `box` | 数字 | — | `18` |
| `gap` | 数字 | — | `8` |

```designmockdown
@radio 选项一
```

#### `@switch`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `48` |
| `h` | 数字 | — | `28` |

```designmockdown
@switch 开关
```

#### `@slider`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `200` |
| `h` | 数字 | — | `24` |

```designmockdown
@slider
```

#### `@stepper`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `32` |
| `value` | 数字 | — | `1` |

```designmockdown
@stepper 数量
```

#### `@search`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `36` |
| `p` | 文本 | — | `0 12` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `full` |
| `bg` | 文本 | — | `surface` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |
| `ph` | 文本 | — | `Search` |

```designmockdown
@search 搜索
```

#### `@segmented`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `32` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `bg` | 文本 | — | `surface-2` |
| `p` | 数字 | — | `2` |
| `options` | 文本 | — | `A\|B` |

```designmockdown
@segmented 选项
```

### 导航（7）

#### `@navbar`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `44` |
| `p` | 文本 | — | `0 12` |
| `bg` | 文本 | — | `bg` |
| `border` | 文本 | — | `border` |

```designmockdown
@navbar 页面标题
```

#### `@tabbar`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `56` |
| `bg` | 文本 | — | `bg` |
| `border` | 文本 | — | `border` |
| `items` | 文本 | — | `Home\|Messages\|Me` |
| `icons` | 文本 | — | `house\|bell\|person` |
| `active` | 数字 | — | `0` |

```designmockdown
@tabbar 首页
```

#### `@breadcrumb`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `20` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |
| `color` | 文本 | — | `text2` |
| `items` | 文本 | — | `Home\|Category\|Detail` |

```designmockdown
@breadcrumb 首页 / 列表
```

#### `@pagination`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `32` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |
| `total` | 数字 | — | `5` |
| `current` | 数字 | — | `1` |

```designmockdown
@pagination ‹ 1 2 3 ›
```

#### `@menu`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `p` | 数字 | — | `4` |
| `bg` | 文本 | — | `bg` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `border` | 文本 | — | `border` |
| `items` | 文本 | — | `Option one\|Option two\|Option three` |
| `active` | 数字 | — | `-1` |

```designmockdown
@menu 菜单项
```

#### `@drawer`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `280` |
| `h` | 数字 | — | `400` |
| `p` | 数字 | — | `16` |
| `bg` | 文本 | — | `bg` |
| `shadow` | 枚举 | `none` `sm` `md` `lg` | `lg` |

```designmockdown
@drawer 标题
  @text 抽屉内容
```

#### `@steps`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `48` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |
| `items` | 文本 | — | `Step one\|Step two\|Step three` |
| `current` | 数字 | — | `1` |

```designmockdown
@steps 第一步
```

### 数据（13）

#### `@card`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `p` | 数字 | — | `16` |
| `bg` | 文本 | — | `bg` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `lg` |
| `border` | 文本 | — | `border` |
| `gap` | 数字 | — | `12` |

```designmockdown
@card 卡片标题 {p=10}
  @text 副标题 {size=sm}
```

#### `@stat`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `p` | 数字 | — | `16` |
| `bg` | 文本 | — | `surface` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `lg` |
| `border` | 文本 | — | `border` |
| `gap` | 数字 | — | `4` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `xxl` |

```designmockdown
@stat 1,286
```

#### `@list`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `bg` | 文本 | — | `bg` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `lg` |
| `border` | 文本 | — | `border` |
| `items` | 文本 | — | `Item one\|Item two\|Item three` |

```designmockdown
@list
```

#### `@table`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `bg` | 文本 | — | `bg` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `lg` |
| `border` | 文本 | — | `border` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |

用 `{id=名字}` 命名（行尾 `#名字` 会被当成内容）；图表可以用 `from=#名字` 引用，`{hidden}` 后仍可引用。

```designmockdown
@table {w=252}
  | 名称 | 数量 |
  | 咖啡 | 2 |
  | 面包 | 1 |
```

#### `@chart-line`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `320` |
| `h` | 数字 | — | `160` |
| `p` | 数字 | — | `12` |
| `data` | 文本 | — | `12,18,15,26,22,34,30,42` |
| `labels` | 文本 | — | （空） |
| `color` | 文本 | — | `brand` |
| `from` | 文本 | — | （空） |

```designmockdown
@chart-line
```

#### `@chart-bar`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `320` |
| `h` | 数字 | — | `160` |
| `p` | 数字 | — | `12` |
| `data` | 文本 | — | `12,18,15,26,22,34` |
| `labels` | 文本 | — | （空） |
| `color` | 文本 | — | `brand` |
| `from` | 文本 | — | （空） |

```designmockdown
@chart-bar
```

#### `@chart-pie`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `200` |
| `h` | 数字 | — | `160` |
| `p` | 数字 | — | `12` |
| `data` | 文本 | — | `40,30,20,10` |
| `labels` | 文本 | — | `A\|B\|C\|D` |
| `from` | 文本 | — | （空） |

```designmockdown
@chart-pie
```

#### `@progress`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `240` |
| `h` | 数字 | — | `8` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `full` |
| `value` | 数字 | — | `60` |
| `color` | 文本 | — | `brand` |

```designmockdown
@progress
```

#### `@avatar`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `40` |
| `h` | 数字 | — | `40` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `full` |
| `bg` | 文本 | — | `brand-soft` |
| `color` | 文本 | — | `brand` |

```designmockdown
@avatar A
```

#### `@badge`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `18` |
| `p` | 文本 | — | `0 6` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `full` |
| `bg` | 文本 | — | `danger` |
| `color` | 文本 | — | `white` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `xs` |

```designmockdown
@badge 12
```

#### `@tag`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `22` |
| `p` | 文本 | — | `0 8` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `sm` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `xs` |
| `tone` | 枚举 | `brand` `success` `warning` `danger` `info` `neutral` | `neutral` |

```designmockdown
@tag 标签
```

#### `@timeline`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `p` | 数字 | — | `8` |
| `items` | 文本 | — | `Event one\|Event two\|Event three` |

```designmockdown
@timeline 事件
```

#### `@calendar`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `280` |
| `h` | 数字 | — | `260` |
| `p` | 数字 | — | `12` |
| `bg` | 文本 | — | `bg` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `lg` |
| `border` | 文本 | — | `border` |
| `days` | 数字 | — | `31` |

```designmockdown
@calendar 日历
```

### 反馈（6）

#### `@toast`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `36` |
| `p` | 文本 | — | `0 14` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `full` |
| `bg` | 文本 | — | `text` |
| `color` | 文本 | — | `bg` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |

```designmockdown
@toast 操作成功
```

#### `@modal`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `280` |
| `p` | 数字 | — | `20` |
| `bg` | 文本 | — | `bg` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `lg` |
| `shadow` | 枚举 | `none` `sm` `md` `lg` | `lg` |
| `gap` | 数字 | — | `12` |

```designmockdown
@modal 确认
  @text 弹窗内容
```

#### `@skeleton`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `200` |
| `h` | 数字 | — | `14` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `sm` |
| `bg` | 文本 | — | `surface-2` |

```designmockdown
@skeleton
```

#### `@empty`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `w` | 数字 | — | `200` |
| `h` | 数字 | — | `140` |
| `gap` | 数字 | — | `8` |
| `color` | 文本 | — | `text3` |

```designmockdown
@empty 暂无数据
```

#### `@alert`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `p` | 文本 | — | `12 14` |
| `rounded` | 枚举 | `none` `sm` `md` `lg` `full` | `md` |
| `gap` | 数字 | — | `10` |
| `tone` | 枚举 | `brand` `success` `warning` `danger` `info` `neutral` | `info` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |

```designmockdown
@alert 提示信息
```

#### `@loading`

| 属性 | 类型 | 取值 | 默认 |
| --- | --- | --- | --- |
| `h` | 数字 | — | `40` |
| `gap` | 数字 | — | `10` |
| `size` | 枚举 | `xs` `sm` `md` `base` `lg` `xl` `xxl` `xxxl` | `sm` |
| `color` | 文本 | — | `text2` |

```designmockdown
@loading 加载中
```

## 语法速查

### frontMatter

```designmockdown
---
canvas: phone
theme: light
title: 咖啡商城原型
---
```

### page

```designmockdown
@page 登录页 {x=0, y=0, canvas=phone}
```

### section

```designmockdown
@section 账号
```

### component

```designmockdown
@button 提交 {primary}
```

### children

```designmockdown
@box {p=16, bg=surface, rounded=lg}
  @text 内容
```

### attributeBlock

```designmockdown
@button 提交 {primary, size=sm}
```

### flag

```designmockdown
@button 提交 {primary}
```

### id

```designmockdown
@card #hero 标题
@table {id=sales}
```

### slot

```designmockdown
@input 手机号
  @button 获取验证码 {slot=append}
```

### table

```designmockdown
@table {id=sales}
  | 月份 | 销量 |
  | 一月 | 12 |
```

### chart

```designmockdown
@table {id=sales, hidden}
  | 月份 | 销量 |
  | 一月 | 12 |
@chart-bar {from=#sales}
```

### annotate

```designmockdown
> 这里需要和产品确认
```

### comment

```designmockdown
// 设计说明
# 也可以这样写注释
```

### theme

```designmockdown
@theme
  brand: #4F6EF7
```

### interpolation

```designmockdown
@text 当前用户：{user.name}
```

### condition

```designmockdown
@if {user.active}
  @alert 账号已激活 {tone=success}
```

### loop

```designmockdown
@for m in metrics
  @stat {label=m.label, value=m.value}
```

### state

```designmockdown
@button 提交 {primary}
  @state hover
    loading: true
```

### anim

```designmockdown
@text 欢迎回来
  @anim slide-up
    duration: 400ms
```

### define

```designmockdown
@define stat-card
  @text {{label}} {size=sm}

@page 示例
@stat-card {label=日活}
```

### pin

```designmockdown
@box {pin=top-right, offset=12}
  @text HOT
```

### onclick

```designmockdown
@button 详情 {onclick=toggle:detail-panel}
```

## 指令

| 指令 | 说明 |
| --- | --- |
| `@page` | 开始一页；可带 x / y / canvas，一个文件可以有多页 |
| `@section` | 页内分组标题，不占布局高度（不是 # 标题，# 是注释） |
| `@theme` | 本页的令牌覆写，块内一行一个 `名字: 值` |
| `@define` | 定义可复用组件；占位符写 {{名字}}，定义块本身不渲染 |
| `@state` | 交互状态覆写，写在组件下一级；一次应用一个，用 `--state` 或 `?state=` 选择 |
| `@anim` | 入场动效，写在组件下一级；SVG 默认不输出，开启 `animate` 后以 CSS 动画播放 |
| `@if` | 条件渲染，条件为假时整棵子树丢弃；求值失败时保留分支并警告 |
| `@for` | 循环渲染，循环变量 + index 自动可用，克隆 id 为 `${id}-${变量}-${序号}` |
| `hidden` | {hidden} 让元素留在源码里但不出现在画布上（图表仍可引用它命名过的表格） |
| `slot` | {slot=名字} 把子元素放进父组件的插槽，例如 input 的 append |
| `table` | 管道表格行属于它上面最近的 @table；命名用 {id=名字} |
| `annotation` | `>` 开头是黄色便签，`//` 或行首 `#` 是注释 |

## 图标

图标来自 bootstrap-icons，共 2078 个：`@icon {name=bell, size=24}` 里的 `name` 就是图标文件名（不含 `.svg`）。
