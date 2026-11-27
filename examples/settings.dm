---
width: 375
height: 1360
theme: light
---

@page 设置
@section 顶栏

@navbar 设置
  @icon-button {slot=left, icon=chevron-left, variant=ghost}
@section 账号

@card {p=0, gap=0}
  @row {gap=16, p=20, align=center}
    @avatar {w=56, h=56, bg=brand, color=white}
    @col {gap=4, flex=1}
      @text 林韵 {size=lg, weight=600}
      @text lin.yun@design.dev {size=sm, color=text2}
    @tag Pro {tone=brand}

  @divider {m=0}

  @row {justify=between, p=16 20, align=center}
    @col {gap=2}
      @text 编辑资料
      @text 头像、昵称、个人简介 {size=sm, color=text3}
    @icon {name=chevron-right, size=20, color=text3}

  @divider {m=0}

  @row {justify=between, p=16 20, align=center}
    @text 账号与安全
    @icon {name=chevron-right, size=20, color=text3}
@section 外观

@card {p=20, gap=20}
  @text 主题模式 {size=sm, weight=600, color=text2}
  @row {gap=24}
    @radio 浅色 {checked}
    @radio 深色
    @radio 跟随系统

  @divider {m=0}

  @col {gap=8}
    @text 界面语言 {size=sm, weight=600, color=text2}
    @select 简体中文 {w=full}

  @divider {m=0}

  @col {gap=10}
    @row {justify=between}
      @text 正文字号 {size=sm, weight=600, color=text2}
      @text 14 px {size=sm, color=text2}
    @slider {value=50}
@section 通知

@card {p=0, gap=0}
  @row {justify=between, p=16 20, align=center}
    @col {gap=2}
      @text 推送通知
      @text 接收设计评审与评论提醒 {size=sm, color=text3}
    @switch {on}

  @divider {m=0}

  @row {justify=between, p=16 20, align=center}
    @col {gap=2}
      @text 邮件摘要
      @text 每周一发送上周动态汇总 {size=sm, color=text3}
    @switch

  @divider {m=0}

  @row {justify=between, p=16 20, align=center}
    @text 声音提醒
    @switch {on}
@section 存储

@card {p=20, gap=12}
  @row {justify=between}
    @text 本地缓存 {size=sm, color=text2}
    @text 128 MB {size=sm, weight=600}
  @progress {value=64}
  @text 清理缓存可释放约 82 MB 空间 {size=sm, color=text3}
@section 关于

@card {p=0, gap=0}
  @row {justify=between, p=16 20, align=center}
    @text 当前版本
    @text 1.0.0 {size=sm, color=text2}

  @divider {m=0}

  @row {justify=between, p=16 20, align=center}
    @text 用户协议
    @icon {name=chevron-right, size=20, color=text3}

  @divider {m=0}

  @row {justify=between, p=16 20, align=center}
    @text 隐私政策
    @icon {name=chevron-right, size=20, color=text3}

@button 退出登录 {w=full, h=48, variant=danger}

> 退出登录前需二次确认（M2 交互）
