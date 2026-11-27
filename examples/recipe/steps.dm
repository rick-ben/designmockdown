---
canvas: phone
theme: light
---

@page 烹饪步骤 · 食光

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
  @row {justify=between, align=center, p='8 16 0'}
    @icon-button {icon=chevron-down, variant=ghost, rounded=full, onclick=back}
    @col {gap=2, align=center}
      @text 番茄牛腩 {size=md, weight=600}
      @text 第 2 步 / 共 6 步 {size=xs, color=text2}
    @icon-button {icon=three-dots, variant=ghost, rounded=full}

  // 进度
  @box {p='14 16 0'}
    @progress {value=34, h=6, rounded=full, w=full, color=brand}

  // 步骤图
  @box {p='16 16 0'}
    @stack {w=full, h=228, rounded=lg, overflow=hidden}
      @image {src=./assets/tomato-beef.jpg, w=full, h=228, rounded=none}
      @tag 2 / 6 {tone=neutral, w=44, pin=top-left, offset=12}

  // 步骤文案
  @box {p='18 16 0', gap=8}
    @text 煸炒出香 {size=xl, weight=700}
    @text 热锅冷油，下姜片、蒜末和洋葱丁，中小火煸到边缘微焦、香味起来，大约 2 分钟。番茄块这时一起下锅，炒到出红汤再加水。 {size=md, color=text2, line=24}

  // 小贴士
  @box {p='14 16 0'}
    @alert 洋葱别用大火，焦得太快会发苦 {tone=warning, size=sm}

  // 计时器
  @box {p='12 16 0'}
    @card {p='10 14', rounded=lg, bg=surface, border=surface, gap=0}
      @row {gap=10, align=center}
        @icon {name=stopwatch, size=20, color=brand}
        @col {gap=2, flex=1}
          @text 计时 2 分 00 秒 {size=md, weight=600}
          @text 煸炒那一步用得上 {size=xs, color=text2}
        @button 开始 {size=sm, variant=secondary, h=32}

  // 这一步用到的
  @box {p='12 16 0', gap=8}
    @text 这一步用到的 {size=sm, color=text2}
    @row {gap=8}
      @tag 姜蒜 适量
      @tag 洋葱 半个
      @tag 番茄 3 个

  // 底部导航
  @box {w=full, pin=bottom-left, p='10 16 14', bg=bg, bw=1, border=border}
    @row {gap=12}
      @button 上一步 {variant=secondary, flex=1, h=46, onclick=goto:detail}
      @button 下一步 {flex=1, h=46}
