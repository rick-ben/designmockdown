# 布局与样式

> 布局只有三个关键字，样式只有令牌和短名。
> 这一章讲「摆在哪儿、多大、什么颜色」；每个属性的取值表在 [reference.md](reference.md#属性)。

---

## 1. 默认是列

不写容器时，子元素自上而下排列，宽度撑满父容器：

```designmockdown
@box {p=16, gap=12, bg=surface, rounded=lg}
  @text 标题 {weight=600}
  @text 说明 {size=sm, color=text2}
```

## 2. 横排用 `@row`

```designmockdown
@row {gap=12, justify=between, align=center}
  @text 订单 #1024
  @tag 已发货 {tone=success}
```

`@row` 里子元素按**固有宽度**排开；想让某一项吃掉剩余空间就写 `flex=1`：

```designmockdown
@row {gap=12, align=center}
  @avatar {w=40, h=40}
  @box {flex=1, gap=2}
    @text 林韵 {weight=600}
    @text 设计师 {size=sm, color=text2}
  @icon-button {icon=three-dots}
```

`justify` 管主轴（`start` `center` `end` `between` `around` `evenly`），
`align` 管交叉轴（`start` `center` `end` `stretch`）。`wrap` 换行后，`justify` 在每一行内独立生效。

## 3. 网格用 `@grid`

```designmockdown
@grid {cols=2, gap=12}
  @card 甲
  @card {col=span 2} 整行卡片
  @card 乙
```

等宽单元格、行优先。单个子元素可以写 `col=span N` 跨格；`span` 超过列数时按整行算，剩下的格数放不下就自动换到下一行。

## 4. 尺寸

不写宽高时用组件的固有尺寸；要覆盖就写 `w` / `h`：

```designmockdown
@button 提交 {w=full}          ← 撑满父容器
@image {src=./cover.png, w=320, h=200, rounded=md}
@box {w=50%, min-h=120}        ← 也接受百分比和最小/最大约束
```

`full` 就是父容器的内容宽度。**父容器的内边距已经扣掉了**，所以 `p=16` 里写 `w=full` 不会溢出去。

在 `@row` 里宽度是按 flex 分配的：

```designmockdown
@row {gap=12}
  @box {flex=1}            ← 平分剩余空间
  @box {flex=2}            ← 拿两份
  @box {w=120}             ← 固定宽，不参与分配
```

`w=full` 与 `flex` 同时写时 **flex 优先**，`w=full` 被忽略——否则每个子元素都想要整行。
整行都塞不下时（比如两个 `w=full` 并排）子元素按比例收缩，不会溢出画布。

## 5. 间距

```designmockdown
@box {p=24, gap=12}            ← 内边距 + 子元素间距
@box {p=64 24 0}               ← CSS 简写：上 / 左右 / 下
@box {m=16 0, pt=xl}           ← 外边距 + 单边覆盖
```

间距吃刻度词（`xs` 4 / `sm` 8 / `md` 12 / `lg` 16 / `xl` 24 …），也吃数字。
刻度表和 1 / 2 / 3 / 4 值简写的完整说明见 [reference.md](reference.md#刻度)。

## 6. 绝对定位与 `pin`

默认所有元素都在流里。要让一个盒子脱离流、按坐标摆：

```designmockdown
@card {h=200}
  @tag 限时 {position=abs, x=12, y=12, z=1}
```

`x` / `y` 相对**父节点内容区原点**（父容器 padding 之内），`z` 决定绘制顺序。

更常用的是 `pin`——把子元素钉在父容器的边上，父容器变大变小它跟着走：

```designmockdown
@box {h=64}
  @badge 9 {pin=top-right, offset=4}

@box {h=80}
  @row {pin=bottom, offset=16, justify=center}
    @button 加入购物车 {primary, w=full}
```

- 九个位置：`top-left` `top` `top-right` `left` `center` `right` `bottom-left` `bottom` `bottom-right`；
- `offset` 是从边到内容的距离；
- `pin` 隐含绝对定位：被钉住的盒子**不占流内高度**，父容器不会因此变高；
- 和 `x` / `y` 的区别：`pin` 跟着父容器缩放，父容器变高时底部的内容仍然贴着底；`x` / `y` 是死坐标；
- 被钉住的盒子画在流内容之后，天然盖在上面。

## 7. 颜色只有令牌

```designmockdown
@theme
  brand: #4F6EF7
  radius: 8

@button 立即购买 {primary}
@text 副标题 {color=text2}
```

`primary` / `bg=surface` / `color=text2` / `rounded=lg` 全部走令牌。换一套令牌就是换一套设计体系：

```designmockdown
---
theme: dark
---
```

内置三套预设（`default` / `light` / `dark`），令牌全表见 [reference.md](reference.md#主题与令牌)。
直接写色值（`bg=#FFE8CC`）也支持，但那是例外——不是设计系统。

## 8. 图标和图片

```designmockdown
@icon {name=bell, size=24, color=brand}     ← 内置图标，2078 个
@icon {src=./assets/logo.svg, size=32}      ← 自己的 SVG，跟着 color 走
@image {src=./assets/cover.png, w=320}      ← 本地图片
@box {bg=./assets/bg.png}                   ← 任何组件都能拿图片当背景
```

- 路径相对 **`.dm` 文件所在目录**解析；
- 本地文件转 base64 内联，导出的 SVG 自包含，不依赖旁边的资源目录；
- `http(s)` 链接原样透传，不下载；
- 图标名就是 [bootstrap-icons](https://icons.getbootstrap.com/) 的文件名（`bell`、`graph-up-arrow`…），不带 `.svg`。

## 9. 逃生舱

总有表达不了的那 1%：

```designmockdown
@box {style="padding:16px;background:brand;border-radius:8px"}
@svg {w=48, h=48, color=brand} <svg viewBox="0 0 24 24"><path d="…"/></svg>
```

`style=` 透传一小类 CSS（盒模型、颜色、圆角、字号），在简写属性**之后**生效；
`@svg` 直接吃一段矢量。两者的边界和「哪些声明会被静默跳过」见 [syntax.md](syntax.md)。

---

## 排版细节靠渲染器，不靠你

几点刻意的取舍，省掉一堆手工微调：

- **正文只有一个字号**：`md` 和 `base` 必须相等，同页不会出现两种「正文」；
- **模块间距只有一个来源**：由 `@section` 的 `margin-top` 统一负责，`@box` 不留底部 padding；
- **`rounded=full` 折算成短边一半**：不会把宽盒子画成两端尖的椭圆；
- **小字用 `text2` 不用 `text3`**：10–11px 的轴标签、时间戳远看会融进背景。
