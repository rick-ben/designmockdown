---
canvas: phone
theme: light
---

@page 菜谱详情 · 食光

@theme
  brand: #F0602A
  brand-strong: #D24A18
  brand-soft: #FFEDE3
  bg: #FFFFFF
  surface: #FDF6F1
  surface-2: #F5E9E1
  text: #241A17
  text2: #6F615B
  text3: #9E908A
  placeholder: #A79890
  border: #F2E7E0
  border-2: #E2D4CB
  success: #2F9E6A
  success-strong: #1E7A50
  success-soft: #E9F7F0
  warning: #D98324
  warning-soft: #FDF1E0
  radius: 12
  radius-sm: 8
  radius-lg: 18

@box {w=full, h=812, p=0}

  // 头图 + 悬浮按钮
  @stack {w=full, h=210, overflow=hidden}
    @image {src=./assets/tomato-beef.jpg, w=full, h=210, rounded=none}
    @box {w=36, h=36, bg=#00000059, rounded=full, p=8, pin=top-left, offset=14, onclick=back}
      @icon {name=chevron-left, size=20, color=white}
    @box {w=36, h=36, bg=#00000059, rounded=full, p=8, pin=top-right, offset=14}
      @icon {name=heart, size=20, color=white}
    @tag 本周最热 {tone=warning, w=62, pin=bottom-left, offset=14}

  // 标题与简介
  @box {p='14 16 0', gap=8}
    @text 番茄牛腩 {size=xxl, weight=700}
    @text 酸甜浓郁，牛腩炖到软烂脱骨，汤汁拌饭能吃两碗。 {size=sm, color=text2, line=20}
    @row {gap=8, align=center}
      @icon {name=star-fill, size=12, color=#F5A524}
      @text 4.8 {size=sm, weight=600}
      @text 1,286 人做过 {size=xs, color=text2}
      @text 收藏 892 {size=xs, color=text2}
    @row {gap=8}
      @tag 家常菜 {tone=brand}
      @tag 下饭神器
      @tag 慢炖

  // 关键信息
  @box {p='14 16 0'}
    @card {p='12 16', rounded=lg, bg=surface, border=surface, gap=0}
      @grid {cols=3, gap=0}
        @col {gap=2, align=center}
          @text 90 分钟 {size=md, weight=600}
          @text 时长 {size=xs, color=text2}
        @col {gap=2, align=center}
          @text 中等 {size=md, weight=600}
          @text 难度 {size=xs, color=text2}
        @col {gap=2, align=center}
          @text 2 人份 {size=md, weight=600}
          @text 份量 {size=xs, color=text2}

  // 食材
  @box {p='18 16 0', gap=10}
    @row {justify=between, align=center}
      @text 食材清单 {size=lg, weight=700}
      @text 2 人份 {size=sm, color=text2}
    @card {p='2 14', rounded=lg, bg=bg, border=border, gap=0}
      @row {justify=between, align=center, p='8 0'}
        @text 牛腩 {size=md}
        @text 500 g {size=sm, color=text2}
      @divider {m=0}
      @row {justify=between, align=center, p='8 0'}
        @text 番茄 {size=md}
        @text 3 个 {size=sm, color=text2}
      @divider {m=0}
      @row {justify=between, align=center, p='8 0'}
        @text 洋葱 {size=md}
        @text 半个 {size=sm, color=text2}
      @divider {m=0}
      @row {justify=between, align=center, p='8 0'}
        @text 姜、蒜、冰糖 {size=md}
        @text 适量 {size=sm, color=text2}

  // 步骤预览
  @box {p='14 16 0'}
    @card {p='10 12', rounded=lg, bg=bg, border=border, gap=0, onclick=goto:steps}
      @row {gap=12, align=center}
        @image {src=./assets/tomato-beef.jpg, w=52, h=52, rounded=md}
        @col {gap=4, flex=1}
          @text 1. 牛腩切块，冷水下锅焯水 {size=md, weight=600}
          @text 共 6 步 · 约 90 分钟 {size=xs, color=text2}
        @icon {name=chevron-right, size=14, color=text3}

  // 底部操作栏
  @box {w=full, pin=bottom-left, p='10 16 14', bg=bg, bw=1, border=border}
    @row {gap=12, align=center}
      @icon-button {icon=bookmark, variant=ghost, w=46, h=46}
      @button 开始烹饪 {flex=1, h=46, size=lg, icon=play-fill, onclick=goto:steps}
