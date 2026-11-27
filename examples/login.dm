---
canvas: phone
theme: light
---

@page 登录页
@section 品牌区

@box {p=64 24 0, align=center, gap=8}
  @avatar {w=64, h=64, bg=brand, color=white}
  @text 欢迎回来 {size=xl, weight=700}
  @text 登录以继续使用设计工作台 {size=md, color=text2}
@section 登录表单

@box {gap=16}
  @input {ph=请输入手机号, icon=phone}
    @button 获取验证码 {slot=append, size=sm, variant=secondary}

  @input {ph=请输入 6 位验证码, icon=lock}

  @row {justify=between}
    @checkbox 记住我 {checked}
    @text 忘记密码？ {size=sm, color=brand}

  @button 登 录 {h=48, size=lg, w=full, disabled}

  @row {justify=center, gap=8}
    @text 还没有账号？ {size=sm, color=text2}
    @text 立即注册 {size=sm, color=brand, weight=600}
@section 其他方式

@box {gap=16}
  @divider 其他登录方式
  @row {justify=center, gap=24}
    @icon-button {icon=wechat, variant=ghost, w=44, h=44}
    @icon-button {icon=phone, variant=ghost, w=44, h=44}
    @icon-button {icon=envelope, variant=ghost, w=44, h=44}

> 登录按钮在表单校验通过前保持禁用态
@section 底部

@box {p=24, align=center}
  @text 登录即代表同意《服务协议》与《隐私政策》 {size=sm, color=text3, text-align=center}
