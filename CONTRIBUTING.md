# 贡献指南

> 欢迎 issue 和 PR。这个项目对「确定性」的要求比对「功能多」高，所以下面几条不是流程，是硬约束。

---

## 环境

- Node.js ≥ 22.18（`node --version`）
- 零运行时依赖；`npm install` 装的是构建画布前端用的那几个包
- 没有打包步骤：`node src/cli.ts` 直接跑 TypeScript（Node 的类型剥离）

```bash
npm install
npm run app:build              # 画布前端 → dist/app（preview / workbench 需要）
npm run typecheck              # tsc --noEmit + 前端 tsc，必须零错误
node --test test/*.test.ts     # 测试
npm run test:coverage          # 覆盖率门槛：80% 行 / 70% 分支
```

## 提交前跑一遍

```bash
npm run typecheck
node --test test/*.test.ts
node src/cli.ts check examples --quiet     # 示例必须永远合法
node src/cli.ts fmt examples --check       # 示例必须是规范写法
node src/cli.ts docs --check               # 参考文档必须是最新生成
```

CI 跑的就是这几条，外加 `npm run bench`、`npm run build` 和前端构建。

## 改渲染 = 改黄金哈希

`golden/hashes.json` 按页钉住渲染输出的每个字节。重构如果「顺手」改了布局，
测试会指出是哪一页、从哪个哈希变成哪个——这是有意的：静默的视觉变化最难查。

确认改动就是要改，跑 `npm run golden` 重新生成并 review 那份 diff。
只改说明文字、加注释、重命名内部变量不应该动哈希；动了说明有副作用。

## 文档怎么改

- **清单不手写**：属性说明、刻度、画布、令牌、语法片段在 `src/core/spec.ts`，
  由 `node src/cli.ts docs` 生成 `docs/reference.md`。加属性 = 加键 + 写一句话 + 重新生成。
- **教程讲规则**：`docs/*.md` 只解释语义和取舍，表格交给 `reference.md`。
- **链接会被检查**：`test/docs-links.test.ts` 要求所有相对链接指向真实文件，
  `test/spec.test.ts` 要求每份手写文档都能链到 `reference.md`。
- 组件的属性表来自各组件的 `defaults`，不要另抄一份。

## 代码风格

- TypeScript 严格模式，`tsc --noEmit` 零错误；
- 注释用英文，解释「为什么」而不是「是什么」；
- 不引第三方运行时 JS 依赖。两个已批准的例外是 `bootstrap-icons`（纯 SVG 资产）
  和 `codemirror` 5.x UMD（工作台编辑器，因为没有构建步骤，CM6 的裸 ESM 浏览器用不了）；
- 临时脚本放 `.run/`，用完删掉。

## 目录地图

```
src/           语言实现（lexer → parser → resolver → layout → render）
src/core/spec.ts    语言元数据的唯一手写来源（生成 docs/reference.md）
app/           画布前端（React + xyflow，需要 Vite 构建）
docs/          教程 + 规范 + 生成的参考
examples/      示例源码（同时是测试用例）
test/          node --test，按模块一个文件
editors/vscode 编辑器扩展（语法 + 片段 + LSP 客户端）
tools/         bench / golden / shots / audit-svg
PITFALLS.md    150 条踩过的坑（改核心代码前扫一眼）
skills/        给 LLM / agent 的 skill（SKILL.md 手写 + REFERENCE.md 生成）
```

架构与协作约定在 [AGENTS.md](AGENTS.md)；具体到「这么写会静默坏掉」的 150 条记录在 [PITFALLS.md](PITFALLS.md)——改渲染、布局、解析、工作台之前先扫一遍，能省下几个小时。

## PR

- 一个 PR 一件事：修 bug 不顺手重构，加功能不顺手改风格；
- 说明「为什么」：贴一张改前/改后的图比十行描述有用；
- 新增组件要给 `examples/` 里的用法（同时成为测试）；新增语法要给 `test/`；
- 破坏性改动（改语义、改输出）请先开 issue 讨论——黄金哈希会红，但那只是提醒，不是批准。

## 发布

```bash
node src/cli.ts docs --check    # 参考文档与 skill 的 REFERENCE.md 都必须是最新的
npm run build                   # dist/lib（.js + .d.ts）
npm run app:build               # dist/app：画布前端
npm publish                     # prepublishOnly 会再跑一遍上面这些
```

包名 `designmockdown`，插件包用 `designmockdown-plugin-*` 命名。

发布前还有三件手工确认的事（脚本查不出来）：

1. `package.json` 里 `repository` / `homepage` / `bugs` 填真实地址——npm 页面的链接、
   README 里的相对图片都靠它，空着就都是断的；
2. README 首屏那句「包还没发布到 npm，目前从源码运行」换成 `npx designmockdown`，
   否则首页在发布当天就变成假话；
3. `npm pack --dry-run` 看一眼内容：`skills/` 必须在里面（消费者靠 `npx designmockdown skill install`
   拿到 skill），`docs/screenshots` 不该在里面（npm 页面渲染不了，只给 GitHub 看）。

发布后从消费者视角验证一次：

```bash
npx designmockdown skill install --dir /tmp/skills   # 落出 SKILL.md + REFERENCE.md 就算通
npx designmockdown check examples/login.dm
npx --no-install dmd --help    # 别名：装好后 node_modules/.bin 里两个名字都在
```

## License

贡献的代码按 [MIT](LICENSE) 授权。
