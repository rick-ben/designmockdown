---
canvas: phone
theme: light
---

@page 发现 · 食光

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
      @text 发现 {size=xxl, weight=700}
      @text 3,218 道菜谱等你开火 {size=sm, color=text2}
    @icon-button {icon=sliders, variant=ghost, rounded=full}

  // 搜索
  @box {p='14 16 0'}
    @search {ph=搜索菜谱、食材或作者, h=42, w=full, bg=surface, rounded=lg}

  // 频道
  @box {p='14 16 0'}
    @segmented {options=推荐|分类|榜单, active=0, w=full, h=36}

  // 筛选标签
  @row {gap=8, p='16 16 0'}
    @tag 全部 {tone=brand}
    @tag 快手菜
    @tag 减脂
    @tag 甜品
    @tag 汤羹

  // 菜谱网格
  @box {p='16 16 0'}
    @grid {cols=2, gap=12}
      @card {p=0, gap=0, rounded=lg, bg=bg, border=border, overflow=hidden, onclick=goto:detail}
        @image {src=./assets/broccoli.jpg, w=full, h=112, rounded=none}
        @box {p='10 10 12', gap=5}
          @text 蒜蓉西兰花 {size=md, weight=600}
          @row {gap=5, align=center}
            @icon {name=star-fill, size=10, color=#F5A524}
            @text 4.7 · 10 分钟 {size=xs, color=text2}

      @card {p=0, gap=0, rounded=lg, bg=bg, border=border, overflow=hidden, onclick=goto:detail}
        @image {src=./assets/cheesecake.jpg, w=full, h=112, rounded=none}
        @box {p='10 10 12', gap=5}
          @text 抹茶巴斯克 {size=md, weight=600}
          @row {gap=5, align=center}
            @icon {name=star-fill, size=10, color=#F5A524}
            @text 4.9 · 60 分钟 {size=xs, color=text2}

      @card {p=0, gap=0, rounded=lg, bg=bg, border=border, overflow=hidden, onclick=goto:detail}
        @image {src=./assets/chicken-pot.jpg, w=full, h=112, rounded=none}
        @box {p='10 10 12', gap=5}
          @text 香菇滑鸡煲 {size=md, weight=600}
          @row {gap=5, align=center}
            @icon {name=star-fill, size=10, color=#F5A524}
            @text 4.8 · 35 分钟 {size=xs, color=text2}

      @card {p=0, gap=0, rounded=lg, bg=bg, border=border, overflow=hidden, onclick=goto:detail}
        @image {src=./assets/shrimp.jpg, w=full, h=112, rounded=none}
        @box {p='10 10 12', gap=5}
          @text 蒜香黄油虾 {size=md, weight=600}
          @row {gap=5, align=center}
            @icon {name=star-fill, size=10, color=#F5A524}
            @text 4.6 · 20 分钟 {size=xs, color=text2}

  // 编辑推荐
  @box {p='16 16 0'}
    @card {p='14 16', gap=12, rounded=lg, bg=brand-soft, border=brand-soft, onclick=goto:detail}
      @row {gap=12, align=center}
        @box {w=38, h=38, bg=bg, rounded=md, p=9}
          @icon {name=fire, size=20, color=brand}
        @col {gap=3, flex=1}
          @text 本周主题：一锅出 {size=md, weight=600}
          @text 12 道菜谱，洗一个锅就够 {size=xs, color=text2}
        @icon {name=chevron-right, size=14, color=brand}

  @tabbar {items=首页|发现|收藏|我的, icons=house|compass|heart|person, active=1, pin=bottom, w=full, bg=bg, border=border}

  // 底部导航热区：tabbar 的 item 不支持 onclick，叠一层几乎透明的可点区域给原型用
  @grid {cols=4, w=full, h=56, pin=bottom-left, gap=0}
    @box {h=56, bg=#FFFFFF01, onclick=goto:index}
    @box {h=56, bg=#FFFFFF01, onclick=goto:discover}
    @box {h=56, bg=#FFFFFF01, onclick=goto:favorites}
    @box {h=56, bg=#FFFFFF01, onclick=goto:profile}
