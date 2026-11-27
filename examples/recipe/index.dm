---
canvas: phone
theme: light
---

@page 首页 · 食光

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

  // 状态栏
  @row {justify=between, align=center, p='10 20 0'}
    @text 9:41 {size=sm, weight=600}
    @row {gap=6, align=center}
      @icon {name=reception-4, size=12, color=text2}
      @icon {name=wifi, size=12, color=text2}
      @icon {name=battery-full, size=14, color=text2}

  // 顶栏
  @row {justify=between, align=center, p='10 16 0'}
    @col {gap=2}
      @text 早上好，小满 {size=sm, color=text2}
      @text 今天想做点什么？ {size=xl, weight=700}
    @row {gap=4, align=center}
      @icon-button {icon=bell, variant=ghost, rounded=full}
      @avatar 满 {w=36, h=36, size=sm}

  // 搜索
  @box {p='14 16 0'}
    @search {ph=试试「番茄牛腩」, h=42, w=full, bg=surface, rounded=md}

  // 分类入口
  @row {justify=between, p='18 16 0'}
    @col {gap=8, align=center}
      @icon-button {icon=lightning-charge-fill, w=54, h=54, rounded=full, variant=secondary}
      @text 快手菜 {size=xs, color=text2}
    @col {gap=8, align=center}
      @icon-button {icon=egg-fried, w=54, h=54, rounded=full, variant=secondary}
      @text 家常菜 {size=xs, color=text2}
    @col {gap=8, align=center}
      @icon-button {icon=cup-hot-fill, w=54, h=54, rounded=full, variant=secondary}
      @text 汤羹 {size=xs, color=text2}
    @col {gap=8, align=center}
      @icon-button {icon=cake2, w=54, h=54, rounded=full, variant=secondary}
      @text 烘焙 {size=xs, color=text2}

  // 今日推荐
  @box {p='18 16 0', gap=10}
    @row {justify=between, align=center}
      @text 今日推荐 {size=lg, weight=700}
      @row {gap=2, align=center}
        @text 换一换 {size=sm, color=text2}
        @icon {name=arrow-clockwise, size=12, color=text3}
    @stack {w=full, h=184, rounded=lg, overflow=hidden, onclick=goto:detail}
      @image {src=./assets/tomato-beef.jpg, w=full, h=184, rounded=none}
      @svg {w=full, h=184, color=none} <svg viewBox="0 0 343 184"><defs><linearGradient id="hero-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.5" stop-color="#1E1206" stop-opacity="0"/><stop offset="1" stop-color="#1E1206" stop-opacity="0.86"/></linearGradient></defs><rect x="0" y="0" width="343" height="184" fill="url(#hero-fade)"/></svg>
      @tag 本周最热 {tone=warning, w=62, pin=top-left, offset=12}
      @box {w=240, pin=bottom-left, offset=14, gap=4}
        @text 番茄牛腩 {size=xl, weight=700, color=white}
        @row {gap=6, align=center}
          @icon {name=star-fill, size=11, color=#FFC24A}
          @text 4.8 · 90 分钟 · 2 人份 {size=xs, color=#F6E4DA}

  // 大家都在做
  @box {p='18 16 0', gap=10}
    @row {justify=between, align=center}
      @text 大家都在做 {size=lg, weight=700}
      @row {gap=2, align=center}
        @text 全部 {size=sm, color=text2}
        @icon {name=chevron-right, size=12, color=text3}

    @card {p=10, gap=12, rounded=lg, bg=bg, border=border, onclick=goto:detail}
      @row {gap=12, align=center}
        @image {src=./assets/shrimp.jpg, w=72, h=72, rounded=md}
        @col {gap=6, flex=1}
          @text 蒜香黄油虾 {size=md, weight=600}
          @row {gap=6, align=center}
            @icon {name=stopwatch, size=12, color=text3}
            @text 20 分钟 · 简单 {size=xs, color=text2}
          @row {gap=6}
            @tag 高蛋白 {tone=success}
            @tag 一锅出 {tone=neutral}

    @card {p=10, gap=12, rounded=lg, bg=bg, border=border, onclick=goto:detail}
      @row {gap=12, align=center}
        @image {src=./assets/noodles.jpg, w=72, h=72, rounded=md}
        @col {gap=6, flex=1}
          @text 番茄鸡蛋面 {size=md, weight=600}
          @row {gap=6, align=center}
            @icon {name=stopwatch, size=12, color=text3}
            @text 15 分钟 · 简单 {size=xs, color=text2}
          @row {gap=6}
            @tag 早餐 {tone=neutral}
            @tag 快手 {tone=neutral}

  @tabbar {items=首页|发现|收藏|我的, icons=house|compass|heart|person, active=0, pin=bottom, w=full, bg=bg, border=border}

  // 底部导航热区：tabbar 的 item 不支持 onclick，叠一层几乎透明的可点区域给原型用
  @grid {cols=4, w=full, h=56, pin=bottom-left, gap=0}
    @box {h=56, bg=#FFFFFF01, onclick=goto:index}
    @box {h=56, bg=#FFFFFF01, onclick=goto:discover}
    @box {h=56, bg=#FFFFFF01, onclick=goto:favorites}
    @box {h=56, bg=#FFFFFF01, onclick=goto:profile}
