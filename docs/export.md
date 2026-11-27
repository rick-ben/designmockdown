# 导出与后端

> 同一棵 `LayoutBox` 树有四个出口，取舍不同，不要互相「修齐」。
> 静态图要像素确定，代码要语义可读——两者只能各走各的。

---

## 四个后端

| 后端 | 命令 | 产物 | 用在哪 |
| --- | --- | --- | --- |
| SVG | `export a.dm -o a.svg` | 单个 `.svg`，绝对坐标 | 静态设计稿、交付图、版本管理 |
| HTML | `export a.dm -o a.html --html` | 页面 + 内联 SVG | 发给别人直接打开，像素与 SVG 一致 |
| DOM | `export a.dm -o a.html --dom` | 语义 flexbox HTML | 可在 devtools 里审查、可响应式、能复制进真实代码库 |
| React | `export a.dm -o A.tsx --react` | `.tsx` 模块 | 直接落进现有的 React 工程 |

```bash
node src/cli.ts export examples/login.dm -o out/login.svg
node src/cli.ts export examples/login.dm -o out/login.html --html
node src/cli.ts export examples/login.dm -o out/login.html --dom
node src/cli.ts export examples/login.dm -o out/Login.tsx --react
```

**DOM 和 React 都不追求和 SVG 像素一致**，这是既定决策：字体度量和换行规则不同，
强行复刻会让输出变得不可读。样式映射只有一处（`src/render/css.ts`），三个后端都走它，彼此不会漂移。

## 多页文件

一个多页 `.dm` 导出成一整个目录 + 索引，而不是一个文件里塞四张图：

```
out/app/
  app.index.ts        ← 索引（单页文件不产生它）
  app.page-1.tsx
  app.page-2.tsx
  …
```

- `--dom` / `--react`：目录 + `stem.index.ts`，`-o` 传文件名是用法错误；
- SVG：每页一个文件；
- `--html`：所有页并排在同一张画布上，`goto:` 可以真的点。

## 批量导出

```bash
node src/cli.ts build examples/ -o dist/            # 目录里每个 .dm 各导一份
node src/cli.ts build examples/ -o dist/ --react
node src/cli.ts build examples/ -o dist/ --png      # 栅格化，见下
```

坏文件不阻塞其他文件：其余照常导出，最后退出码为 1，并列出失败清单。

## PNG / PDF

```bash
node src/cli.ts export page.dm -o out.png --png
node src/cli.ts export page.dm -o out.pdf --pdf
```

`--png` / `--pdf` 不是第五个后端，而是 SVG 之后的**可选栅格化步骤**：把 SVG 写进临时文件，
再 shell 到 `rsvg-convert` / `resvg` / `inkscape` / `magick` / `cairosvg` 中的任意一个。

- 一个都没装时明确报错，并列出各平台的安装命令——不会静默产出空文件；
- 为什么不自带：Node 核心没有 SVG 栅格化器，自写就得自写**字体光栅化**才能显示中文，
  那会破掉「零运行时依赖」这条硬规则；
- SVG / HTML / DOM / React 四条路径不依赖任何外部工具，始终可用。

## 作为库使用

```ts
import { parse, resolve, renderSvg } from 'designmockdown'

const page = parse(source, 'login.dm')
const { theme, canvas } = resolve(page)
const svg = renderSvg(page, theme, canvas)
```

`resolve()` 返回的 `LayoutBox` 树是稳定的中间表示——换渲染后端（React、Vue、Canvas）不用改语言和布局。

要把这棵树交给外部工具，用 `pageToIr()` 序列化成普通 JSON（`designmockdown ir` 就是它）：

```ts
import { pageToIr, buildSchema, schemaExamples, formatSource, CODES } from 'designmockdown'

const ir = pageToIr(result.page, result.theme, result.canvas)  // 纯数据，无 AST
const schema = buildSchema()          // 组件 / 语法 / 指令 / 样式属性，全部带类型
const examples = schemaExamples()     // 每个示例都可执行，测试里跑过
const pretty = formatSource(source)   // 与 `designmockdown fmt` 同一实现
```

`schema` 是喂给 LLM 的接口：组件名、属性、类型、默认值、一个能跑的示例，
外加 `origin`（`builtin` / `plugin`）和 `backends`——LLM 不该假设一个注册来的组件在别处也存在。

## 交付前自查

导出后想确认「图没坏」，除了打开看一眼，还可以跑视觉审计：

```bash
node tools/audit-svg.ts dist/*.svg
```

它解析 SVG 树、累加 `translate` 得到每个元素的绝对坐标，然后报三类问题：越界、图标回退成黑块、文字重叠。
比「XML 能解析」强得多，比人眼看图弱——颜色和呼吸感它不懂，最终还是要你自己看一眼。

后端取舍的规范说明见 [syntax.md](syntax.md)；命令行参数见 [cli.md](cli.md)；
每个后端的组件属性与取值见 [reference.md](reference.md#属性)。
