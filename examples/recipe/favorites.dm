---
canvas: phone
theme: light
---

@page 我的收藏 · 食光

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
      @text 我的收藏 {size=xxl, weight=700}
      @text 12 道菜谱 · 3 个合集 {size=sm, color=text2}
    @icon-button {icon=sort-down, variant=ghost, rounded=full}

  // 分类切换
  @box {p='14 16 0'}
    @segmented {options=菜谱 12|合集 3, active=0, w=full, h=36}

  // 收藏网格
  @box {p='16 16 0'}
    @grid {cols=2, gap=12}
      @card {p=0, gap=0, rounded=lg, bg=bg, border=border, overflow=hidden, onclick=goto:detail}
        @stack {w=full, h=124}
          @image {src=./assets/shrimp.jpg, w=full, h=124, rounded=none}
          @box {w=28, h=28, bg=#FFFFFFD9, rounded=full, p=6, pin=top-right, offset=8}
            @icon {name=heart-fill, size=16, color=brand}
        @box {p='10 10 12', gap=4}
          @text 蒜香黄油虾 {size=md, weight=600}
          @text 收藏于 3 天前 {size=xs, color=text2}

      @card {p=0, gap=0, rounded=lg, bg=bg, border=border, overflow=hidden, onclick=goto:detail}
        @stack {w=full, h=124}
          @image {src=./assets/noodles.jpg, w=full, h=124, rounded=none}
          @box {w=28, h=28, bg=#FFFFFFD9, rounded=full, p=6, pin=top-right, offset=8}
            @icon {name=heart-fill, size=16, color=brand}
        @box {p='10 10 12', gap=4}
          @text 番茄鸡蛋面 {size=md, weight=600}
          @text 收藏于 1 周前 {size=xs, color=text2}

      @card {p=0, gap=0, rounded=lg, bg=bg, border=border, overflow=hidden, onclick=goto:detail}
        @stack {w=full, h=124}
          @image {src=./assets/cheesecake.jpg, w=full, h=124, rounded=none}
          @box {w=28, h=28, bg=#FFFFFFD9, rounded=full, p=6, pin=top-right, offset=8}
            @icon {name=heart-fill, size=16, color=brand}
        @box {p='10 10 12', gap=4}
          @text 抹茶巴斯克 {size=md, weight=600}
          @text 收藏于 2 周前 {size=xs, color=text2}

      @card {p=0, gap=0, rounded=lg, bg=bg, border=border, overflow=hidden, onclick=goto:detail}
        @stack {w=full, h=124}
          @image {src=./assets/chicken-pot.jpg, w=full, h=124, rounded=none}
          @box {w=28, h=28, bg=#FFFFFFD9, rounded=full, p=6, pin=top-right, offset=8}
            @icon {name=heart-fill, size=16, color=brand}
        @box {p='10 10 12', gap=4}
          @text 香菇滑鸡煲 {size=md, weight=600}
          @text 收藏于 1 个月前 {size=xs, color=text2}

  // 最近浏览
  @box {p='16 16 0', gap=10}
    @row {justify=between, align=center}
      @text 最近浏览 {size=lg, weight=700}
      @row {gap=2, align=center}
        @text 清空 {size=sm, color=text2}
        @icon {name=trash3, size=12, color=text3}
    @grid {cols=3, gap=10}
      @col {gap=6}
        @image {src=./assets/broccoli.jpg, w=full, h=82, rounded=md}
        @text 蒜蓉西兰花 {size=xs, color=text2}
      @col {gap=6}
        @image {src=./assets/tomato-beef.jpg, w=full, h=82, rounded=md}
        @text 番茄牛腩 {size=xs, color=text2}
      @col {gap=6}
        @image {src=./assets/chicken-pot.jpg, w=full, h=82, rounded=md}
        @text 香菇滑鸡煲 {size=xs, color=text2}

  @tabbar {items=首页|发现|收藏|我的, icons=house|compass|heart|person, active=2, pin=bottom, w=full, bg=bg, border=border}

  // 底部导航热区：tabbar 的 item 不支持 onclick，叠一层几乎透明的可点区域给原型用
  @grid {cols=4, w=full, h=56, pin=bottom-left, gap=0}
    @box {h=56, bg=#FFFFFF01, onclick=goto:index}
    @box {h=56, bg=#FFFFFF01, onclick=goto:discover}
    @box {h=56, bg=#FFFFFF01, onclick=goto:favorites}
    @box {h=56, bg=#FFFFFF01, onclick=goto:profile}
