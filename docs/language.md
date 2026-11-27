# 语言

> DesignMockdown 把「页面里有什么」写成文本，把「长什么样」交给渲染器。
> 这一章讲语言本身：行、缩进、属性、插槽、多页。属性和组件的完整清单见 [reference.md](reference.md)。

---

## 1. 一行一个组件

```designmockdown
@button 提交 {variant=primary, size=lg}
```

`@名字` + 行内内容 + `{属性块}`。三段都可以省，属性块也可以在内容前面：

```designmockdown
@divider
@page 登录页 {canvas=phone}
@button {primary} 提交
```

不写宽高也好看——每个组件都声明了固有尺寸，`@button` 40 高、`@input` 44 高、`@avatar` 40 见方。
所以「先写结构、再看样子」是可行的。

## 2. 缩进就是父子关系

```designmockdown
@card 用户信息
  @text 林韵 {weight=600}
  @text 设计师 {size=sm, color=text2}
```

和 Markdown 列表一样，缩进一级就是子节点。**只用空格**——Tab 会直接报错，因为不同编辑器宽度不同，
混用会让「看着对齐、其实多一级」这种错误永久潜伏。

## 3. 分组用 `@section`

```designmockdown
@section 登录表单

@box {gap=16}
  …
```

`@section` 只做页内分组标记：自带模块间距，不占布局高度、不产生新页面。
页面用 `@page`，`#` 是注释——两者不要混。

## 4. 属性块

```designmockdown
@button 提交 {primary, w=full}     ← 裸词是布尔开关
@text 说明 {size=sm, color=text2}  ← key=value
@text 说明 {style="padding:4px"}   ← 值里有特殊字符时加引号
```

- 裸词（`{primary}` `{checked}`）等价于给组件一个标志；
- 短名和长名等价：`w` 就是 `width`，`bg` 就是 `background`，完整对照表在 [reference.md](reference.md#长名等价)；
- 值里含逗号要加引号（`data="1,2,3"`）——否则会被当成两个属性；
- 属性名和取值都不是自由文本：写错枚举值会给警告，未知组件会报错并给出编辑距离建议。

## 5. 插槽

```designmockdown
@input 手机号 {ph=请输入手机号, icon=phone}
  @button 获取验证码 {slot=append, size=sm, variant=secondary}
```

子节点带上 `slot=名字` 就进父组件的插槽，由父组件自己摆放——输入框右侧按钮、导航栏左右图标、
弹窗页脚都是这么做的。没有 `slot` 的子节点按普通流式布局排列。

## 6. 多页原型

一个 `.dm` 就是一个原型，`@page` 开新的一页，页面之间用 `onclick=goto:页面名` 连起来：

```designmockdown
@page 首页 {x=0, y=0}
@button 查看详情 {primary, onclick=goto:详情}

@page 详情 {x=460, y=0, canvas=phone}
@button 返回 {ghost, onclick=goto:首页}
```

规则：

- `@page` 必须顶格写，名字即跳转目标，全文件唯一；
- front-matter 和文件级 `@theme` / `@define` 写在第一页之前，对每一页生效；
- 画布和预览会把每一页并排画出来，`goto:` 画成箭头——所以「页面在哪」是有意义的，`x` / `y` 控制它；
- 预览 / 演示模式下点热区真的会翻页，`←` 后退、`Esc` 退出。

页面属性和 front-matter 键的完整取值见 [reference.md](reference.md#页面与文档)。

## 7. 批注、表格、注释

```designmockdown
> 这里要考虑空状态            ← 黄色便签，设计意图和图放一起
| 设计稿 | 作者 | 状态 |       ← 连续的 | 行自动成表
| 登录页改版 | 林韵 | 已发布 |
// 行注释
# 也可以这样写注释（行首）
```

批注是一等公民：它跟着页面渲染出来，评审时不用另开一份说明。

## 8. 用 `@define` 造新组件

```designmockdown
@define feature-card
  @card {p=16, gap=8}
    @text {{title}} {weight=600}
    @text {{desc}} {size=sm, color=text2}

@page 首页
@feature-card {title=毫秒级, desc=千行文档也能实时出图}
```

- 占位符写 `{{名字}}`（双花括号）——单花括号是属性块，`{名字}` 必须继续当标志用；
- 定义块本身不渲染，只是模板；实例展开成普通节点，所以布局、导出、选中全都照旧；
- 自引用或互相引用会直接报错（`expands into itself`），不会爆栈；
- 定义只在本文件内有效，不会污染同进程的其他文件。

要一种**全新的绘制能力**（不是组合现有组件），看 [plugins.md](plugins.md)。

## 9. 写错了会怎样

解析器给的是「能照着修」的错误，不是「有个错误」：

```
✗ login.dm [登录页]: unknown component "@buton" (line 12)
  → did you mean "@button"?

✗ login.dm: tab indentation is not allowed, use spaces (line 3)
  → run your editor's "convert indentation to spaces"
```

错误带行号，`--json` 里还有列号：每条诊断都有稳定的 `code`、`pos`、`hint` 和 `page`。
完整错误码表在 [syntax.md](syntax.md)。
