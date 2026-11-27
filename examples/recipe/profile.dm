---
canvas: phone
theme: light
---

@page 我的 · 食光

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

  // 个人信息
  @row {p='16 16 0', gap=16, align=center}
    @avatar 满 {w=64, h=64, size=xl}
    @col {gap=4, flex=1}
      @text 林小满 {size=xl, weight=700}
      @text 连续下厨 12 天 · 已解锁 28 道菜 {size=sm, color=text2}
    @icon-button {icon=pencil, variant=ghost, w=34, h=34, rounded=full}

  // 数据概览
  @box {p='16 16 0'}
    @card {p='14 16', rounded=lg, bg=surface, border=surface, gap=0}
      @grid {cols=3, gap=0}
        @col {gap=2, align=center}
          @text 12 {size=lg, weight=700}
          @text 收藏 {size=xs, color=text2}
        @col {gap=2, align=center}
          @text 8 {size=lg, weight=700}
          @text 作品 {size=xs, color=text2}
        @col {gap=2, align=center}
          @text 6 {size=lg, weight=700}
          @text 关注 {size=xs, color=text2}

  // 本周小结
  @box {p='14 16 0'}
    @card {p=14, gap=10, rounded=lg, bg=bg, border=border}
      @row {justify=between, align=center}
        @text 本周下厨 4 次 {size=md, weight=600}
        @text 比上周多 1 次 {size=xs, color=success-strong}
      @progress {value=67, h=6, rounded=full, w=full, color=brand}
      @text 再下厨 2 次就能拿到「周厨神」徽章 {size=xs, color=text2}

  // 常用功能
  @box {p='16 16 0'}
    @card {p='0 14', rounded=lg, bg=bg, border=border, gap=0}
      @row {justify=between, align=center, p='10 0', onclick=goto:favorites}
        @row {gap=12, align=center}
          @box {w=34, h=34, bg=brand-soft, rounded=md, p=7}
            @icon {name=bookmark-heart, size=20, color=brand}
          @text 我的收藏 {size=md}
        @icon {name=chevron-right, size=14, color=text3}
      @divider {m=0}
      @row {justify=between, align=center, p='10 0'}
        @row {gap=12, align=center}
          @box {w=34, h=34, bg=warning-soft, rounded=md, p=7}
            @icon {name=cart3, size=20, color=warning}
          @text 购物清单 {size=md}
        @row {gap=6, align=center}
          @badge 5 {size=xs}
          @icon {name=chevron-right, size=14, color=text3}
      @divider {m=0}
      @row {justify=between, align=center, p='10 0'}
        @row {gap=12, align=center}
          @box {w=34, h=34, bg=success-soft, rounded=md, p=7}
            @icon {name=clock-history, size=20, color=success}
          @text 烹饪记录 {size=md}
        @icon {name=chevron-right, size=14, color=text3}

  // 设置
  @box {p='12 16 0'}
    @card {p='0 14', rounded=lg, bg=bg, border=border, gap=0}
      @row {justify=between, align=center, p='10 0'}
        @row {gap=12, align=center}
          @box {w=34, h=34, bg=surface-2, rounded=md, p=7}
            @icon {name=chat-dots, size=20, color=text2}
          @text 消息通知 {size=md}
        @icon {name=chevron-right, size=14, color=text3}
      @divider {m=0}
      @row {justify=between, align=center, p='10 0'}
        @row {gap=12, align=center}
          @box {w=34, h=34, bg=surface-2, rounded=md, p=7}
            @icon {name=gear, size=20, color=text2}
          @text 设置 {size=md}
        @icon {name=chevron-right, size=14, color=text3}

  // 邀请
  @box {p='14 16 0'}
    @card {p='12 14', rounded=lg, bg=brand-soft, border=brand-soft, gap=0, onclick=goto:index}
      @row {justify=between, align=center, gap=10}
        @col {gap=3, flex=1}
          @text 邀请朋友一起下厨 {size=md, weight=600}
          @text 双方各得 7 天会员 {size=xs, color=text2}
        @button 去邀请 {size=sm, h=30}

  // 页脚
  @box {p='18 16 0'}
    @text 食光 v2.4.0 · 好好吃饭 {size=xs, color=text3, text-align=center}

  @tabbar {items=首页|发现|收藏|我的, icons=house|compass|heart|person, active=3, pin=bottom, w=full, bg=bg, border=border}

  // 底部导航热区：tabbar 的 item 不支持 onclick，叠一层几乎透明的可点区域给原型用
  @grid {cols=4, w=full, h=56, pin=bottom-left, gap=0}
    @box {h=56, bg=#FFFFFF01, onclick=goto:index}
    @box {h=56, bg=#FFFFFF01, onclick=goto:discover}
    @box {h=56, bg=#FFFFFF01, onclick=goto:favorites}
    @box {h=56, bg=#FFFFFF01, onclick=goto:profile}
