# 命令行

> 十二个命令，一个二进制。所有命令都接受 `<file|dir>`，目录会递归展开。

```bash
node src/cli.ts <command> [options]   # 本仓库
designmockdown <command> [options]    # 装好的包（全局或 devDependency）
dmd <command> [options]               # 同一个二进制的别名，见下
```

`designmockdown` 和 `dmd` 是 `package.json` 的 `bin` 里两个键指向同一个文件，行为完全一致。
**一次性调用请写 `npx designmockdown`**：npm registry 上另有一个叫 `dmd` 的包（jsdoc 模板），
没装在项目里时 `npx dmd` 会去拉那一个。

## 命令表

| 命令 | 作用 |
| --- | --- |
| `check <file\|dir>` | 校验语法与取值；`--json` 给工具 / LLM 读 |
| `fmt <file\|dir>` | 规范化格式；`--check` 只报告不写盘 |
| `ir <file.dm>` | 导出布局 IR（纯 JSON，`-o` 写文件） |
| `export <file.dm>` | 导出 SVG；`--html` / `--dom` / `--react` / `--png` / `--pdf` |
| `build <dir>` | 批量导出整个目录，坏文件不阻塞其他文件 |
| `preview <file.dm>` | 画布预览：可微调、不落盘、点 `goto:` 走原型（默认 5173） |
| `workbench <file.dm>` | 设计工作台：可编辑并保存（默认 5879） |
| `playground [file.dm]` | 边打边看，从不写文件（默认 5880） |
| `schema [--format=json\|markdown]` | 组件 schema，喂 LLM |
| `docs [--check]` | 重新生成 `docs/reference.md` 与 skill 的 `REFERENCE.md`；`--check` 只校验 |
| `skill [install]` | 打印随包发布的 skill 路径；`install` 装给 agent（`--project` / `--dir <path>` / `--link`） |
| `lsp` | stdio JSON-RPC 2.0：诊断 + 补全，给编辑器用 |

## 常用选项

前缀 `--components` / `--no-config` 对每条读取源码的命令都生效，其余按命令适用：

| 选项 | 适用 | 说明 |
| --- | --- | --- |
| `--components <path>` | 全部 | 加载组件插件，可重复；接受路径、glob、目录、包名 |
| `--no-config` | 全部 | 忽略 `designmockdown.config.*` |
| `--port <n>` | preview / workbench / playground | 端口（默认 5173 / 5879 / 5880） |
| `--no-open` | 同上 | 不自动打开浏览器 |
| `--json` | `check` | 机器可读诊断 |
| `--max-warnings <n>` | `check` | 警告达到阈值即失败（CI 用 `0`） |
| `--check` | `fmt` / `docs` | 只报告不写盘 |
| `-v` / `--version` | 全部 | 打印版本（读 `package.json`，不硬编码） |

## 给工具和 LLM 用的输出

`check --json` 把结果写成结构化诊断：每条带稳定的 `code`（`DM1002` 未知组件 / `DM3001` 取值不在枚举里…）、
`pos`（行 / 列）、`hint` 和 `page`，多页文件里也能指出是哪一页。

```bash
node src/cli.ts check examples/ --json | jq '.summary'
node src/cli.ts check examples/ --max-warnings 0        # CI：警告也算失败
node src/cli.ts schema --format=markdown > REFERENCE.md  # 与 docs/reference.md 逐字相同
```

退出码是门槛：`0` 通过、`1` 有错误（或超过 `--max-warnings`）、`2` 用法错误。

`schema` 里的每个示例都会在测试里真实 parse + 渲染一遍——示例过时了测试就红，
不会再出现「照着文档写出来是空白页」这种事。

## 错误长什么样

带行列和修复建议，而不是「有个错误」：

```
✗ unknown component "@buton"
  → did you mean "@button"?
```

完整错误码表见 [syntax.md](syntax.md)。

## 格式化只做安全的事

`fmt` 只动「解析器不读含义」的部分：属性块的逗号与等号两侧、行尾空格、连续空行、文件末尾换行。

**不动缩进、不动文本内容**——缩进对纯文本行是有意义的，重排会悄悄改设计；也确实不动注释，
因为它按行处理而不是按 AST 重印。

```bash
node src/cli.ts fmt examples/            # 写回
node src/cli.ts fmt examples/ --check    # CI：只报告
```

## 文档也是产物

两份清单由 `src/core/spec.ts` + 组件注册表生成：`docs/reference.md` 给人读，`skills/designmockdown/references/REFERENCE.md` 给 LLM 读。

```bash
node src/cli.ts docs            # 重新生成
node src/cli.ts docs --check    # CI：过期即失败
```

加组件、改刻度、加属性之后跑一次就行，不用手写清单——手写的清单一定会和实现走散。
