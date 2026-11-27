# DesignMockdown 一页纸速查表

```designmockdown
---
canvas: phone                ← 默认画布，预设见 reference.md
theme: dark                  ← 主题预设见 reference.md
title: 咖啡商城原型           ← 预览 / 导出 HTML 的浏览器标签名
bg: ./assets/bg.png          ← 可选，画布背景图
---

@theme                       ← 令牌覆盖（换一套令牌 = 换一套设计体系）
  brand: #4F6EF7

@page 首页 {x=0, y=0}          ← 页面边界；一个文件可以有多页

@section 区块标题            ← 只做分组，不占布局高度

@page 详情 {x=460, canvas=desktop}   ← 页面名就是 goto: 的目标
```

## 行

| 写法 | 含义 |
|---|---|
| `@button 提交 {primary, w=full}` | 组件，属性块可前可后 |
| `@button #submit 提交` | 节点 ID（动画/事件/测试选择器） |
| `@page 名称 {x=, y=}` | 新页面；`#` 已不是页面标题，见到会报错 |
| 普通行 | 文本，支持 `**粗**` `*斜*` `` `代码` `` `~~删除~~` |
| `---` | 分隔线 |
| `// 注释` | 注释 |
| `> 批注` | 黄色便签 |
| `\| A \| B \|` | 连续管道行 → 隐式 `@table` |
| 缩进 | 父子关系（只用空格） |

## 布局

```designmockdown
@row {gap=16, justify=between, align=center}     ← 横向
@col {gap=8}                                     ← 纵向
@grid {cols=4, gap=16}                           ← 网格；子元素 col=span 2 跨两格
  @card {flex=1}                                 ← flex 占剩余空间
@box {p=20, wrap}                                ← wrap 超限换行，justify 每行独立生效
@stack {w=280, h=180}                            ← 层叠，后面的画在上面
@sidebar {panel=240}                             ← 左面板 + slot=main 主区
@form {gap=16}                                   ← 表单；子元素 label=xxx 出标题
@scroll {h=240}                                  ← 固定高 + 裁剪 + 滚动条示意
```

## 盒模型 / 外观

属性全表见 [reference.md](reference.md#属性)，这里只记最容易用错的三条：

- `p=16 24` / `p=64 24 0` 是 CSS 简写（1 / 2 / 3 / 4 值），单边覆盖用 `pt` `pr` `pb` `pl`；
- `bg` 吃令牌名、色值和图片路径三种写法；`rounded=full` 会被折算成短边一半，不会变成椭圆；
- `position=abs` + `x` / `y` / `z` 是绝对定位：不占流式高度，`z` 大的画在上面。

间距 / 字号 / 字重 / 圆角 / 阴影的刻度词见 [reference.md](reference.md#刻度)。

## 数据与控制流（L2）

```designmockdown
---
data:                          ← 唯一接受缩进块的 front-matter 键
  user: {name: 林韵, active: true}
  metrics:
    - label: 日活
      value: 12847
  tags: [设计, 前端]
---

@text 当前用户：{user.name}          ← 插值，属性值同理：label={m.label} 或 label=m.label
@if {user.active}                   ← 条件为假，整棵子树丢弃
  @alert 账号已激活 {tone=success}
@for m in metrics                   ← 每次迭代克隆子树，index 免费可用
  @stat {label=m.label, value=m.value}
@text {user.nope || "匿名"}         ← || 取兜底值
```

表达式：路径 `a.b[0]` · 算术 `+ - * /` · 比较 `== != > < >= <=` · 逻辑 `&& || !` · 括号。
求值失败**不抛错**：保留原文 + `check` 给警告。除零得 `null` 不是 `Infinity`。

## 交互原型（preview 模式生效）

```designmockdown
@button 登录 {primary, onclick=goto:home}     # 跳到同目录的 home.dm
@button 返回 {ghost, onclick=back}            # 浏览器后退
@button 详情 {onclick=toggle:detail-panel}    # 显示/隐藏 id 为 detail-panel 的盒子
@button 文档 {onclick=https://example.com}    # 新标签页打开
```

- 只有 `preview` 会注入运行时；`export` 出的 SVG/HTML 是干净的静态稿，不带死事件。
- 交互盒子自动带 `role="button"` + `tabindex="0"`，Tab 和回车都能用。
- `goto:` 目标只接受 `[A-Za-z0-9_-]+`，防止预览服务器被当成文件读取器。

## 自定义组件 `@define`

```designmockdown
@define stat-card
  @box {p=16, bg=bg, rounded=lg, gap=4}
    @text {{label}} {size=sm, color=text2}
    @text {{value}} {size=xxl, weight=700}

@row {gap=12}
  @stat-card {label=日活, value=12847}
  @stat-card {label=留存, value=64}
```

- `{{name}}` 是模板占位符：使用点传什么就填什么。单花括号 `{primary}` 仍是普通属性（标志）。
- 使用点的属性会覆写模板根节点的同名属性，所以调用方可以改默认值。
- 模板里可以写 `@if` / `@for` 和 `{数据引用}`，它们照常生效。
- 定义不会自己渲染；`@define` 块只是模板。
- 自引用或互相引用会直接报错（`expands into itself`）。
- 定义只在本文件内有效，不会污染同进程的其他文件。

## 交互状态 `@state`

```designmockdown
@button 提交 {primary}
  @state hover
    loading: true
  @state disabled
    disabled: true
```

- `@state <名字>` 写在组件**下一级缩进**，里面是 `key: value` 覆写行。
- 覆写会盖在基础属性上，所以调用方不用重复写 `primary`。
- 导出指定状态：`node src/cli.ts export page.dm -o out.svg --state hover`
- 预览模式工具栏会出现状态切换按钮，点一下整页重渲染（服务端应用变体）。
- 状态名拼错不报错，但会给警告——否则你会以为导出成功了，其实导出的是基础稿。
- 只有本组件自己声明的状态会被应用，别的组件不受影响。

## 入场动效 `@anim`

```designmockdown
@text 欢迎回来 {size=xxl, weight=700}
  @anim slide-up
    duration: 400ms
    delay: 100ms
```

- 可用名字：`fade-in` / `slide-up` / `slide-down` / `slide-left` / `slide-right` / `scale-in` / `pop-in`
- 可覆写 `duration` / `delay` / `easing` / `fill`
- **只在 DOM 和 React 后端生效**。SVG 导出是静态设计稿，不带动画——要描述动效就写 `>` 批注。
- React 后端会把 `@keyframes` 单独导出成一个 `keyframesCss` 字符串常量（内联样式装不下 keyframes），你把它丢进样式表或 `<style>` 标签即可。
- 一个组件只应用第一个 `@anim`：CSS 的 `animation` 简写一次只能跑一个，堆三个通常是写错了。

## 约束布局 `pin`

```designmockdown
@box {w=full, h=220, bg=surface, rounded=lg, p=16}
  @text 商品卡片 {size=lg, weight=600}
  @box {pin=top-right, offset=12}
    @text HOT {size=xs, color=danger}
  @box {pin=bottom-right, offset=16}
    @button 立即购买 {primary, size=sm}
```

- 九个锚点：`top-left` / `top` / `top-right` / `left` / `center` / `right` / `bottom-left` / `bottom` / `bottom-right`
- `offset=<n>` 是离锚定边的距离，默认 0
- 单词形式（`top` / `bottom` / `left` / `right`）只钉一个轴，另一个轴居中——角标和 FAB 通常要这个
- `pin` 隐含绝对定位：被钉住的盒子**不占流内高度**，父容器不会因此变高
- 和 `x` / `y` 的区别：`pin` 跟着父容器缩放，父容器变高时底部的盒子仍然贴在底部；`x` / `y` 是死坐标
- 被钉住的盒子画在流内容之后，所以天然盖在上面

## 协同 / 工作台 / 导出

这三件事各自有一整章，速查只留入口：

| 想要 | 去看 | 一条命令 |
| --- | --- | --- |
| 画布上改设计、看间距、协同评审 | [workbench.md](workbench.md) | `node src/cli.ts workbench page.dm`（5879） |
| 只读评审 + 实时协同 | [workbench.md](workbench.md) | `node src/cli.ts preview page.dm --collab`（5173） |
| 边打边看、不写文件 | [workbench.md](workbench.md) | `node src/cli.ts playground`（5880） |
| 四个后端、批量导出、PNG/PDF、当库用 | [export.md](export.md) | `node src/cli.ts export page.dm -o out.svg` |
| 全部命令与退出码 | [cli.md](cli.md) | `node src/cli.ts --help` |
## 逃生舱

```designmockdown
@box {style="padding:16px;background:brand;border-radius:8px"}   ← 支持 盒模型/颜色/圆角/字号，其余静默跳过
@svg {w=48, h=48, color=brand} <svg viewBox="0 0 24 24"><path d="…"/></svg>
```

## 常用组件

```designmockdown
@button 登录 {primary, h=48, w=full}        @input {ph=请输入, icon=phone}
@icon-button {icon=bell}                    @checkbox 记住我 {checked}
@switch {on}                                @select 简体中文 {w=full}
@navbar 标题                                @tabbar {items=首页|消息|我的, icons=house|bell|person, active=0}
@card {p=16, gap=12}                        @stat 今日活跃 {value=12847, delta=+12.4%}
@tag 已完成 {tone=success}                  @badge 9
@avatar {w=40, h=40}                        @image {src=./a.png, w=120, h=80, rounded=md}
@icon {name=bell, size=24, color=brand}     @progress {value=72}
@chart-line {w=full, h=200, data=1,2,3, labels=一|二|三}
@tabs {items=概览|详情, active=0}           @accordion {items=第一节|第二节, open=0}
@alert 保存成功 {tone=success}              @loading 加载中
@toast 已保存                               @modal {title=确认, w=280}
@empty 暂无数据                             @timeline {items=甲|乙, time=今天|昨天}
```

`tone`：`brand` `success` `warning` `danger` `info` `neutral`。完整组件清单与每个组件的属性见
[reference.md](reference.md#组件)。

## 命令

```bash
node src/cli.ts check examples/               # 校验（目录递归）；--json 给工具读
node src/cli.ts check examples/ --max-warnings 0   # CI：警告也算失败
node src/cli.ts fmt examples/ --check         # 只报告；去掉 --check 则写回
node src/cli.ts ir examples/login.dm -o out/login.ir.json   # 布局 IR（纯 JSON）
node src/cli.ts export examples/login.dm -o out/login.html --html
node src/cli.ts export examples/login.dm -o out/login.html --dom   # 语义 flexbox HTML
node src/cli.ts export examples/login.dm -o out/Login.tsx --react  # .tsx 组件
node src/cli.ts build examples/ -o dist/ --react                     # 批量导出整个目录
node src/cli.ts preview examples/login.dm --port 5173
node src/cli.ts schema --format=markdown      # 组件 schema（喂 LLM）
```

`check --json` 的每条诊断都带 `code`（`DM1002` 未知组件 / `DM3001` 取值不在枚举里 …）、`pos`、`hint`、`page`。
退出码：`0` 通过、`1` 有错误（或超过 `--max-warnings`）、`2` 用法错误。

`fmt` 只动「解析器不读含义」的部分：属性块的逗号与等号两侧、行尾空格、连续空行、文件末尾换行。
**不动缩进、不动文本内容**——缩进对纯文本行是有意义的，重排会悄悄改设计。

四个后端：`--html` 把 SVG 嵌进页面（像素一致，适合交付静态图）；`--dom` 输出语义 flexbox +
真实表单元素（可在 devtools 里审查、可响应式）；`--react` 输出 `.tsx` 模块（内联 style 对象）。
后两者都不与 SVG 像素一致——字体度量和换行规则不同，这是既定取舍。

多页文件：`--dom` / `--react` 输出 `stem.page-N.tsx` 目录 + `stem.index.ts`（单页文件名不变），
SVG 每页一个文件，`--html` 把所有页并排在同一张画布上。

`build` 把目录里每个 `.dm` 导出一份，坏文件不阻塞其他文件，退出码为 1。

## 最容易踩的点

1. 缩进只用空格，Tab 直接报错；
2. 一个文件可以多页，每页用 `@page 页面名` 顶格写；`#` 是行注释（写在行首，不再报错也不会变成标题）；页内分组用 `@section 标题`；
3. `size` 是字号；复选框尺寸用 `box`，图标尺寸也只能走 `size`；
4. 占位符用 `ph=`，不是 `placeholder=`（短名）；
5. 10–11px 小字用 `text2` 不用 `text3`，远了会融进背景；
6. 模块间距统一由 section `margin-top: 32` 负责，box 自己别留 bottom padding；
7. 图片路径相对 `.dm` 所在目录解析，本地文件会内联成 base64；
8. `position=abs` 的元素不占流式高度，但仍然要写在父组件下面。
