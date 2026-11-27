// Example document for the rating plugin.
//   designmockdown preview examples/plugins/rating/example.dm
// The repo root has a designmockdown.config.ts that loads the plugin, so no --components needed.
---
canvas: phone
theme: light
title: 评分组件示例
---

@page 评价

@section 商品评价

@card {p=16, gap=12}
  @text 冷萃咖啡 {size=lg, weight=600}
  @rating {value=4, size=20}
  @text 4.0 / 5 · 128 条评价 {size=sm, color=text2}
  @divider
  @row {justify=between, align=center}
    @text 综合评分 {size=sm, color=text2}
    @rating {value=3, max=5, size=14}

@section 不同尺寸

@col {gap=10, p=16}
  @rating {value=5, size=28}
  @rating {value=3, size=20}
  @rating {value=1, size=14}
  @rating {value=0, max=5, size=14}
