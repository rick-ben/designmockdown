# DesignMockdown

[English](README.md) · **简体中文**

> 用纯文本写 UI 设计稿，渲染成 SVG / HTML / DOM / React。
> 像 Markdown 一样简单，像设计工具一样准确。

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/rick-ben/designmockdown/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22.18-brightgreen)](https://github.com/rick-ben/designmockdown/blob/main/package.json)

<p align="center">
  <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/shop.png" width="300" alt="咖啡商城首页">
</p>

<p align="center"><sub>这张图是 72 行文本渲染出来的——没有手写 SVG，也没有导出设计工具的画板。</sub></p>

```designmockdown
@page 登录页

@section 品牌区
@box {p=64 24 32, align=center, gap=12}
  @avatar {w=64, h=64, bg=brand}
  @text 欢迎回来 {size=xl, weight=700}
  @text 登录以继续使用设计工作台 {size=sm, color=text2}

@section 登录表单
@box {gap=16}
  @input 手机号 {ph=请输入手机号, icon=phone}
    @button 获取验证码 {slot=append, size=sm, variant=secondary}
  @input 验证码 {ph=6 位数字, icon=lock}
  @row {justify=between}
    @checkbox 记住我 {checked}
    @text 忘记密码？ {size=sm, color=brand}
  @button 登 录 {h=48, size=lg, w=full, disabled}

> 登录按钮在表单校验通过前保持禁用态
```

## 为什么

设计稿的现状：Figma 里拖控件、截图发群、评审靠口头、改一版丢一版。
DesignMockdown 把设计稿变成**纯文本**——可以 diff、可以 review、可以进 git、可以让 LLM 直接生成。

| 指标 | 目标 |
| --- | --- |
| 简单 | 一行一个组件，缩进表示嵌套，不需要学 CSS |
| 快 | 零运行时 JS 依赖（只有两张静态资产：图标库和编辑器），Node 原生跑，千行文档毫秒级出图 |
| 确定 | 同样输入永远同样输出，没有随机、没有隐式魔法 |

## 30 秒跑起来

```bash
npx designmockdown playground         # 浏览器打开，自带示例，不写任何文件
npx designmockdown preview my.dm      # 改文件，页面自动刷新
npx designmockdown workbench my.dm    # 画布上拖拽、改尺寸、看间距
```

一次性调用就写 `npx designmockdown`；装到本地（`npm i -D designmockdown`）之后可以用 `dmd`。
从源码跑：`npm install && npm run app:build && node src/cli.ts preview examples/login.dm`。
完整步骤见 [docs/getting-started.md](docs/getting-started.md)。

## 能做什么

- **写设计稿**：行即组件、缩进即结构、插槽、批注、表格 → [language.md](docs/language.md)
- **摆位置**：`@row` / `@col` / `@grid` + `pin` 相对锚定 + 令牌主题 → [layout.md](docs/layout.md)
- **接数据**：`{插值}`、表达式、`@if` / `@for`、`@state`、`@anim` → [data.md](docs/data.md)
- **多页原型**：一个文件多页，`onclick=goto:页面名` 串起来，画布上画成连线 → [language.md](docs/language.md#6-多页原型)
- **画布编辑**：workbench 里拖拽排版、改尺寸圆角、间距标注、协同评审 → [workbench.md](docs/workbench.md)
- **四个出口**：SVG（像素确定）/ HTML / 语义 DOM / React 组件，另有 PNG / PDF → [export.md](docs/export.md)
- **可扩展**：`@define` 组合现有组件，TS 插件注册新组件（校验 / 布局 / 三个后端全接通） → [plugins.md](docs/plugins.md)
- **给 agent 用**：`skills/designmockdown/` 是可直接安装的 skill（NearWork 优先），
  组件契约另有 `node src/cli.ts schema`，示例全部可执行 → [skills/designmockdown/SKILL.md](skills/designmockdown/SKILL.md)

## 示例

九个示例都在 playground 里（`node src/cli.ts playground`），源码内嵌，装到任何目录都能跑。
下面每一张图都由 `npm run shots` 用这套语言自己渲染出来：改一行源码，图就跟着变。

| | | |
|:--:|:--:|:--:|
| <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/login.png" width="220" alt="登录"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/shop.png" width="220" alt="电商首页"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/detail.png" width="220" alt="商品详情"> |
| **登录 · 手机**<br>`@input` 的 append 插槽、居中品牌区 | **电商首页 · 手机**<br>`@grid` 双列卡片、`@stack` + `pin` 角标 | **商品详情 · 手机**<br>`pin=bottom` 操作条、`@stepper` |
| <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/dashboard.png" width="220" alt="数据看板"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/settings.png" width="220" alt="设置"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/form.png" width="220" alt="表单"> |
| **数据看板 · 桌面**<br>`@sidebar` 分栏、`@stat`、图表 + 表格 | **设置页 · 手机**<br>`@list` 列表卡、`@switch` 开关态 | **表单 · 平板**<br>560 居中卡片、`@segmented` |
| <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/schedule.png" width="220" alt="日程"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/states.png" width="220" alt="状态与反馈"> | <img src="https://raw.githubusercontent.com/rick-ben/designmockdown/main/docs/screenshots/flow.png" width="220" alt="多页流程"> |
| **日程 · 手机**<br>`@calendar` 整月、`@timeline` | **状态与反馈 · 桌面**<br>骨架屏 / 空态 / toast | **多页原型**<br>三页用 `goto:` 串起来 |

## 文档

| 从哪开始 | 内容 |
| --- | --- |
| [docs/README.md](docs/README.md) | **教程目录**：按顺序读 = 从零到写出真实原型 |
| [docs/reference.md](docs/reference.md) | 语言参考：属性、刻度、画布、令牌、组件全表（由代码生成） |
| [docs/syntax.md](docs/syntax.md) | 语法规范：规则与语义、错误表、坐标约定 |
| [docs/cheatsheet.md](docs/cheatsheet.md) | 一页纸速查 |
| [docs/cli.md](docs/cli.md) | 命令行与退出码 |
| [skills/designmockdown/](skills/designmockdown/) | 给 LLM / agent 的 skill：装进 NearWork 或任何读 `skills/` 的 agent |

## 编辑器

`editors/vscode/` 是现成的 VS Code 扩展（TextMate 语法 + 22 个代码片段 + 极小的 LSP 客户端）。

```bash
code --extensionDevelopmentPath=./editors/vscode
```

语言服务是独立命令（`designmockdown lsp`，stdio JSON-RPC 2.0），Neovim / Zed / Emacs 一视同仁。

## 开发

```bash
npm run typecheck              # 类型检查（含画布前端）
node --test test/*.test.ts     # 测试
npm run app:build              # 构建画布前端
npm run shots                  # 重新生成示例截图
```

渲染输出的每个字节都被 `golden/hashes.json` 钉住，重构若「顺手」改了布局，测试会指出是哪一页、从哪个哈希变成哪个。

开发约定与架构见 [AGENTS.md](https://github.com/rick-ben/designmockdown/blob/main/AGENTS.md)，踩过的坑在 [PITFALLS.md](https://github.com/rick-ben/designmockdown/blob/main/PITFALLS.md)，参与方式见 [CONTRIBUTING.md](https://github.com/rick-ben/designmockdown/blob/main/CONTRIBUTING.md)。

## 状态

上面这些都已实现并有测试覆盖：多页原型、数据绑定、三个渲染后端、设计工作台、实时协同、组件插件。
分层路线和关键决策的理由见 [docs/roadmap.md](docs/roadmap.md)。

## License

[MIT](https://github.com/rick-ben/designmockdown/blob/main/LICENSE) © 2026 NearWork
