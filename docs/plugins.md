# 组件插件

> `@define` 用语言自己组合现有组件；要在语言里加一种**全新的绘制能力**，就注册一个组件。
> 插件写一次，`@rating` 就从校验、布局、渲染、调色板到 `schema` 全部认得——语法一点不变。

---

## 一个最小的插件

```ts
// plugins/rating.ts
import type { ComponentPlugin } from 'designmockdown'

export default {
  name: 'rating',                          // 之后写 @rating
  defaults: { value: 4, max: 5 },
  intrinsic: (attrs, style) => ({ width: Number(attrs.max ?? 5) * 14, height: style.lineHeight }),
  render: (box, ctx) => '…svg…',           // SVG 后端：静态设计稿
  dom: (box, ctx) => '<span …></span>',    // 可选：语义 HTML
  react: (box, ctx) => '<span …></span>',  // 可选：JSX
  group: '扩展组件',                        // 调色板分区（不写就用这个默认值）
  doc: '五角星评分',
} satisfies ComponentPlugin
```

只写 `render` 也能用：`schema` 会标出 `backends: ["svg"]`，另外两个后端退回普通盒子。

## 加载

两种方式，可以叠加：

```bash
node src/cli.ts check app.dm --components ./plugins/rating.ts          # 相对路径
node src/cli.ts workbench app.dm --components 'plugins/*.ts'           # glob
node src/cli.ts check app.dm --components designmockdown-plugin-rating # 包名
```

```ts
// designmockdown.config.ts —— 从 cwd 向上找，遇 .git 停
export default { components: ['./plugins/rating.ts'] }
```

- `--components` 与配置文件**取并集**，同一个文件列两次只加载一次；`--no-config` 跳过配置文件；
- 插件在**任何一条命令解析源码之前**加载，所以 `check` / `export` / `preview` / `workbench` / `lsp`
  对「有哪些组件」的判断永远一致——否则编辑器会在完全正确的源码上画满红波浪线。

## 三条约定

- **重名**：不能和内置组件重名；要替换得写 `registerComponent(def, { override: true })`，
  `unregisterComponent` 会还原内置定义；
- **`extends`** 在**注册时**拍平：注册完成后再改基类，不会影响已注册的子类；
- **`api`** 大于当前 `PLUGIN_API` 直接拒绝，不做半吊子兼容。插件抛错会被包成
  `plugin "@x" failed in render(): …`，自递归渲染会被拦住而不是爆栈。

## 在代码里直接用

库使用者（不当 CLI 用）可以直接调注册接口：

```ts
import { registerComponent, withComponents } from 'designmockdown'

registerComponent(rating)                                   // 进程级
withComponents([rating], () => parse(source, 'a.dm'))       // 只在这段调用里有效
```

## 参考实现

`examples/plugins/rating/` 是一个完整可运行的插件，顺带示范了怎么发布：
`designmockdown-plugin-*` 命名 + `peerDependencies` + `api` 版本。

本仓库根目录的 `designmockdown.config.ts` 就加载了它，所以 `check examples` 本身就在跑这条路。

## 和另外两条扩展路径的关系

| 路径 | 能力 | 代价 |
| --- | --- | --- |
| `@define` | 组合现有组件（见 [language.md](language.md)） | 零代码，但画不出新形状 |
| 插件 | 新的绘制能力，三个后端各自输出 | 要写 TS，要在配置里登记 |
| 逃生舱（`style=` / `@svg`） | 一次性表达某个形状 | 不能复用，不进调色板 |

组件的完整清单与属性见 [reference.md](reference.md#组件)；插件注册进来的组件只出现在
`schema` 里（`origin: "plugin"`），不进生成的参考文档——那份文档描述的是语言本身。
