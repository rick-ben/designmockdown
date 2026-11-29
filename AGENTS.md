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
| `src/output/docs.ts` | 把 spec + 组件注册表渲染成 `docs/reference.md` 与 skill 的 `references/REFERENCE.md` |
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
| `skills/designmockdown/` | 给 LLM / agent 的 skill：`SKILL.md` 手写（怎么下笔、怎么自查、怎么交付），`references/REFERENCE.md` 由 `docs` 命令生成；`skill install` 把它装进 NearWork 的 skills 目录 |
| `examples/` | `login.dm`（手机端）、`dashboard.dm`（桌面端）、`app.dm`（多页原型）、`assets.dm`（图片资源）、`layout.dm`（定位与逃生舱）、`data.dm`（数据作用域）、`settings.dm`（组件巡礼） |
| `test/` | `node --test`，按模块一个文件 |

根目录只放三个入口：`cli.ts`（bin）、`index.ts`（main + types）、`paths.ts`（两者共用）。新增语言特性先问「属于哪一层」，不要往根目录放。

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
- 唯一例外是 `bootstrap-icons`：纯 SVG 资产，读文件后内联进输出，不引入 JS 代码；它只在开发/构建期装（见下文「图标与图片资源」）。
- 第二个例外是 `codemirror`（5.x UMD）：工作台的源码编辑器。项目没有构建步骤，CM6 的纯 ESM 裸模块名浏览器用不了，所以用 UMD 单文件从 `node_modules` 读出来当静态资源服务，和 bootstrap-icons 同构。见 `src/workbench/assets.ts`。
- 临时脚本放 `.run/`，用完删掉。

### 图标与图片资源
- 图标有且只有两个正当形态，由 `src/components/icons.ts` 的 `iconsDirInfo()` 报告用了哪个：发布包读包内 `dist/icons/*.svg`（`npm run build` 末尾由 `scripts/sync-icons.mjs` 拷贝并校验 ≥ 2000，不够就构建失败），仓库/测试读 `node_modules/bootstrap-icons/icons`。共 2078 个，用 `iconSvg(name, size, color)` 渲染。
- 所以 `bootstrap-icons` 是 **devDependency**：消费者装包时不会把它带进来（省 2.9MB），包里的 `dist/icons` 才是运行时的事实来源。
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

## 改代码前

153 条踩过的坑在 [PITFALLS.md](PITFALLS.md)——渲染、布局、解析、工作台各有对应条目，改之前扫一眼。
