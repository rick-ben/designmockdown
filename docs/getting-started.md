# 快速开始

> 目标：十分钟内跑起来，写出第一页，导出第一张图。
> 前置条件只有一个：Node.js ≥ 22.18（`node -v` 看一眼）。

---

## 1. 跑起来

从 npm 跑，不用装任何东西：

```bash
npx designmockdown playground          # 浏览器打开，自带示例，不写文件
npx designmockdown preview hello.dm    # 预览你自己的文件（下面第 2 步）
```

想改源码，或要跑本仓库的测试：

```bash
npm install          # 画布前端的构建依赖 + 两张静态资产（图标库、编辑器），渲染管线不用它们
npm run app:build    # 把画布前端构建到 dist/app
```

`app:build` 只有从源码跑时才需要——npm 包里已经带着 `dist/app`。它就是 `preview` / `workbench` / `playground` 共用的那张 React 画布。
`check`、`fmt`、`export`、`docs` 是纯渲染，不依赖这一步；没构建时打开工作台会看到一句提示，不会白屏。

## 2. 第一个文件

新建 `hello.dm`：

```designmockdown
---
canvas: phone
theme: light
---

@page 首页

@section 问候

@box {p=24, gap=12}
  @text 你好，DesignMockdown {size=xxl, weight=700}
  @text 这一页是十行文本写出来的 {size=sm, color=text2}

@section 操作

@button 开始使用 {primary, w=full, h=44}
```

```bash
node src/cli.ts preview hello.dm      # 浏览器自动打开 http://localhost:5173
```

左边是源码、右边是画布，改一存一刷，图就跟着变。

## 3. 常用的五个命令

| 想做的事 | 命令 |
| --- | --- |
| 校验语法 | `node src/cli.ts check hello.dm` |
| 导出静态图 | `node src/cli.ts export hello.dm -o hello.svg` |
| 导出可点的 HTML | `node src/cli.ts export hello.dm -o hello.html --html` |
| 在画布上直接改 | `node src/cli.ts workbench hello.dm` |
| 空手试语言 | `node src/cli.ts playground` |

其余命令和参数见 [cli.md](cli.md)。

## 4. 配好编辑器

`editors/vscode/` 是一个零依赖的 VS Code 扩展：TextMate 语法 + 22 个代码片段，外加一个极小的语言客户端。

```bash
code --extensionDevelopmentPath=./editors/vscode      # 直接加载
cd editors/vscode && npx vsce package                 # 或者打成 .vsix
```

语言服务是独立命令，别的编辑器（Neovim / Zed / Emacs）同样能用：

```bash
designmockdown lsp        # stdio JSON-RPC 2.0：诊断 + 补全
```

它和 CLI 共用一份组件注册表，所以补全列表和插件的加载结果永远一致——不会在正确的源码上画红波浪线。

## 5. 让 agent 直接会写

`skills/designmockdown/` 是一个现成的 skill：讲清怎么写、怎么自查、怎么交付，
附一份从代码生成的组件与属性表（`REFERENCE.md`），所以它不会随语言改版而过时。

```bash
npx designmockdown skill install                # 装进 NearWork（全局，首选）
npx designmockdown skill install --project      # 只装进当前仓库的 .lingxi/skills
npx designmockdown skill install --dir .claude/skills   # 任何读 skills/ 的 agent
```

在本仓库里把 `npx designmockdown` 换成 `node src/cli.ts`（或直接 `npm run skill:install`）。
本仓库用 `--link` 建**目录链接**，改 `SKILL.md` 下一次会话就生效；从 npm 装包时用拷贝，
因为 `node_modules` 会被下次 `npm i` 整个换掉，链接会悬空。

## 6. 下一步

- 语言怎么写 → [language.md](language.md)
- 摆位置、定尺寸 → [layout.md](layout.md)
- 接数据、做交互态 → [data.md](data.md)
- 查某个属性或组件 → [reference.md](reference.md)（由代码生成，不会过时）
