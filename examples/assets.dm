---
canvas: desktop
theme: light
bg: ./assets/cover.png
---

@page 图片资源
@section 本地图片路径

@row {gap=16, align=start}
  @image {src=./assets/cover.png, w=320, h=180, rounded=lg}

  @col {gap=12, flex=1}
    @text 直接写相对路径 {size=lg, weight=600}
    @text 路径相对 .dm 文件所在目录解析，读文件后转成 base64 内联，导出的 SVG 自包含、可移植。 {size=sm, color=text2}
    @row {gap=12, align=center}
      @image {src=./assets/avatar.png, w=48, h=48, rounded=full}
      @col {gap=2}
        @text 林韵 {weight=600}
        @text 产品设计师 {size=sm, color=text2}
@section 图标也能用图片

@row {gap=24, align=center}
  @icon {src=./assets/logo.svg, size=32, color=brand}
  @icon {src=./assets/logo.svg, size=32, color=success}
  @icon {src=./assets/logo.svg, size=32, color=danger}
  @text SVG 图标会内联，可以跟着 color 走 {size=sm, color=text2}
@section 背景图

@row {gap=16}
  @box {w=200, h=110, rounded=lg, bg=./assets/cover.png}
  @box {w=200, h=110, rounded=lg, bg=./assets/cover.png, bw=2, border=brand}
  @box {w=200, h=110, rounded=full, bg=./assets/avatar.png}
@section 远程图片

@row {gap=16, align=center}
  @image {src=https://icons.getbootstrap.com/assets/img/icons-hero.png, w=240, h=90, rounded=md}
  @text http(s) 链接原样透传，不下载 {size=sm, color=text2}
@section 内置图标（bootstrap-icons）

@row {gap=16}
  @icon {name=bell, size=24}
  @icon {name=search, size=24}
  @icon {name=person-circle, size=24, color=brand}
  @icon {name=graph-up-arrow, size=24, color=success}
  @icon {name=trash, size=24, color=danger}
  @icon {name=gear, size=24, color=text2}

> 图标名就是 bootstrap-icons 的文件名，2078 个可用
