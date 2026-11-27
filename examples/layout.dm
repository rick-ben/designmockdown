---
width: 1440
height: 1720
theme: light
---

@page 布局与逃生舱
@section 绝对定位与层叠

@box {p=24, gap=16, bg=surface, rounded=lg, h=260}
  @text 浮层徽标 {size=lg, weight=600}
  @text position=abs 的元素不占流式高度，z 决定谁在上面 {size=sm, color=text2}
  @badge 3 {position=abs, x=24, y=24, z=2}
  @tag NEW {position=abs, x=64, y=24, tone=brand, z=1}
  @fab {position=abs, x=520, y=170, icon=plus-lg}
@section 换行与跨列

@box {w=280}
  @row {wrap, gap=12, align=start}
    @tag 设计令牌 {tone=brand}
    @tag 组件库 {tone=success}
    @tag 布局引擎 {tone=warning}
    @tag SVG 渲染 {tone=info}
    @tag 数据绑定 {tone=neutral}
    @tag 控制流 {tone=danger}
    @tag 自举组件 {tone=brand}
    @tag 状态机 {tone=success}

@grid {cols=3, gap=16}
  @card 跨两格 {p=16, gap=8, span=2}
    @text 宽卡片 {size=lg, weight=600}
    @text col=span 2 占两个单元格 {size=sm, color=text2}
  @card 单格 {p=16, gap=8}
    @text 窄卡片 {size=lg, weight=600}
    @text 默认占一格 {size=sm, color=text2}
  @card 单格 {p=16, gap=8}
    @text 再一格 {size=lg, weight=600}
    @text 末行不足会自动补齐 {size=sm, color=text2}
@section style= 逃生舱

@box {style="padding:24px;background:brand-soft;border-radius:16px"}
  @text 任意盒模型与颜色 {size=lg, weight=600, color=brand}
  @text 支持 padding / margin / background / border-radius / font-size / color，其余静默跳过 {size=sm, color=text2}
@section 新组件

@row {gap=16, align=start}
  @scroll {h=140, w=220}
    @text 第一项
    @text 第二项
    @text 第三项
    @text 第四项
    @text 第五项

  @stack {w=200, h=140}
    @card {p=12, gap=4} 底层
    @card {p=12, gap=4, bg=brand-soft, x=16, y=16} 上层

  @col {gap=12, flex=1}
    @tabs {items=概览|详情|设置, active=1}
    @accordion {items=常见问题|更新日志, open=0}

@form {gap=14, w=320}
  @input {label=手机号, ph=请输入 11 位手机号, icon=phone}
  @input {label=验证码, ph=请输入 6 位验证码, icon=shield}
    @button 获取 {slot=append, size=sm, variant=secondary}
  @button 提交 {w=full, h=44}

@row {gap=12, align=center}
  @alert 保存成功 {tone=success}
    @icon-button {slot=close, icon=x, w=24, h=24}
  @alert 网络异常 {tone=danger}
  @loading 加载中
@section 侧栏与主区

@sidebar {panel=220, h=220}
  @text 导航 {size=sm, weight=600, color=text2}
  @text 概览
  @text 组件
  @text 布局
  @box {slot=main, p=24, gap=12}
    @text 主内容区 {size=lg, weight=600}
    @text slot=main 的子元素填满面板右侧的剩余宽度 {size=sm, color=text2}
    @row {gap=8}
      @button 主要操作 {primary}
      @button 次要 {variant=secondary}
@section 原生矢量

@row {gap=24, align=center}
  @svg {w=64, h=64, color=brand} <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L2 22h20L12 2z"/></svg>
  @svg {w=48, h=48, color=success} <svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.2l-3.5-3.6L4 14.2 9 19 20 8l-1.4-1.4z"/></svg>
  @text @svg 直接内联矢量，按 viewBox 等比缩放 {size=sm, color=text2}

> 这一页专门核对 M1 收尾接通的死属性：abs / wrap / span / order / overflow / style=
