# DesignMockdown 文档

按顺序读下去就是一本教程：从「跑起来」到「写出一个多页、可点、能接数据的原型」，
再到「把它接进自己的工具链」。只想查某个属性或组件时，直接跳 [reference.md](reference.md)。

---

## 教程

| # | 章节 | 你会学到 | 读完能做什么 |
| --- | --- | --- | --- |
| 0 | [getting-started.md](getting-started.md) | 装好、第一个页面、五个常用命令、编辑器 | 跑起来并导出第一张图 |
| 1 | [language.md](language.md) | 行即组件、缩进、属性块、插槽、多页 + `goto:`、`@define` | 写出一个多页可点的原型 |
| 2 | [layout.md](layout.md) | 默认列 / `@row` / `@grid`、尺寸与间距、绝对定位与 `pin`、令牌主题、图标图片、逃生舱 | 把页面摆成你想要的样子 |
| 3 | [data.md](data.md) | 页面数据、插值、表达式、`@if` / `@for`、`@state`、`@anim` | 让设计稿接上真实数据与交互态 |
| 4 | [workbench.md](workbench.md) | 画布编辑、间距标注、连线、预览、协同、playground | 在画布上直接改，并和别人一起评审 |
| 5 | [export.md](export.md) | 四个后端、批量导出、PNG/PDF、当库用、IR | 交付图、交付代码、接进构建 |
| 6 | [plugins.md](plugins.md) | 用 TS 注册一个新组件 | 给语言加一种新的绘制能力 |

## 参考

| 文件 | 内容 | 怎么来的 |
| --- | --- | --- |
| [reference.md](reference.md) | 属性、刻度、画布、令牌、组件全表 | **生成**：`npm run docs`（勿手改） |
| [syntax.md](syntax.md) | 语法规范：规则与语义、错误表、坐标约定 | 手写，规范级别 |
| [cheatsheet.md](cheatsheet.md) | 一页纸速查 | 手写 |
| [cli.md](cli.md) | 十二个命令、选项、退出码 | 手写 |

## 其他

- [roadmap.md](roadmap.md) — 已交付的五层能力，以及几个关键决策的理由
- [贡献指南](../CONTRIBUTING.md) — 开发、测试、golden、发布
- 示例源码在 [`examples/`](../examples/)，内嵌的九个示例用 `node src/cli.ts playground` 打开
- 给 agent 的 skill 在 [`skills/designmockdown/`](../skills/designmockdown/)（NearWork 一行装好：`npm run skill:install`）
- 架构与硬规则在 [AGENTS.md](../AGENTS.md)（给协作者和 agent 看的）

---

## 文档怎么维护

一句话：**清单归生成，规则归手写**。

- 属性说明、刻度、画布、令牌、语法片段、指令写在 `src/core/spec.ts`；
- `src/output/docs.ts` 把它和组件注册表渲染成 `reference.md`（人读）和 `skills/designmockdown/references/REFERENCE.md`（LLM 读）；
- CI 跑 `node src/cli.ts docs --check`，过期即失败；
- `test/docs-links.test.ts` 检查所有相对链接指向真实文件，
  `test/spec.test.ts` 要求每份手写文档都能链到 `reference.md`。

所以「文档和实现对不上」这件事，在这里是一个会红的测试，不是一次 review 的运气。
