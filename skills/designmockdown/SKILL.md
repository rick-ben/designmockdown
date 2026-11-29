---
name: designmockdown
description: 用 DesignMockdown（.dm）写 UI 设计稿并出图。当用户说「画一个页面」「出个设计稿」「做个原型」「把这个需求画成图」「生成 UI」「改一下这个设计稿」「写个 .dm」「用 DesignMockdown」时触发。覆盖：从需求写 .dm、改现有 .dm、校验、导出 SVG/HTML/DOM/React/PNG、多页 goto 原型、数据绑定与交互态。动手前先读 references/REFERENCE.md（组件与属性的完整事实表）。
---

# DesignMockdown 设计稿

一行一个组件，缩进即嵌套，`{属性}` 决定样式，渲染成 SVG / HTML / DOM / React。
设计稿因此可以 diff、可以 review、能进 git——这也是它值得用文本写的原因。

**动手前先读 `references/REFERENCE.md`**（技能目录下）：组件、属性、刻度的完整事实表，由代码生成、不会过时。
这份 SKILL.md 只讲怎么下笔、怎么自查、怎么交付。

## 先判断场景

| 用户给的 | 做法 |
| --- | --- |
| 一句需求（「画个登录页」） | 从零写：先骨架（front-matter → `@page` → `@section` → 组件），再 `check`，再导出 |
| 一个现成的 `.dm` | 先读文件，**只改需要改的行**，保持原有缩进与属性顺序，改完 `check` |
| 一张参考图 / 截图 | 拆成区块（页头 / 内容 / 底部操作），每块选组件，别逐像素还原 |
| 「导出成图片 / 代码」 | SVG/HTML/DOM/React/PNG 各有命令，见「交付」 |

## 十条硬规则

1. **缩进只用空格**，一级两格。Tab 会直接报错（不是警告）。
2. **只写 REFERENCE.md 里有的组件**。需要新形状就用 `@box` / `@row` / `@grid` 拼，不要编造组件名。
3. **颜色写令牌**：`brand` / `text2` / `surface` / `danger`。十六进制只出现在 `@theme` 块里。
4. **正文只有一个字号**：正文 `md`，次要文字 `sm` + `color=text2`；10–11px 的小字用 `text2` 不用 `text3`。
5. **能不写宽高就不写**：组件都有固有尺寸。要撑满父容器写 `w=full`，要百分比写 `50%`。
6. **布局只有三件套**：默认列、`@row` 横排、`@grid` 格子；对齐用 `justify` / `align`，别用 padding 硬凑。
7. **贴底的按钮用 `pin=bottom`**，不要用 `position=abs`（`pin` 跟着父容器缩放，死坐标不会）。
8. **数据不手抄**：表格写成 `|` 行，图表用 `from=#表格id` 引用——改一个数字，图和表一起变。
9. **多页用 `@page` + `onclick=goto:页面名`**，页面 `x` / `y` 决定画布摆放；`goto:` 的目标必须真实存在。
10. **设计意图写 `>` 批注**：它跟着页面一起进版本库，评审时不用另开一份说明。

## 配方（都能直接跑）

### 手机首页 + 多页跳转

```designmockdown
---
canvas: phone
theme: light
title: 咖啡商城
---

@page 首页
@section 顶部
@navbar 咖啡商城

@section 精选
@card {p=20, gap=12}
  @row {justify=between}
    @text 今日精选 {size=lg, weight=600}
    @tag 限时 {tone=danger}
  @text 手冲咖啡套装 · 陶瓷滤杯 + 20 张滤纸 {size=sm, color=text2}
  @button 查看详情 {primary, w=full, onclick=goto:详情}

@section 分类
@grid {cols=2, gap=12}
  @card 手冲器具
  @card 咖啡豆
  @card 甜点
  @card 周边

@page 详情 {x=460, y=0}
@section 商品
@box {p=24, gap=10}
  @text 手冲咖啡套装 {size=xxl, weight=700}
  @text ¥ 268 {size=xl, color=brand}
  @text 手工陶瓷滤杯，单杯萃取，附 20 张滤纸。 {size=sm, color=text2}

@section 操作
@box {p=24}
  @button 返回首页 {ghost, w=full, onclick=goto:首页}
```

### 贴底的操作条

```designmockdown
@page 商品详情
@section 内容区
@box {h=520, p=24, gap=10}
  @text 手冲咖啡套装 {size=xxl, weight=700}
  @text ¥ 268 {size=xl, color=brand}
  @text 手工陶瓷滤杯，单杯萃取。 {size=sm, color=text2}
  @box {pin=bottom, p=16 0, bg=surface}
    @row {gap=12}
      @button 加入购物车 {variant=secondary, w=full}
      @button 立即购买 {primary, w=full}
```

### 列表卡（分隔线 + 状态标签）

```designmockdown
@page 我的订单
@section 列表
@card {p=0}
  @row {justify=between, align=center, p=16}
    @row {gap=8, align=center}
      @icon {name=box-seam, size=18, color=text2}
      @text 订单 #1024 {weight=600}
    @tag 已发货 {tone=success}
  @divider
  @row {justify=between, p=16}
    @text 手冲咖啡套装 {size=sm, color=text2}
    @text ¥ 268 {size=sm, weight=600}
```

### 表单（插槽 + 校验前禁用）

```designmockdown
@page 登录
@section 表单
@box {p=24, gap=16}
  @input {ph=手机号, icon=phone}
  @input {ph=验证码, icon=lock}
    @button 获取验证码 {slot=append, size=sm, variant=secondary}
  @row {justify=between, align=center}
    @checkbox 记住我 {checked}
    @text 忘记密码？ {size=sm, color=brand}
  @button 登录 {primary, w=full, h=48, disabled}
```

### 图表引用表格（表格可以隐藏）

```designmockdown
@page 数据看板 {canvas=desktop}
@section 概览
@row {gap=12}
  @stat 今日活跃 {value=12847, delta=+12.4%}
  @stat 转化率 {value=3.8%, delta=-0.4%}

@section 消费趋势
@table {id=sales, hidden}
  | 月份 | 咖啡 | 甜点 |
  | 一月 | 12 | 4 |
  | 二月 | 18 | 7 |
  | 三月 | 15 | 6 |

@chart-bar {from=#sales, h=180}
```

## 自查与交付

```bash
npx designmockdown check design.dm --json      # 退出码 1 = 有错；按 pos 修，不要猜
npx designmockdown export design.dm -o design.svg
npx designmockdown export design.dm -o design.html --html   # 发给别人直接打开
npx designmockdown export design.dm -o App.tsx --react      # 交付 React 代码
npx designmockdown export design.dm -o design.png --png     # 需要外部转换器（docs/export.md）
npx designmockdown workbench design.dm                      # 给人看：画布上可拖拽、可改属性
```

在本仓库里把 `npx designmockdown` 换成 `node src/cli.ts`（同一个 CLI，参数相同）。
装了包之后 `dmd` 是它的别名，但**不要写 `npx dmd`**——registry 上另有一个同名包，会被解析成别人。
项目里没装 DesignMockdown 就先 `npm i -D designmockdown`——下面的语料评审工作台也要它。

## 不要做的事

- 不要为了「更好看」用 REFERENCE.md 之外的属性、组件或令牌名——它们会被静默忽略，图看起来就像没生效。
- 不要把整页塞进一个 `@svg`：那是逃生舱，不是布局手段，后面的内容会全部脱节。
- 不要删掉 `>` 批注和 `//` 注释，它们承载设计决策。
- 不要把 `#` 当标题写——`#` 是行注释；页面标题只有 `@page 名字`。
- 不要「顺手重构」用户的 `.dm`：只改被要求改的那部分。
- 不要在没跑 `check` 的情况下说「画好了」：语法错在图上是空白页，而模型很容易以为自己对。

## 什么时候去看别的文档

文档随包发布：装了包在 `node_modules/designmockdown/docs/`，在本仓库在 `docs/`。

| 想知道 | 去哪 |
| --- | --- |
| 某个属性/组件的完整取值 | `references/REFERENCE.md`（技能目录下，生成物） |
| 语法规则、错误码、坐标约定 | 仓库 `docs/syntax.md` |
| 布局与样式的取舍（为什么没有完整盒模型） | 仓库 `docs/layout.md` |
| 数据绑定、`@state`、`@anim` | 仓库 `docs/data.md` |
| 四个后端、PNG/PDF、当库用 | 仓库 `docs/export.md` |
| 用 TS 注册新组件 | 仓库 `docs/plugins.md` |
