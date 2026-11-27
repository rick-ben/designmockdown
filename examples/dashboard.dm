---
width: 1440
height: 1060
theme: light
---

@page 数据看板
@section 顶栏

@navbar 设计工作台
  @search {slot=left, w=220}
  @icon-button {slot=right, icon=bell}
  @avatar {slot=right, w=32, h=32}
@section 核心指标

@grid {cols=4, gap=16}
  @stat 今日活跃 {value=12847, delta=+12.4%}
  @stat 新增设计 {value=326, delta=+8.1%}
  @stat 组件调用 {value=58.2k, delta=-2.3%}
  @stat 平均耗时 {value=4.2min, delta=-18.6%}
@section 趋势

@row {gap=16}
  @card 近 30 天活跃趋势 {p=20, gap=16, flex=2}
    @chart-line {w=full, h=200, data=120,132,128,150,168,160,182,195,188,210,225,240,232,258,270,265,288,300,295,320,335,330,352,368,375,390,405,420,438, labels=1日|5日|10日|15日|20日|25日|30日}

  @card 渠道占比 {p=20, gap=16, flex=1}
    @row {gap=20, align=center}
      @chart-pie {w=140, h=140, data=42,28,18,12, labels=自然流量|广告|社交|其他}
      @col {gap=10, flex=1}
        @row {justify=between, gap=8}
          @tag 自然流量 {tone=brand}
          @text 42% {size=sm, weight=600}
        @row {justify=between, gap=8}
          @tag 广告投放 {tone=success}
          @text 28% {size=sm, weight=600}
        @row {justify=between, gap=8}
          @tag 社交媒体 {tone=warning}
          @text 18% {size=sm, weight=600}
        @row {justify=between, gap=8}
          @tag 其他 {tone=neutral}
          @text 12% {size=sm, weight=600}
@section 明细

@card 最近设计 {p=0, gap=0}
  @table
    | 设计稿 | 作者 | 状态 | 更新时间 |
    | 登录页改版 | 林韵 | 已发布 | 11-18 09:12 |
    | 支付流程 | 陈默 | 评审中 | 11-17 21:40 |
    | 个人中心 | 苏晴 | 草稿 | 11-17 16:05 |
    | 消息中心 | 林韵 | 已发布 | 11-16 11:22 |
@section 侧边说明

@row {gap=16, align=start}
  @col {gap=12, flex=1}
    @text 迭代进度 {size=lg, weight=600}
    @progress {value=72}
    @text 设计规范已完成 72%，剩余组件文档待补 {size=sm, color=text2}

  @col {gap=12, flex=1}
    @text 最近动态 {size=lg, weight=600}
    @timeline {items=发布登录页改版|评审支付流程|创建个人中心, time=今天 09:12|昨天 21:40|昨天 16:05}

> 指标卡支持点击下钻到明细报表（L2 交互）
