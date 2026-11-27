# designmockdown-plugin-rating

五角星评分组件 —— 组件注册表的最小可用示例，也是发布一个 DesignMockdown 插件的最小包。

```
designmockdown check example.dm --components designmockdown-plugin-rating
```

```designmockdown
@page 评价
@rating {value=4, max=5, size=20}
```

## 三个后端

| 后端 | 用的是什么 | 结果 |
| --- | --- | --- |
| `render` | 十个 `polygon` 拼成五角星 | 静态设计稿，逐像素确定 |
| `dom` | `<span>` + `★` 字符 | 可选中、可朗读、可改样式 |
| `react` | 同上，JSX 写法 | 直接嵌进既有代码库 |

只写 `render` 也能用：`schema` 会把组件标成 `backends: ["svg"]`，另外两个后端退回普通盒子。

## 属性

| 属性 | 默认 | 说明 |
| --- | --- | --- |
| `value` | `4` | 点亮几颗，超过 `max` 时按 `max` 算 |
| `max` | `5` | 一共几颗 |
| `space` | `2` | 星星间距 |
| `size` | 主题正文字号 | **全局**字号属性：星星跟着字号缩放，不要另起一个 `size` |

> `size` 是样式属性（字号），不是组件私有属性。想改星星大小就写 `size=20`，它会被
> `resolveStyle` 收进 `fontSize`，组件从盒子的 `style.fontSize` 读——这条和内置组件一致，
> 也是踩过的坑（见 AGENTS.md 坑 9）。

## 写一个自己的插件

```ts
import type { ComponentPlugin } from 'designmockdown'

export default {
  name: 'my-component',       // 必填，`@my-component` 就是它
  api: 1,                     // 契约版本，留空按 1 算
  extends: 'button',          // 可选：先继承一个已有组件的字段
  defaults: { tone: 'info' }, // 默认属性
  intrinsic: (attrs, style) => ({ width: 120, height: 32 }),
  render: (box, ctx) => `…svg…`,
  dom: (box, ctx) => `…html…`,   // 可选
  react: (box, ctx) => `…jsx…`,  // 可选
  group: '扩展组件',            // 调色板分区
  doc: '一句话说明',
} satisfies ComponentPlugin
```

注册名不能和内置组件重名，除非显式传 `{ override: true }`：

```ts
import { registerComponent } from 'designmockdown'
registerComponent({ ...myCard }, { override: true })
```

## 发布约定

- 包名用 `designmockdown-plugin-*`
- `peerDependencies` 里声明 `designmockdown`，不要把它打进产物
- 只依赖 Node 原生模块；插件是给别人装的，多一个依赖就多一次冲突
