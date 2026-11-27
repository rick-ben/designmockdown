---
canvas: phone
theme: light
title: 咖啡商城 · 原型
---

@page 首页 {x=0, y=0}
@section 顶部

@box {p=64 24 24, gap=6}
  @text 发现好物 {size=xl, weight=700}
  @text 今天想找点什么？ {size=sm, color=text2}
@section 推荐

@card 今日精选 {p=20, gap=12}
  @text 手冲咖啡套装 {size=lg, weight=600}
  @text ¥ 268 {size=md, color=brand}
  @button 查看详情 {primary, w=full, onclick=goto:详情}
@section 底部导航

@row {justify=between, p=24}
  @text 首页 {color=brand, weight=600}
  @text 我的 {color=text2, onclick=goto:我的}

@page 详情 {x=460, y=0}
@section 商品

@box {p=64 24 24, gap=10}
  @text 手冲咖啡套装 {size=xl, weight=700}
  @text ¥ 268 {size=lg, color=brand}
  @text 手工陶瓷滤杯，单杯萃取，附 20 张滤纸。 {size=sm, color=text2}
@section 操作

@box {gap=12}
  @button 立即购买 {primary, w=full, onclick=goto:订单}
  @button 返回 {ghost, w=full, onclick=goto:首页}

@page 我的 {x=920, y=0}
@section 账户

@box {p=64 24 24, align=center, gap=8}
  @avatar {w=72, h=72, bg=brand, color=white}
  @text 林小满 {size=lg, weight=600}
  @text 会员 · 已加入 128 天 {size=sm, color=text2}
@section 订单

@row {justify=between, p=24}
  @text 我的订单 {weight=600}
  @button 查看 {size=sm, variant=secondary, onclick=goto:订单}

@row {justify=between, p=24}
  @text 设置 {color=text2}
  @text 退出登录 {color=danger}

@page 订单 {x=1380, y=0}
@section 完成

@box {p=64 32 24, align=center, gap=10}
  @text 订单已提交 {size=xl, weight=700}
  @text 预计 3 天后送达 {size=sm, color=text2}
@section 继续

@box {gap=12}
  @button 继续逛逛 {primary, w=full, onclick=goto:首页}
  @button 查看订单 {ghost, w=full, onclick=goto:我的}

@section 消费统计

// 表格是数据，图表引用它：改这里的数字，柱子跟着变
@table {id=spend}
  | 月份 | 咖啡 | 甜点 |
  | 一月 | 12 | 4 |
  | 二月 | 18 | 7 |
  | 三月 | 15 | 6 |

@chart-bar {from=#spend, h=150}
