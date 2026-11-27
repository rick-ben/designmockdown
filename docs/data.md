# 数据与状态

> 设计稿常常要「先写结构、后补数据」，所以任何求值失败都不会中断渲染——
> 只会保留原文并给一条警告。这一章讲怎么把数据接进来、怎么表达交互态。

---

## 1. 页面数据

front-matter 里的 `data` 是唯一接受缩进块的键，写一个 YAML 扁平子集：

```designmockdown
---
canvas: desktop
data:
  user:
    name: 林韵
    active: true
  metrics:
    - label: 日活
      value: 12847
  tags: [设计, 前端]
---
```

不支持锚点、多行标量、流式映射和带引号的键——遇到会报错，而不是静默忽略。

## 2. 插值

文本和属性值里写 `{表达式}`：

```designmockdown
@text 当前用户：{user.name}
@stat {label=m.label, value=m.value}
```

属性值有两种等价写法：`label={m.label}`（显式花括号）和 `label=m.label`（裸路径简写）。
整个值就是单个引用时保留原类型——`value={m.value}` 出来还是数字，组件的数值比较不会坏。

## 3. 表达式

手写递归下降求值，**不用 `new Function`**，保证确定性且无副作用：

| 类别 | 支持 |
| --- | --- |
| 路径 | `user.name` `user.tags[0]` `metrics[1].value` |
| 字面量 | 数字、`"字符串"`、`true` `false` `null` |
| 算术 | `+ - * /`，`+` 在任一侧是字符串时做拼接 |
| 比较 | `== != > < >= <=` |
| 逻辑 | `&&` `\|\|` `!`，短路，返回操作数（`missing \|\| "默认"` 能拿到兜底值） |
| 括号 | `(a + b) * c` |

## 4. `@if` 与 `@for`

```designmockdown
@if {user.active}
  @alert 账号已激活 {tone=success}

@for m in metrics
  @stat {label=m.label, value=m.value}
```

- `@if`：条件为假时**整棵子树丢弃**；条件无法求值时保留分支并警告；
- `@for`：每次迭代克隆子树，循环变量遮蔽外层作用域，`index` 免费可用（从 0 开始）；
- 集合可以是数组、`|` / `,` 分隔的字符串、或对象（取 values）；空数组渲染 nothing；
- 克隆出的 id 是 `${原id}-${变量名}-${序号}`，确定且唯一——id 是动画目标、事件绑定、测试选择器的锚点，碰撞就是正确性 bug；
- 循环可以写在插槽里，`slot=xxx` 的子元素由循环产出也能正确归集。

## 5. 交互状态 `@state`

```designmockdown
@button 提交 {primary}
  @state hover
    loading: true
  @state disabled
    disabled: true
```

- 覆写写在组件**下一级缩进**，会盖在基础属性上，所以调用方不用重复写 `primary`；
- 只有本组件自己声明的状态会被应用，别的组件不受影响；
- 状态名拼错不报错，但会给警告——否则你会以为导出成功了，其实导出的是基础稿；
- 导出指定状态：`node src/cli.ts export page.dm -o out.svg --state hover`；
- 预览 / 工作台里会多出一排状态按钮，点一下整页重渲染。

## 6. 入场动效 `@anim`

```designmockdown
@text 欢迎回来 {size=xxl, weight=700}
  @anim slide-up
    duration: 400ms
    delay: 100ms
```

- 可用名字：`fade-in` / `slide-up` / `slide-down` / `slide-left` / `slide-right` / `scale-in` / `pop-in`；
- 可覆写 `duration` / `delay` / `easing` / `fill`；
- **只在 DOM 和 React 后端生效**：SVG 是静态设计稿，不输出动画——要描述动效就写 `>` 批注；
- React 后端会把 `@keyframes` 单独导出成 `keyframesCss` 常量，把它丢进样式表即可；
- 一个组件只应用第一个 `@anim`：CSS 的 `animation` 简写一次只能跑一个。

## 7. 失败策略

| 情况 | 行为 |
| --- | --- |
| 变量不存在 / 表达式写错 | 保留原文 + `check` 警告，**不抛错** |
| `@if` 条件无法求值 | 保留分支 + 警告 |
| `@for` 集合无法求值或不是列表 | 渲染 nothing + 警告 |
| 除零 | 得到 `null`（渲染为空），不会出现 `Infinity` |

求值失败不中断渲染，是因为设计稿的常态就是「结构先到、数据后到」。
不想让警告混进 CI，就用 `check --max-warnings 0` 把门槛调紧。

表达式、失败策略的规范定义在 [syntax.md](syntax.md)；数据组件的属性见 [reference.md](reference.md#组件)。
