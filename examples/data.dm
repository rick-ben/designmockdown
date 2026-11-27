---
width: 1440
height: 1600
theme: light
data:
  user:
    name: 林韵
    role: 设计工程师
    active: true
    plan: pro
  metrics:
    - label: 日活跃用户
      value: 12847
      delta: 12.4
    - label: 新增注册
      value: 342
      delta: -3.1
    - label: 付费转化
      value: 4.8
      delta: 0.6
    - label: 平均时长
      value: 26
      delta: 8.2
  tags:
    - 设计令牌
    - 组件库
    - 布局引擎
    - SVG 渲染
    - 数据绑定
    - 控制流
  quickTags:
    - 设计令牌
    - 组件库
    - 布局引擎
  notices:
    - tone: success
      text: 部署成功，版本 v1.2.0 已上线
    - tone: warning
      text: 有 2 个组件待评审
    - tone: danger
      text: 昨日接口错误率上升 0.4%
---

@page 数据与控制流

这一页专门核对 L2 接通的能力：`data:` 数据块、`{}` 插值、`@if` 条件渲染、`@for` 循环渲染。
@section 用户与插值

@box {p=24, gap=8, bg=surface, rounded=lg}
  @text 当前用户：{user.name}（{user.role}） {size=lg, weight=600}
  @text 套餐：{user.plan} · 状态：{user.active} {size=sm, color=text2}
  @text 缺失字段会保留原文并给出警告：{user.nope} {size=sm, color=text3}
@section 条件渲染

@row {gap=12, align=center}
  @if {user.active}
    @alert 账号已激活 {tone=success}
  @if {user.plan == "pro"}
    @tag 专业版 {tone=brand}
  @if {user.age}
    @text 有年龄字段 {size=sm, color=text2}
  @if {user.age > 100}
    @text 这段不该出现 {size=sm, color=text2}
@section 循环渲染

@grid {cols=4, gap=16}
  @for m in metrics
    @stat {label=m.label, value=m.value, delta=m.delta}

@box {p=24, gap=12}
  @text 标签云 {size=lg, weight=600}
  @row {wrap, gap=8, align=start}
    @for t in tags
      @tag {t}

@box {p=24, gap=12}
  @text 编号列表（index 由循环免费提供） {size=lg, weight=600}
  @col {gap=8}
    @for t in tags
      @row {gap=8, align=center}
        @text {index} {size=sm, color=text2, w=20}
        @text {t}
@section 嵌套循环

@box {p=24, gap=12}
  @text 嵌套 @for：外层取指标，内层取标签 {size=lg, weight=600}
  @col {gap=8}
    @for m in metrics
      @row {gap=8, align=center}
        @text {m.label} {weight=600, w=120}
        @for t in tags
          @tag {t} {tone=neutral}
@section 循环进插槽

@form {gap=14, w=560}
  @input {label=搜索, ph=输入关键词, w=full}
    @for t in quickTags
      @button {slot=append, size=sm, variant=secondary} {t}
  @button 提交 {w=full, h=44}
@section 提示条循环

@col {gap=12}
  @for n in notices
    @alert {n.text} {tone=n.tone}

> 数据写在前置元数据的 data: 块里，支持嵌套对象、列表、字符串、数字、布尔与 null。
> 求值失败（变量不存在、表达式写错）不会中断渲染，而是保留原文并在 check 输出里给出警告。
