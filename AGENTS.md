# 关于这个项目

## 怎么和我配合
- 动手前先看现状：读已有的文件、资料和上下文，别在不了解的情况下直接覆盖或重写。
- 只改需要改的部分，保持原有的结构、格式和风格。
- 每项改动都要能验证（打开看一眼、实际跑一次、对照结果）；做不到就说明原因。
- 不确定就直接问我，不要臆造文件路径、数据、配置项或事实。
- 连续两次同类操作失败就停下来诊断根因，换方法，不要重试。

## 记忆分工
- 长期有效的个人偏好（语气、格式、常用工具）→ 存全局记忆。
- 本项目的约定、决策和踩过的坑 → 存项目记忆（scope=project）。
- 必须每次都遵守的硬规则 → 写在本文件；记忆需要主动检索，不一定每轮都生效。

## 这个项目
- **是什么**：DesignMockdown —— 一门类 Markdown 的 UI 设计描述语言。写格式化文本，渲染出 UI 设计图（SVG / HTML）。
- **我通常用它做什么**：把设计稿写成文本，快速出图、评审、版本管理；后续作为 LLM 生成 UI 的中间表示（IR）。
- **核心目标**：简单（一行一个组件）、快（无依赖、Node 原生跑）、确定（同样输入永远同样输出）。

## 架构与数据流

`src/` 分成三层，看目录就知道一个文件在哪一层：

```
src/core/    文本 → AST → IR     lexer parser resolver + 语义 pass + 语言元数据
src/output/  语言 → 对外产物      schema（给 LLM）/ docs（人读参考）/ ir（布局树 JSON）
src/layout/  IR → LayoutBox      布局引擎
src/render/  LayoutBox → 图      SVG / HTML / DOM / React
```

流水线：

```
.dm 文本
  → core/lexer.ts      分词：行类型、缩进、属性块、表格行、front-matter
  → core/parser.ts     建 AST：@page 切页，缩进决定父子，slot=xxx 归集到父节点插槽
  → core/resolver.ts   每页合并 @theme 令牌、解析画布、校验组件名与属性
  → layout/engine.ts   flex/grid 子集布局，产出 LayoutBox 树
  → render/svg.ts      遍历 LayoutBox，输出 SVG 字符串（每页一份）
  → workbench/server.ts  把 pages 交给画布（dist/app 里的 React 应用）
  → cli.ts             check / export / preview / workbench / schema
```

### 目录

**语言核心 `src/core/`** —— 读文本、改文本、把 AST 变成 IR。没有它，其它一切都无从谈起。

| 路径 | 职责 |
| --- | --- |
| `src/core/lexer.ts` | 分词，属性块切分（逗号后是新属性才断开） |
| `src/core/parser.ts` | AST，缩进栈，`FUTURE_DIRECTIVES` 路线图闸门 |
| `src/core/ast.ts` | 节点类型，每个节点带稳定 `id` |
| `src/core/resolver.ts` | AST → 可渲染 IR 的入口 |
| `src/core/tokens.ts` | 设计令牌、主题预设、画布预设 |
| `src/core/spec.ts` | **语言元数据的唯一手写来源**：属性说明、刻度、front-matter / page 键、语法片段、指令 |
| `src/core/errors.ts` | `DesignMockdownError`，带 `line/col` 和修复提示 |
| `src/core/diagnostics.ts` | `DM1002` 这类稳定错误码 + `pos`，`check --json` 直接吐它 |
| `src/core/expand.ts` · `expr.ts` · `data.ts` | L2 语义：数据作用域、`{}` 插值、`@if` / `@for`、表达式求值 |
| `src/core/define.ts` | `@define` 模板展开 |
| `src/core/state.ts` · `anim.ts` | `@state` 变体覆写、`@anim` 关键帧（只在 DOM / React 后端生效） |
| `src/core/chart-source.ts` | 图表绑定：`from=#表格` 时把表格行算成标签 + 多系列（写进 `node.chart`） |
| `src/core/format.ts` | `fmt` 的规范化规则（只碰解析器不读含义的部分） |

**产物 `src/output/`** —— 都从 core 读，谁也不反向依赖谁。

| 路径 | 职责 |
| --- | --- |
| `src/output/docs.ts` | 把 spec + 组件注册表渲染成 `docs/reference.md` 与 skill 的 `REFERENCE.md` |
| `src/output/schema.ts` | 给 LLM 的组件 schema（JSON / markdown） |
| `src/output/ir.ts` | 布局 IR 导出成 JSON（`ir` 命令） |

**引擎**

| 路径 | 职责 |
| --- | --- |
| `src/layout/` | `types.ts`（LayoutBox/Style）、`measure.ts`（文本测量）、`engine.ts`（布局） |
| `src/render/` | `primitives.ts`（SVG 原语）、`assets.ts`（图片资源加载）、`svg.ts`（渲染器）、`backends.ts`（后端注册表：svg / html / dom / react） |
| `src/components/` | `types.ts`（ComponentDef / ComponentPlugin / SemanticContext）、`registry.ts`（内置 + 注册表 + registerComponent）、`plugin.ts`（加载插件）、`config.ts`（`designmockdown.config.*`）、`basic/controls/nav/data/feedback/icons.ts` |

**应用外壳**

| 路径 | 职责 |
| --- | --- |
| `src/cli.ts` | 十二个命令（check / fmt / ir / export / preview / workbench / playground / build / schema / docs / skill / lsp）；`package.json` 的 bin 入口 |
| `src/index.ts` | 库入口：`package.json` 的 `main` / `types`，23 条再导出就是从这些路径来的 |
| `src/paths.ts` | 包根定位，`src/` 与 `dist/lib/` 两种运行方式都成立 |
| `src/workbench/` | `source.ts`（行级源码编辑）、`select.ts`（命中→可编辑目标）、`drag.ts`（拖拽语义）、`geometry.ts`（布局树→绝对坐标）、`server.ts`（HTTP+API，多页 `bootstrap`）、`app.ts`（dist/app 静态资源）、`client.ts` + `assets.ts`（旧单页外壳 / CodeMirror，仅回退用） |
| `src/playground/` | `index.ts`：边打边看的单页服务（**从不写文件**）；`examples.ts`：内嵌的示例（内容，不是服务逻辑） |
| `src/lsp/` | `server.ts`：JSON-RPC over stdio，全量同步，诊断 + 补全 |
| `src/collab/` | 手写 WebSocket 子集 + 房间（无第三方依赖） |
| `src/export/` | `pages.ts`（多页 `--dom/--react` 出目录 + 索引）、`raster.ts`（`--png/--pdf`） |
| `src/runtime/` | 注进导出的交互运行时（`interactive`） |
| `src/skill/` | `install.ts`：`skill install` 的拷贝 / 链接逻辑与目标目录 |
| `app/` | React + xyflow 画布前端：`App.tsx`、`Canvas.tsx`（页面卡片 + goto 连线）、`Palette.tsx`（组件面板 + 拖拽插入）、`Selection.tsx`（选中框 / 把手 / 框选 / 拖动）、`Inspector.tsx`、`CodePanel.tsx`、`api.ts`。**需要 Vite 构建** |
| `dist/app/` | 画布构建产物，服务端按请求读盘；没有它时工作台显示提示页 |

**内容与文档**

| 路径 | 职责 |
| --- | --- |
| `docs/` | 读者入口：`README.md` 是**教程索引**（getting-started / language / layout / data / workbench / export / plugins）；`reference.md` 生成、`syntax.md` 规范、`cheatsheet.md` 速查、`cli.md` 命令、`roadmap.md` 决策 |
| `skills/designmockdown/` | 给 LLM / agent 的 skill：`SKILL.md` 手写（怎么下笔、怎么自查、怎么交付），`REFERENCE.md` 由 `docs` 命令生成；`skill install` 把它装进 NearWork 的 skills 目录 |
| `examples/` | `login.dm`（手机端）、`dashboard.dm`（桌面端）、`app.dm`（多页原型）、`assets.dm`（图片资源）、`layout.dm`（定位与逃生舱）、`data.dm`（数据作用域）、`settings.dm`（组件巡礼） |
| `test/` | `node --test`，按模块一个文件 |

### 为什么核心文件不散在 `src/` 根

根目录只有三个文件：`cli.ts`（bin 入口）、`index.ts`（库入口）、`paths.ts`（两者共用）。
其余按层归位——`core/` 与 `output/` 的边界是 **IR**：`core` 产出 IR，`layout` 把 IR 摆成盒子，
`render` 把盒子画成图。新增一个语言特性先问「它属于哪一层」，而不是「往根目录放」。

## 约定与禁忌

### 坐标系统（最容易错的地方）
- `LayoutBox.x/y` **相对于父节点内容区原点**，不是绝对坐标。
- 渲染器每画一个 box 必须包一层 `<g transform="translate(x,y)">`，组件内部一律用局部坐标（自身原点为 0,0）。
- `box.children` 由布局器定位；`box.slots` 只测量不定位，由组件渲染函数自行摆放（如 input 的 append 按钮）。
- 改渲染器或加组件时，先确认这条，否则所有子元素会叠在 (0,0)。

### 组件契约（`src/components/types.ts`）
- `defaults`：默认属性，会和用户写的属性合并。
- `intrinsic(attrs, style, theme, content)`：不写宽高时的固有尺寸。**表格行数据在 `style.extra.rows`，不在 attrs 里**（AST 的 `node.rows` 不是属性）。
- `render(box, ctx)`：只画自己，子节点由渲染器统一处理；返回 SVG 字符串片段。
- `handlesChildren`：暂未使用，保留字段。
- 属性名不要和全局样式属性撞名（`size` 是字号，复选框尺寸用 `box`）。

### 代码风格
- TypeScript 严格模式，`tsc --noEmit` 必须零错误。
- Comments must be in English, and explain "why" rather than "what".
- 不引第三方**运行时 JS** 依赖；Node 原生 ESM + `node --test`。
- 唯一例外是 `bootstrap-icons`：纯 SVG 资产，读文件后内联进输出，不引入 JS 代码。
- 第二个例外是 `codemirror`（5.x UMD）：工作台的源码编辑器。项目没有构建步骤，CM6 的纯 ESM 裸模块名浏览器用不了，所以用 UMD 单文件从 `node_modules` 读出来当静态资源服务，和 bootstrap-icons 同构。见 `src/workbench/assets.ts`。
- 临时脚本放 `.run/`，用完删掉。

### 图标与图片资源
- 图标来自 `node_modules/bootstrap-icons/icons/*.svg`，2078 个，用 `iconSvg(name, size, color)` 渲染。
- bootstrap-icons 是 16×16 **填充型**（`fill="currentColor"`）；剥掉外层 `<svg>` 后要在 group 上补 `fill`。
- 图片路径（`src` / `bg` / front-matter `bg`）相对 `.dm 所在目录`解析，本地文件转 base64 data URI 内联，http(s) 原样透传。
- `RenderContext.baseDir` 由 CLI 传入；预览模式每次渲染前调 `clearAssetCache()`。

## 常用命令

```bash
npx tsc --noEmit                          # 类型检查（必须零错误）
npx tsc -p app/tsconfig.json              # 画布前端类型检查（npm run typecheck 两个都跑）
npm run app:build                         # 构建画布到 dist/app（preview / workbench 需要）
npm run app:dev                           # Vite 热更新（配合已启动的 workbench）
npm run build                             # 产出 dist/lib（.js + .d.ts），发包 / 库使用都靠它
node --test test/*.test.ts                # 跑测试
node src/cli.ts check examples/           # 校验（目录递归）；--json 机器可读
npm run shots                             # 重出 README 的示例图（headless Chrome）
node src/cli.ts fmt examples/ --check     # 格式检查（去掉 --check 则写回）
node src/cli.ts ir examples/login.dm      # 布局 IR 导出成 JSON
node src/cli.ts export examples/login.dm -o dist/login.html --html
node src/cli.ts preview examples/app.dm --port 5173
node src/cli.ts workbench examples/app.dm     # 设计工作台（默认端口 5879）
node src/cli.ts playground examples/app.dm    # 边打边看（默认端口 5880，不写文件）
node src/cli.ts schema --format=markdown # 导出组件 schema（给 LLM）
node src/cli.ts docs                     # 重新生成 docs/reference.md + skill 的 REFERENCE.md（--check 只校验）
npm run skill:install                     # 把 skills/designmockdown 链接进 NearWork（-- --project 只装当前仓库）
node src/cli.ts check x.dm --components 'examples/plugins/*'  # 带组件插件校验（也可写进 config）
```

## 语言速查

> 这里只放高频写法。属性表、刻度、组件全表在 `docs/reference.md`——它由 `node src/cli.ts docs`
> 从 `src/core/spec.ts` 和组件注册表生成，**不要手改**；`docs --check` 在 CI 里守着。

```
---
canvas: phone | tablet | desktop | wide   # 或 width/height
theme: light | dark
title: 咖啡商城原型                        # 预览 / 导出 HTML 的浏览器标签
---
@page 页面名 {x=0, y=0, canvas=phone}   # 一页一段，可多页
@section 区块标题                       # 页内分组，不占布局高度
@组件 内容 {属性=值, 属性}      # 属性块可前可后
  缩进 = 嵌套
  @button 提交 {slot=append}    # 进父组件插槽
@button #id 提交                # id 可写在组件名后或内容后
@table {id=sales}               # 没有内容可跟随的组件（表格）用属性命名
  | 月份 | 销量 | 利润 |
  | 一月 | 12 | 4 |
@chart-bar {from=#sales}         # 图表引用表格：第一列当标签，其余数字列各一个系列
@table {id=sales, hidden}        # hidden：留在源码里，画布上不占位置（图表照样引用它）
--- 或 @divider 说明文字
> 设计批注（黄色便签）
| A | B |  →  隐式表格
// 注释（行首也可以写 # ）
@theme
  brand: #4F6EF7
```

## 路线图
- **M1（已完成）**：语言 + 布局 + SVG 渲染 + CLI + 示例。
- **M2（当前）**：多页文件（`@page`）、无限画布工作台（React + xyflow）、只读预览同一套画布、`goto:` 原型跳转、`@if`/`@for`。
- **M3（进行中）**：`@define` 自定义组件（已完成）、组件注册表 / TS 插件（已完成，见 `examples/plugins/rating/`）、主题市场。
- **M4**：`@state`/`@anim`（已完成）、时间轴、导出 React/Vue（已完成）。

## 踩过的坑（改代码前先看）
1. 渲染器忘了累加 translate → 所有子元素叠在 (0,0)。已修，别再犯。
2. 图标 path 不写 `fill="none"` → SVG 默认填充黑色，图标变黑块。
3. 属性值里的逗号（`data=1,2,3`）会被当成属性分隔符 → lexer 已改为「逗号后看起来是新属性才断开」。
4. 表格 `intrinsic` 读 `attrs.rows` 读不到 → 行数据在 `style.extra.rows`。
5. 图表 X 轴标签画在盒子外 → 会和下方内容重叠；`intrinsic` 要为标签预留高度。
6. `@timeline` 曾是「未来指令」，现在是数据组件，别再加回 `FUTURE_DIRECTIVES`。
7. `createRequire().resolve()` 返回的是**原生路径**（Windows 下 `W:\...`），不能再过 `fileURLToPath()`，会抛 "URL must be of scheme file"。
8. `@icon` 的 `size` 会被 `resolveStyle` 收进 `fontSize`，渲染时要读 `b.style.fontSize` 而不是 `style.extra.size`。
9. 组件属性名不要和全局样式属性撞名：`size` 是字号，复选框尺寸用 `box`，图标尺寸也只能走 `size`→`fontSize` 这一条路。
10. 字号刻度里不能有两个只差 1px 的"正文"档（曾经 `md=13` / `base=14`），同一页面会出现两种正文字号，层级直接糊掉。正文只能有一个值。
11. 占位符不能和辅助文字共用 `text3`——副标题和输入框提示会灰度打架。占位符单独立 `placeholder` 令牌，比 `text3` 再浅一档。
12. 10-11px 的小字（图表轴标签、时间戳、日历星期）必须用 `text2` 而不是 `text3`，否则远看融进背景。
13. 模块间距只能有一个来源。曾经 box 的 `padding-bottom` 和 section 的 `margin-top` 同时在管，数值还不一样（56px 和 24px 交替），节奏就乱了。现在统一由 section `margin-top: 32` 负责，box 自己不再留 bottom padding。
14. HTML 预览外壳的颜色不能硬编码，否则 dark 主题会出现"深色画布漂在浅色工具栏里"。外壳要从主题令牌取色。
15. row 算子元素固有宽度时走的是 inline 测量，而 `@col`/`@box` 这类容器没有 `intrinsic`、也没有行内文本，会被算成 **0 宽**，里面的文字就挤成逐字换行。已加 `maxContentWidth()`：row 方向取子元素宽之和，column 方向取最宽的那个。
16. `resolveInset` 必须支持 **3 值简写**（CSS 的 `top horizontal bottom`）。曾经只处理 1/2/4 值，`p=64 24 0` 整个退回默认值，padding 静默全丢。
17. `sideInset`/`sideMargin` 的 fallback 必须传 `baseStyle` 里已有的值，**不能传 0**。曾经传 0，把 section 默认的 `margin-top:32` 覆盖成 0，模块间距全丢。
18. `arrangeColumn` 要实现 `alignItems`（cross 轴）、`arrangeRow` 要实现 `justifyContent`（主轴）。曾经两者都是空实现，子元素全贴左边缘——"该居中的没居中"就是这么来的。文本靠继承 `textAlign` 让渲染层算，固定宽度子元素用 `crossOffsetX`。
19. section 标题只作分组标记，渲染器（`svg.ts` 的 `case 'section'`）不画它，**布局时也不该占位**，否则空标题会白赚一个 gap 的空白。
20. 页面第一个 section 的 `margin-top` 要置 0，否则画布顶端会空出一截。
21. `looksLikePath`（裸路径简写的判定）字符集必须和表达式求值器的标识符规则**完全一致**（`[A-Za-z0-9_]`，不含连字符）。求值器把 `-` 当减号，所以允许连字符会让 `name=chevron-right` 被求值成 `chevron - right` → null，属性值被静默清空。这类破坏不报错、不告警，只能靠回归测试兜住。
22. 布局器必须在盒子上保留 `node`（`makeBox`）。DOM / React 后端要靠它读 `src` / `ph` / `rows` 这些只存在于 AST 上的属性，丢了它们这些组件会渲染成空盒子。
23. `Style.lineHeight` 是**绝对像素值**，转 CSS 必须带 `px`。无单位的 `line-height` 在 CSS 里是倍率，`22` 会变成 22 倍字号。
24. `interactive` 必须一路传到 `renderSvg`，不能只传给 HTML 外壳。运行时脚本找的是 `data-mk-onclick`，而那个属性只有 SVG 渲染器会发——只改外壳会得到一个「有运行时但没东西可点」的页面，而且不报错。
25. 预览服务器的 `goto:` 目标必须过 `resolvePageTarget` 的白名单校验（只允许 `[A-Za-z0-9_-]+`）。否则 `?page=../../etc/passwd` 会把预览服务器变成任意文件读取器。
26. 交互盒子必须同时带 `role="button"` 和 `tabindex="0"`。少了它们，Tab 和回车都到不了，原型就只有鼠标能用——而原型是给人评审的。
27. `@define` 的克隆节点必须删掉 `rawTail`。L2 会拿 `rawTail` 重新按数据作用域拆一遍属性块，那会把模板里原始的 `{label}` 属性复活，覆盖掉展开时的替换结果——症状是「结构对但文字全空」，且不报错。
28. `@define` 的占位符用 `{{name}}`（双花括号），不能用 `{name}`：`{...}` 是属性块语法，`{primary}` 必须继续当标志用；`{expr}` 是 L2 插值语法。三者的分界只有靠花括号层数区分。
29. `@define` 使用点的 `#id` 只有尾部还有别的真实内容时才提取得出来（M1 既定规则：尾部为空时 `#xxx` 自身就是内容）。所以 `@card #hero` 的 id 会丢，得写 `@card #hero 标题`。
30. 用 PowerShell 的 `Set-Content -Encoding UTF8` 改含中文的源文件会**静默损坏中文**（写成 `?`）。改这类文件必须用 node 的 `fs.writeFileSync(path, str, 'utf8')` 或 `write_file` 工具。
31. `@state` 应用覆写后必须删掉该节点的 `rawTail`。L2 会拿 `rawTail` 按数据作用域重新拆属性块，把原始文本里的属性重建一遍，静默丢掉覆写——症状和坑 27 一样「结构对但变体没生效」，且不报错。
32. `@define` 模板放在 `page.defs` 里，**不在 `page.children`**。所以 `finalize` 必须单独遍历 `page.defs`，否则模板里的 `@state` / `@theme` 块永远不会被收获。
33. `@define` 克隆节点必须深拷贝 `states`。两个实例共享同一个 map 时，给一个实例应用状态会悄悄改掉另一个。
34. `@state` 的 holder 节点必须 `parent.children.push(holder)` 再 `stack.push`。只 push 栈不挂到树上，缩进栈能给 body 行找到父节点，但那个父节点是孤儿——body 行全部丢失，且不报错。
35. `@anim` 的 holder 和 `@state` 一样必须挂到树上再 push 栈（同一个坑，见 34）。
36. `@anim` 只在 DOM / React 后端生效，SVG 后端必须**不输出**任何动画。静态设计稿是张静图，SMIL 会让不同渲染器输出不一致——确定性是项目的核心目标之一。
37. React 后端的 `@keyframes` 必须单独导出成字符串常量，不能塞进内联样式（CSS 规范里 `@keyframes` 不是声明）。漏了这步，`animation` 简写会指向一个不存在的关键帧，浏览器静默不动。
38. `@anim` / `@state` 的 holder 收获逻辑在 `finalize` 里，而 `finalize` 必须同时遍历 `page.children` **和** `page.defs`——`@define` 模板不在 body 里（见坑 32）。
39. 用 PowerShell 双引号字符串断言文件内容时，`\"` 的转义不可靠（`$t.Contains('animation: \"x\"')` 会静默变成 False）。验证文件内容一律用 node 的 `fs.readFileSync` + `includes`。
40. `pin` 的定位必须分两步：arrange 时只给 provisional 坐标，等 `applyExplicitHeight` 跑完、`box.height` 确定后再用 `repositionPinned` 重算。因为在 arrange 阶段父盒子的最终高度还不知道（显式高度是后应用的），在 arrange 里算 bottom 锚点会得到负数或贴不上边。
41. `pin` 的坐标基准是**父节点内容区原点**（见坑 1），所以 `repositionPinned` 里用的是 `innerW` / `innerH`（已扣掉 padding），不要再减一次 padding——双重扣除会让右上角锚点偏左 32px。
42. `pin` 单词形式（`top` / `bottom` / `left` / `right`）的轴解析不能直接 `split('-')` 取 `[0]` / `[1]`：`'right'.split('-')` 只有一个元素，`[1]` 是 `undefined`，会退化成双轴居中。单词形式要「钉一轴、另一轴居中」。
43. 协同层（`src/collab/`）是自己手写的 WebSocket 子集，**没有引第三方依赖**。Yjs 会是项目第二个运行时依赖例外，而规则只批准了 bootstrap-icons（纯资产）。手写实现的边界：只支持文本帧，不支持分片、ping/pong、关闭原因码——协议本身是小 JSON 消息，够用。
44. 协同的房间必须在发 welcome **之前** `room.join()`。漏了这步客户端会收到 `peers: []`，永远不知道自己在房间里——而且不报错，只是 presence 条永远是空的。
45. 服务端对 `hello` / `edit` / `presence` 都要**同时回给发送者**。只 `broadcast(..., except=self)` 的话，发送者收不到自己的确认：单人房间永远看不到 peer 列表，编辑方也拿不到新版本号去基下一次编辑。
46. 测试 WebSocket 客户端时，握手响应和首批数据帧**可能在同一个 TCP 段里**。握手分支处理完必须继续解析剩余字节，不能 `return`——否则首帧被留在 buffer 里，下一次 data 事件会把旧帧当成新帧解析，测试表现为「等不到帧」。
47. `node --test` 的 reporter 输出在 PowerShell 管道里可能被整段吞掉（连 `Select-Object -Last 5` 都拿不到东西）。要看测试结果就用 `spawnSync` 把 stdout 写进文件再 `Get-Content`。
48. Windows 上 `execFileSync('rsvg-convert', ...)` 即使 `where rsvg-convert` 能找到也会失败：Node 不搜 PATHEXT，真实文件是 `.cmd` / `.bat`。必须先 `where` 解析出完整路径。而直接 spawn `.cmd` 又会报 **EINVAL**（CVE-2024-27980 之后的修复），必须走 `shell: true`。两步都不能少。
49. 数组字面量里写 `cond ? A : B, C` 时，`C` 是**独立的数组元素**，不是 `else` 分支的一部分。写 stub 脚本时踩过：silent 模式意外多出一行 `if (out) ...`，`out` 未定义 → ReferenceError → 退出码 1，而错误信息只显示「exited with 1」，完全指不到真正原因。多行分支要预先拼成一个字符串变量。
50. 测试里用 `spawnSync('node', ['-e', "import('./src/x.ts')..."])` 时**必须显式传 `cwd: process.cwd()`**。子进程的相对 import 依赖 cwd，而 `node --test` 跑起来的 cwd 不一定是项目根。
51. `@stack` 的子元素默认全部叠在内容原点（这就是 stack 的语义），但**子元素显式写了 `x` / `y` 必须被尊重**——否则没法展示层叠效果，上层会把下层完全遮住。曾经无条件覆盖 `b.x` / `b.y`，写了 `x=16, y=16` 也被抹掉。
52. `@input` 必须带 `overflow: hidden`。append 插槽总宽超过内容框时，右对齐的起点会变成负数，没有裁剪就会画到输入框左侧外面。修的时候**不要**把起点 clamp 到 `c.x`——那会把第一个插槽怼到 placeholder 文字上面，比溢出更糟。正确做法是保留右对齐（允许负起点）+ 靠 clip 裁掉。
53. 视觉审计（`tools/audit-svg.ts`）判断图标回退要看**祖先链的 fill**，不是 path 自身的 `fill` 属性：bootstrap-icons 的 fill 补在外层 `<g>` 上，path 自己本来就没有 fill。另外只有 `scale()` group 里的 path 才是图标，图表折线也是 path 但用 stroke，别算进去。
54. 视觉审计估算文字宽度要按字号算（CJK 一字一 em，拉丁/数字约 0.55 em），不能用统一的「每字符 8px」。10px 的图表轴标签和 24px 的标题用同一套估算会把正常布局误报成重叠。
55. 源码写回只能做**行级替换**，不能做字符级 splice：`Pos` 只有 `{line, col}`，`Attr` 完全没有位置信息。这反而是好事——行级替换天然不会碰坏其他行的注释、空行和缩进。代价是同一行内的属性块要自己按文本解析，所以 `src/workbench/source.ts` 的每个边界都要有测试。
56. `source.ts` 删属性时必须把属性 span **前后的分隔符一起吞掉**（`dropRange`）。只删 span 本身会留下 `{p=16, }` 这种悬空逗号。同理，写重复键（`{p=16, p=24}`）要先折叠成一份再替换，否则会产出 `{p=32, =24}`。
57. `setContentOnLine` 重新拼行时，属性块要从 `block.start`（`{` 的位置）开始切，不是 `block.end - 1`——后者会切掉 `{`，产出 `@button 立即购买}`。另外内容和 `{` 之间的空格要补回去，清空内容时也要补。
58. `#id` 的提取规则必须和 lexer 的 `extractId` **完全一致**（`/(?:^|\s)#([a-zA-Z_][a-zA-Z0-9_-]*)(?=\s|$|\{)/`，取第一个匹配）。`@card #hero 标题` 的 id 在内容**前**，只匹配末尾 id 的正则会把它当成内容的一部分。改内容时还要保持 id 在原来的那一侧。
59. 拖拽重排的落点判定：被拖元素自己要从候选兄弟里**排除掉**，否则它原来的位置是个「洞」，点落在洞里匹配不到任何 band。要用「前缘越过兄弟中点」判定，且只考虑**拖拽方向前方**的兄弟——否则向下拖也会满足上方所有兄弟的中点条件（点天然在它们中点之后）。
60. 工作台的依赖例外是 **CodeMirror 5 UMD**（第二个运行时依赖例外，第一个是 bootstrap-icons）。选 5 不选 6 的理由：项目没有构建步骤（`node src/cli.ts` 直接跑 TS），CM6 是纯 ESM 裸模块名浏览器用不了，引入它就得加打包器。CM5 从 `node_modules` 读文件当静态资源服务，和 bootstrap-icons 完全同构。
61. 工作台**服务端是唯一真相源**：浏览器不持有 AST，只持有 SVG 和编辑目标描述。所有编辑走 `POST /api/edit` 回服务端重新 parse + render。解析失败时**仍然返回 source**（编辑器保留用户输入），只把 `svg` 置 null——拒绝编辑会让用户以为数据丢了。
62. `POST /api/save` 必须先完整 parse 一遍，有错误就返回 409 拒绝写入。坏源码落盘比「没保存」糟得多——用户可能到下次打开才发现。
63. 测浏览器客户端（`src/workbench/client.ts`）用最小 DOM stub 跑真实脚本，断言它**发出的编辑请求**，不要断言 DOM 状态。stub 必须给 `clientWidth/clientHeight`（`fitToStage` 读它们算 zoom，缺了就是 NaN，然后所有拖拽判定静默失效），必须用真实 `setTimeout`（同步 stub 会让 bootstrap 的 promise 链在测试 setup 完成前就跑）。`innerHTML` 不解析 HTML，只识别 `<svg>` 那一种情况。想让 zoom 恰好是 1，stage 用 455×892（frame 375×812 + 80px 边距）。
64. `client.ts` 是 `String.raw` 模板字符串，**里面不能出现反引号**——会终止模板。注释里提到标识符时用普通引号或直接裸写。
65. `@theme` 块是**页面元数据**：收完令牌必须从树上摘掉（`resolver.ts` 的 `stripThemeBlocks`，在 `validate` 之前调用）。留在树上会被当成「未知组件 @theme」直接报错——症状是只要写了自定义令牌，整页都渲染不出来。
66. 页面标题只有 `@page` 一条路，`#` 是**行注释**（写在行首）、`@section` 才是页内分组。别再让 `#` 具备第二重含义：它会和 `#id`、Markdown 习惯三方打架，而且「加了页面就什么都不显示」这种错最难查。
67. `PageNode.endLine` 可能指向文件末尾的**虚拟行**（trailing newline）。`page-delete` 必须把它 clamp 到 `lineCount`，否则 `deleteLines` 抛 RangeError，服务端 400，前端只看到「没反应」。
68. 画布初次适配不能只靠 ReactFlow 的 `fitView` prop：挂载时 `pages` 还是空的，适配跑在空画布上。要等第一帧真实页面进来后延时再 `fitView` 一次，并用 `didFit` 锁住，否则每次编辑都会把视口弹回去。
69. `fitView` 的 `padding` 对象里 `top` 必须给顶部连线 lane 留位置（`94 + lane 数 * 18`），否则长跳转的箭头被裁在画布上沿。TS 里模板字符串会被推成 `string`，要断言成 `` `${number}px` `` 才满足 `Padding` 类型。
70. 长跳转（跨列 / 回跳）走**页面下方**的统一 lane（`retgap` 26 + 每条 `retlane` 16），从触发控件的正下方落下、进目标页底边中点。曾经走顶边 lane，正好压在页头卡片上；顶边要留给页头和信息栏，别再加回去。
71. `window.confirm` 在嵌入 webview 里会被静默吞掉（返回 false），删除页面这类破坏性操作要用面板内的两步确认，别用原生对话框——顺带也避免了「原生弹窗打断画布」的体验。
72. 撤销/重做自身不能记进 history：`perform()` 要带 `record=false`，否则 Ctrl+Z 会把「刚离开的那一版」重新压栈，两次撤销只是在两版之间来回跳。
73. 后台 webview 会节流 rAF：带 `duration` 的 `fitView` / `zoomIn` 过渡在不可见的 webview 里根本不走，别当 bug 修。验证画布布局用 headless Chrome 截图（`--virtual-time-budget`），或在可见窗口里看。
74. 页头属于**卡片内容**，跟着画布一起缩放（`.page-head` 高度就是 `LABEL_H`，内层不再反向缩放）。曾经用 `LABEL_H / zoom` + `scale(1 / zoom)` 把它钉成恒定 34px 的「编辑器 chrome」，结果缩小时它像一条固定横条浮在缩小的卡片上，视觉上比页面还重。代价是适配 4 页（58%）时页名只有 7px——这是刻意的取舍，别再改回去。同理**连线锚点**要用常量 `LABEL_H`（`y: pos.y + LABEL_H`）。
75. 连线起点必须用元素真实位置：`getBBox()` + `getCTM()`（都相对 `<svg>` 自己的坐标系，与画布缩放、DPR 无关），不要用 `getBoundingClientRect()` 再除 zoom——后者会吃到祖先的 CSS transform，缩放一变线头就偏。
76. 设计 / 预览是**同一个画布的一个状态**，不是两个页面：`mode` 一个变量派生 `editing`（`mode==='design' && !readonly`），`editing` 同时决定 `Canvas.navigate`、是否渲染 `Inspector` / 工具条 / 源码抽屉。预览里的编辑只存在内存、`save` 返回 403，两者互为兜底。页头 ▶ 打开的是**第三层**（全屏播放器），别和预览模式混成一个。
77. 顶栏宽度不能写死：`--panel-w` / `--panel-w-right` 是唯一来源，`.head-left` / `.head-right` / `.pages-panel` / `.inspector` 共用一份值。曾经顶栏和侧栏各写一个数，差 2px 肉眼可见地对不齐。
78. 键盘处理器里 `e.target` 不能当 `HTMLElement` 用：事件可能被派发到 `window`（脚本 / 合成事件），`el.closest` 会抛错并**静默吃掉整条快捷键**。统一写成 `e.target instanceof HTMLElement ? e.target : null`。
79. 属性面板的展示名（`attrLabel`）只换标签，`onAttr` 的 key 永远是源码里的原始 key（`bg`、`w`）。映射表放纯 TS 模块并给单测遍历 `STYLE_KEYS` 断言全覆盖，否则新加的属性会悄悄冒出生僻缩写。
80. 画布 fit 的 `padding` 在**宽度受限**时几乎不改变纵向位置（缩放被宽度钉死，多出来的纵向空间只是居中），所以想让小地图 / 缩放条不压住页面卡片，靠的是把浮层做小 + 让它们的 `right` / `bottom` 与面板变量同源，别指望把 `padding.bottom` 调大。
81. 选中框、手柄、尺寸徽标、对齐参考线的坐标优先用服务端给的 `target.rect`（布局树，见坑 85），拿不到才退回 `getBBox()` + `getCTM()`。手柄本身要 `scale(1/zoom)` 反向抵消，否则 61% 适配视图下手柄只有 5px，点不中；元素在小尺寸下（屏上 < 20px）只留四角手柄，八个会叠成一坨。
82. 一次手势只能产生**一次**编辑：改尺寸 / 绝对定位要写 `w`、`h`、`x`、`y` 时走服务端 `attrs` op 一次写完。拆成多次 `attr` 会触发多次 parse + render，中间那帧是「改了一半」的画布。
83. 编辑态的拖拽必须**整页**监听，不能挂在选中元素上：未选中的元素也要能一次拖起来（`down` 监听器别加 `if (!nodeId) return` 提前返回，否则「拖不动未选中的元素」，而且完全没有报错）。
84. 新增语言关键字时先查 lexer 的 `startsWith('#')` 注释分支：`#` 一旦变成注释，任何以 `#` 开头的旧语法（曾经是页面标题 / 区块标题）都会**静默变成注释**，不报错、只是什么都不渲染。改成 `@section` 就是为了让分组标记显式化。
85. 画布里的真实几何来自**布局树**，不是 SVG 的 `getBBox()`：`renderSvg({ onLayout })` 把 `LayoutBox` 树交出来，`src/workbench/geometry.ts` 的 `collectRects` 摊平成绝对坐标塞进 `target.rect`。无背景的容器（`@box` / `@col` / `@section`）什么都不画，bbox 只覆盖子元素——曾经用它量 `@box {p=64 24 24}`，选中框只有 96×53，内边距色块算出来是 null。
86. `position=abs` 的 `x` / `y` 相对父节点**内容区原点**（父 padding 计入，`card p=20` + `y=50` → 绝对 240），而 arrange 出来的 `child.x` 已经含 padding。两者差一个 padding，写回绝对位置时要减**内容区原点**（`parent.x + pad[3]`），量几何时直接累加 `child.x`。搞混的症状是「拖到哪都偏一个 padding」，而且看起来只偏了一点点。
87. 工作台有两个编辑端点：`/api/op` 收 `CanvasOp`（`attr` / `attrs` / `content` / `move` / `page-*`），`/api/edit` 收 `EditRequest`（`lineEdits` / `insert` / `delete` / `move` / `source`）。往错的端点发会返回 200 且**什么都不改**——调试时先看响应里的 `source` 有没有变。
88. 手势的语义（重排 vs 自由摆放）在 `pointerdown` 时定下来（`free: e.ctrlKey || e.altKey || e.metaKey`）。每次 pointermove / pointerup 现读修饰键的话，用户在松开鼠标前先松开 Ctrl，一次「自由摆放」会静默变成「重排」。
89. 默认手势是**同级重排**，`Ctrl` / `Alt` 才是自由摆放：重排只改行序、源码仍是流式布局；自由摆放会往源码里写 `position=abs` + `x` + `y`，是一个看得见的结构改动，得让人明确要求。
89b. React Flow 把 `Shift` 绑成自己的橡皮筋选框（`selectionKeyCode` 默认 `'Shift'`），按住 Shift 拖元素会先被它吃掉——表现是「按 Shift 拖出一个选框，什么都没选中」。本项目不支持多选页，所以直接 `selectionKeyCode={null}` 把这个快捷键让出来；另外 `.svg-host` 要 `user-select: none`，否则 Shift 拖动会顺带触发浏览器的文本选择。
90. 间距标注（`app/src/spacing.ts`）一律量到父容器的**内容框**而不是边框盒：padding 带已经染了底色，数字再报一遍 padding 就等于没说间隙。
91. 间距数字必须躲开三样东西：8 个手柄（中线）、`宽 × 高` 徽标（选中框下方的中线）、以及彼此。所以边缘数字放在线的 72% 处、邻居间距数字贴线起点、padding 只出一个 `p` 简写气泡（画四份会把标注糊成一片）。
92. 标注气泡按 `1/zoom` 反向缩放，缩放越小气泡相对间隙越大：间隙屏上不足 14px 时要把气泡推到线的另一侧，否则它压住选中框描边。判断「另一侧」要拿选中框中心比，不能只看符号。
93. 拖动中必须隐藏间距标注（`live` 非空时不渲染）：否则拖着一半的数字既不是旧值也不是新值，还会盖住拖拽参考线。
94. 圆角手柄（四角内侧的圆点）写的是 `rounded`，而且要写**数字**：`rounded=0` 是「直角」这个真实取值，删掉属性会退回组件默认圆角（card / button 默认就有），看起来像「拖了没反应」。
95. 圆角手柄的**起始半径必须取布局解析后的 `box.style.radius`**（`collectRects` 塞进 `rect.radius`），不能自己解析 `attrs.rounded`：它可能是 `md` / `full` 这种令牌名，取值要看主题。
96. 圆角手柄的内边距要按**屏幕像素**算（`14 / zoom`，并随盒子变小收缩、短边 < 30px 时干脆不画）：按页面像素算的话，58% 缩放下手柄会正好压在角上的方形缩放手柄上，两个都点不准。
97. 圆角只写一次（pointerup 时），拖动中用 `.sel-round` 虚线圆角预览 + 数值气泡做反馈：每次 pointermove 都发 op 会让服务端 parse + render 几十次，画布抖得没法看。气泡优先放到盒子**外面**（没位置时依次试上、左、斜角，最后才退回内部），否则必然压住元素自己的文字。
98. 编辑态的每个盒子要有**不可见的命中矩形**：SVG 只对「画出来的东西」做命中测试，`@box` / `@col` 这类没背景的容器什么都不画，点它的内边距会穿透到页面背景，被读成「点了空白」→ 清空选区。`renderSvg` 在 `editMode` 下给非 page / section 的盒子补 `<rect fill="none" pointer-events="all">`，子元素后画所以照旧优先命中。静态导出不能带它。
99. 拖动用的克隆体（`.sel-ghost`）必须剥掉 `data-mk-node` 和 `pointer-events`，并且**只在越过拖动阈值之后**才出现：克隆体正好落在指针下面，留着命中区域就会把「结束手势的那一次 click」吃掉，症状是「点一下什么都选不中」，而且它只在你拖过之后才出现，很难联想到是拖拽代码。
100. 选中覆盖层的把手（缩放 / 圆角）是 chrome：它们的 click 要 `stopPropagation`，pointerdown 也要在 `down` 开头 `closest('.sel-layer')` 直接返回。否则按一下把手既会被当成「点空白开始框选」，又会冒泡到页面 frame 被当成「点了空白」→ 清空正在操作的选区。
101. `selectionIds` 的顺序是**主选中在前**（`[primary, ...extra]`），所以属性面板取 `selectionTargets[0]`。曾经取末尾，面板编辑的其实是「最先选中」的那个，和 crumb 显示的对不上——这类错只表现为「改了属性，动的是另一个元素」。
102. 选区修剪（编辑后剔除已消失的 id）必须**保留原来的主选中**：`ids[ids.length - 1]` 会把主选中换成最早选中的那个。
103. 移动过的手势结束时浏览器仍会补一个 `click`，它落到页面 frame 上被读成「点了空白」→ 框选刚选好就被清掉。用一次性 capture 监听吞掉**这一次** click（并带 400ms 兜底移除），不要靠时间窗口猜。
104. 橡皮筋只选「最外层」（父节点也在框内就跳过），但**页面自身例外**：整页框选时每个块的父节点都在框内，全都跳过就等于什么都没选中。
105. `icon: 'more'` 不是 bootstrap-icons 的名字（真名是 `three-dots`）。默认值写错不报错、不告警，只是那个图标按钮永远是空盒子。新增默认图标名要对着 `node_modules/bootstrap-icons/icons` 查一遍。
106. 左栏宽度只有 `--panel-w` 一个来源（顶栏、面板共用）。组件与页面用**标签页**切换，不再叠在一列里抢高度——叠着的时候两边都不够高，页面多起来只能靠滚动猜。
107. 调色板拖动时，幽灵的位置直接写 DOM（`ghostRef.style.left/top`），**不能走 state**：每次 pointermove 一次 React 渲染就会 `setNodes` 进 React Flow，它给每个页面节点重写属性，整块画布一闪一闪。同理 drop 提示要按签名去重，只在目标真的变了才 `setDrop`。
108. `setNodes` 要**复用没变的节点对象**（`Canvas.tsx` 的 `sameFrame`）：React Flow 只比较对象标识，drop 提示一变就重绘所有页面。复用后一次拖动里页面节点的属性写入从 90 次降到 0。
109. 「转为组件」对 `@define` 实例隐藏：实例展开后节点名是**模板根组件名**（`@feature-card` 的根是 `card`），看 `name` 分辨不出来。只能由 parser 在 `instantiate` 时记 `definedAs`，再经 `select.ts` 透出 `define` 给面板。
110. 属性面板的 crumb 对实例要显示作者写下的名字（`target.define ?? target.name`），显示展开后的根组件名会让人以为选中了别的东西。
111. 表格行在 `node.rows` 里，**不是 `children`**：遍历树算不出 `@table` 的范围，`endLine` 必须由 parser 在关闭节点时盖章（`closeTop`），行的行号也要手动扩进表格的 `endLine`。漏了这步，「在表格后面插一行」会插到表头和它自己的数据行之间——语法仍然合法，只是图变空。
112. 想给表格起名不能用 `@table #sales`：行尾只有 `#token` 时它是**内容**（见坑 29），表格又不画内容，等于名字丢了。统一写 `@table {id=sales}`；`applyNodeIds` 会把 `attrs.id` 提到 `node.id` 并从属性里删掉，免得布局报未知属性。
113. 图表从表格推导出来的数据放在 `node.chart`，**不写回 `attrs`**：属性是作者的文本、也是面板改的东西，把算出来的数字塞进去会变成「看起来能改、改完下次渲染又被覆盖」。同理，绑定了表格的图表要在 `select.ts` 里把 `data` / `labels` 从可编辑键里摘掉。
114. 命名一张表格会**改变它的节点 id**（`table-N` → `sales`），前端的选区修剪（坑 101）会因为找不到旧 id 而清空选区——表现为「点一下『柱状』，选中的东西消失了」。所以 `/api/op` 用 `respondBuilt` 的 `focusLine` 把结果行的 `nodeId` 回给前端（`selectNodeId`），由 `apply` 直接接管选区。
115. `hidden` 的语义是「源码里在，图里没有」：只有 `layout/engine.ts` 的 `childrenOf`（和插槽那两处）过滤，**AST 和 `page.targets` 都留着**。三件事靠这个成立——图表仍能 `from=#被隐藏的表`、选区在点了「隐藏」之后不会丢、面板的「隐藏的元素」列表还有东西可列。别在渲染器里过滤：那样元素不画但位置还在，空间退不回去。
116. 重排拖动必须搬**整块**并落在**整块之后**：`[line, endLine]` 是移动范围（容器不只一行、表格的行走的是 `rows`），落点向下时取邻居的 `endLine`、向上时取邻居的 `line`。只搬一行会得到「表头跑掉、数据行原地留下」——语法合法、图看着像被复制了一份。
117. `/api/op` 的 `move` 带 `end`（缺省等于 `from`）。`moveLine` 的 `to` 是**原文件里的行号**，插入下标两头不同：向下是 `to - 块长`，向上是 `to - 1`。单行时两者都退化成 `to - 1`，所以旧调用不用改。
118. `resolve()` 的 `warnings` 现在只是 `diagnostics` 的**文字投影**（`diagnostics.map(formatDiagnostic)`）。新增警告必须写进 `diagnostics`（带 `code` / `pos` / `page`），只往 `warnings` 塞字符串的话 `check --json` 看不到它；反过来 `formatDiagnostic` 会自动补 `line N: `，别在 message 里再写一遍前缀。
119. `schema` 里的每个示例都会被 `test/schema.test.ts` 真实 parse + 渲染。改语法必须同步改 `src/output/schema.ts`——上一版把 `# Page name` 当页面示例发了很久，LLM 照抄出来是一屏空白，而且没有任何地方报错。
120. `fmt` 只能改「解析器不读含义」的部分：属性块的逗号与等号、行尾空格、连续空行、末尾换行，并保留文件原本的 CRLF/LF。**不能重排缩进**——纯文本行的前导空格就是它的内容；也不能按 AST 重印，注释根本不在 AST 里（会被整块删掉）。
121. `fmt` 把紧贴文本的 `{单名}` 补成 `{单名}` 带空格是安全的：lexer 本来就把 `@text 你好{b}` 解析成内容 `你好` + 属性标志 `b`，不是插值。真正的插值 `{a.b}` 不成属性块，`findAttrBlock` 会跳过它。
122. `check` 的目录展开是递归的，`SKIP_DIRS` 里必须包含所有构建产物目录（现在有 `node_modules` / `dist` / `.git` / `.run`）。漏一个，`check examples/` 会把产物里的 `.dm` 也当源码验，报一堆不存在的错。
123. `--png` / `--pdf` 不是后端，是 SVG 之后的栅格化（`isRasterFlag`）。把它们塞进 `BACKENDS` 会让 `--png` 走进 `renderDomPage` 那条分支——产物是 HTML、扩展名却还叫 `.png`。
124. 多页 `--dom` / `--react` 的产物是**目录 + 索引**（`src/export/pages.ts`），`-o` 传文件名必须是用法错误；`export` 与 `build` 共用这一份，别在 CLI 里各写一遍——改一处漏一处，两个入口的行为会悄悄分叉。
125. playground 只持有内存里的源码，**没有文件句柄**，这正是它与 workbench 的区别。给它加「保存」等于造第二个工作台，也会让「随手试一下」变成「可能改坏东西」。
126. `--collab` 的房间名是**文件绝对路径的 sha1 前 12 位**，不是路径本身：`roomNameFrom` 只放行 `[A-Za-z0-9_-]`，把 `W:\AI\...` 直接塞进去会被清洗成空串，所有文件挤进同一个房间。
127. 整篇源码推送必须带 `base`（服务端 `rev`），落后就回 409 + 当前文本；**行级编辑不需要 base**——它由服务端拿自己的文本应用，天然不会覆盖远端改动。别把两者统一成「都校验版本」，那会让每次点击元素都因版本过期被拒。
128. 协同的心跳是应用层 `ping`（ws.ts 刻意不实现控制帧）：浏览器发不出 WS 控制帧，所以服务端按「最后一条消息时间」60 秒清人。会话超时阈值必须大于客户端的 ping 间隔，否则健康连接会被误杀。
129. 协同 presence 的 `page` / `node` 是**可选**字段，缺省时不要写成 `page: undefined` 再发出去：`assert.deepEqual` 会把它算作一个自有键，同样的消息在测试里忽然不等。构造消息时用 `...(x === undefined ? {} : { x })`。
130. 客户端收到 `peers` 必须**按 id 合并**而不是整体替换：`peers` 在 join / hello 时发，`presence` 单独走，晚到的 `peers` 可能比刚收到的位置旧，整体替换会让别人的页名闪一下变空。
131. `designmockdown lsp` 的 stdout 是 JSON-RPC 传输通道：**任何 banner / 进度 / 调试输出都会污染流**。要打印只能走 stderr，否则客户端解析到一半的帧就再也对不齐了。
132. LSP 用**全量同步**（`textDocumentSync: 1`）不是偷懒：解析器本来就是整文件解析，增量同步要么在服务端维持一套 range 偏移，要么换一类失步 bug，而这个项目最大的文件才 650 行。
133. 补全列表从 `componentSummaries()` / `componentNames()` 现取，**不在编辑器侧存副本**：副本会随组件增删悄悄过期，而补全错了没人会以为是清单旧了。
134. 组件接受却忽略的属性是最难查的一类 bug：`@toast {tone=danger}`、`@menu {active=0}` 曾经都被静默吞掉——不报错、不告警，失败提示和成功提示长得一模一样。加默认值时顺手确认渲染函数**真的读**了它，并用测试断言可见差异。
135. 按格子画数据组件时，格子数不能写死：`@calendar` 曾经固定 5 周（35 格），于是每个月都只剩 1-28 号，30 天的月份还多画一个 31 号。行数由盒子高度算，天数由 `days` 属性给。
136. 列方向的子元素会被拉伸到内容宽度（CSS 的 stretch），所以 @icon 的盒子常常比图标本身宽。图标必须画在盒子中心，而不是盒子原点——否则 56×56 的 logo 里图标贴左（登录页），28×28 的方块里偏 6px（侧栏）。
137. `rounded=full` 的令牌值是 9999，直接写进 `<rect rx>` 会被 SVG **分别**钳到「宽/2」和「高/2」——宽盒子于是变成两端尖的椭圆（搜索框、标签、开关、进度条全中过招），用户看到的就是「弧度不对」。布局收尾（`applyExplicitHeight`）统一折算成 `min(w,h)/2`，渲染器 / clipPath / CSS / 属性面板拿到同一个真实数值。
138. `justify` / `align` 必须按盒子**最终**高度算：显式 `h` 是在 arrange 之后才盖上去的，拿父级 availHeight 当基准会让 `justify=center` 拿到 0 剩余空间（56 的 logo 里 28 的图标贴在上边，92 的操作条内容贴顶）。`explicitBlockHeight()` 先算出最终高度再交给 arrange；行方向的跨轴用 `innerH = max(流高度, 盒高 - padding)`。
139. 组件注册表是**进程级单例**，插件必须在任何 `parse` 之前加载。`cli.ts` 的 `loadComponentPlugins` 放在 `switch (cmd)` 之前就是为了这个：只在某个命令里加载，同一份源码会在 `check` 里有效、在 `export` 里报 `unknown component @rating`，LSP 还会在完全正确的文件上画满红波浪线。测试里用 `withComponents(defs, fn)` 做作用域注册，别直接改全局表。
140. `componentGroups()` 必须为**每个**插件的 `group` 产出一个分区：调色板按 `c.group === g.label` 过滤，分区缺失时组件不报错、直接不显示（「注册成功了但面板里没有」）。默认分区是 `PLUGIN_GROUP`（`扩展组件`）。
141. 插件的固有尺寸里，`intrinsic(attrs, style, …)` 拿到的是**原始属性**，`defaults` 还没合并（合并发生在 `resolveStyle`）。所以要自己写 `attrs.x ?? 默认值`，否则不写属性时固有尺寸按 0 算，组件塌成一个点。
142. 组件私有属性不能叫 `size`：`size` 是全局字号（坑 9），会被 `resolveStyle` 收进 `fontSize`。`@rating` 的星星大小就读 `box.style.fontSize`，星间距另起名字 `space`。
143. golden 快照只扫 `examples/` 且**排除 `examples/plugins/**`**：插件文档没装插件根本 parse 不了，而快照的前提是「一个插件都不装也能跑」。插件输出由 `test/plugin.test.ts` 覆盖，别把插件示例塞回快照。
144. 插件配置（`designmockdown.config.*`）向上查找，边界是 **`.git`**，不是"找到根目录"：家目录里一份配置会悄悄改掉所有项目的校验结果。同一目录里 config 先于 `.git` 判断（仓库根正是放配置的地方），并且永远留 `--no-config`。
145. 清单类文档（属性 / 刻度 / 组件 / 语法片段）**只有一个来源**：`src/core/spec.ts` 手写、`src/output/docs.ts` 渲染成 `docs/reference.md`、CI 跑 `docs --check`。README / syntax / cheatsheet 只留规则与语义并链接过去——它们各抄一份的时候，`syntax.md` 里挂着一个根本不存在的 `@title`，没人发现。
146. README 只做首页：讲清「是什么 / 怎么跑 / 去哪看」，教程在 `docs/`（`docs/README.md` 是目录）。它曾经长到 500 行，把语言设计、CLI 全表、工作台手册各抄了一遍——三份副本各自漂移。`test/docs-links.test.ts` 检查所有相对链接指向真实文件，并卡住 README 的行数上限。
147. skill 的示例和参考**都必须可执行、可生成**：`test/skill.test.ts` 把 `SKILL.md` 里每个 ```designmockdown 块真实 parse + render，并断言它提到的每个 `@name` 都存在（写错组件名 = 教出一个不存在的组件）；`REFERENCE.md` 由 `node src/cli.ts docs` 生成、`docs --check` 守着。`npm run skill:install` 装的是**目录链接**不是拷贝——拷贝会静静变旧，而「看起来装好了」是最糟的状态。
148. `files` 是**白名单**：顶层 `.npmignore` 排除不掉 `files` 已经收进来的路径（`docs/screenshots` 写进 .npmignore 后，`npm pack` 里照样在）。要收窄就把 `files` 写成更细的 glob（`docs/*.md`）。发布内容只能用 `npm pack --dry-run` 验证，读 package.json 猜不出来。
149. skill 里写的命令必须是**消费者手上真的有的那条**：`npx designmockdown`（包里带 bin），仓库内的 `node src/cli.ts` 只能作为一句换算说明附在后面。反过来的错更隐蔽——用 `node src/cli.ts` 写满全篇，读者在自己的项目里一条都跑不了。同理，skill 里只有 `REFERENCE.md` 用同目录相对路径，`docs/*` 一律说明「装包在 `node_modules/designmockdown/docs/`，本仓库在 `docs/`」。
150. `dmd` 是 `designmockdown` 的 bin 别名（`package.json` 两个键指向同一个 `dist/lib/cli.js`），但文档里**只能写 `npx designmockdown`**：npm registry 上另有一个 `dmd` 包（jsdoc 模板），项目里没装时 `npx dmd` 会去拉那一个，报的错和本工具毫无关系。别名只在使用方装好包之后成立。
