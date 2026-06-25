# 1. 概述与工作原理

> 英文版本：[`01-overview.en.md`](01-overview.en.md)

## 这是什么

本项目是一个小型的 **「推送即服务」（Push-as-a-Service）** 系统。它让**任意**网站
只需加入一段 `<script>` 标签和一个小文件，就能向访客发送浏览器推送通知——
**即使网站已经关闭**也能收到。它相当于一个自托管的迷你版 OneSignal / Firebase
Cloud Messaging，完全基于开放的 Web 标准构建（无需 Firebase 账号）。

## 它解决什么问题

普通网页只能在打开时显示消息。Web Push 则允许服务器**唤醒浏览器里一个微小的后台
脚本**（即 **Service Worker**），在任意时刻弹出系统通知——标签页关闭时、浏览器最小化
时、甚至设备锁屏时都可以。通知由操作系统弹出，和原生 App 的通知完全一样。

## 三个组成部分

| 部分 | 运行位置 | 作用 |
|------|----------|------|
| **`push-sdk.js`** | 访客浏览器中，接入方的网站上 | 请求权限、订阅、把订阅信息发给 API |
| **`push-sw.js`** | 接入方网站上的 Service Worker | 接收推送并弹出通知（网站关闭时也能工作） |
| **API 服务器（`server.js`）** | 你的服务器（Render/Foundry 等） | 存储订阅、发送推送 |

## 端到端流程

**A. 订阅（每个浏览器一次性操作）：**

```
访客点击「开启通知」                push-sdk.js
        │                              │
        ▼                              ▼
浏览器请求权限  ──►  pushManager.subscribe(VAPID 公钥)
        │                              │
        ▼                              ▼
浏览器返回一个「订阅对象」 ──►  POST /api/subscriptions  ──►  存到你的服务器
（一个 endpoint 地址 + 加密密钥）
```

**B. 发送（之后任意时刻）：**

```
站点主的后端                      你的 API 服务器                 推送服务（Google/Apple/Mozilla）
        │                              │                                  │
        ▼                              ▼                                  ▼
POST /api/notify  ──────────►  web-push 用 VAPID 签名 +  ──►  按 endpoint 路由  ──►  唤醒
（appId + 消息 + apiKey）        加密 + POST 到 endpoint                            Service Worker
                                                                                        │
                                                                                        ▼
                                                                          push-sw.js 弹出通知
                                                                          （网站是关着的！）
```

## 你必须理解的一条硬性规则

> **Service Worker 只能从与页面相同的源（origin）注册。**

这是浏览器的安全规则，无法绕过。由此带来：

- **`push-sdk.js`** 脚本**可以**跨域加载（正常的
  `<script src="https://你的服务/push-sdk.js">` 没问题）。
- **`push-sw.js`** 这个 Service Worker 文件**不能**跨域加载。接入网站必须把它托管
  在**自己的域名**下（例如 `https://他们的网站.com/push-sw.js`）。

OneSignal 也正是这么做的：你加它的脚本，同时还要把它的 Service Worker 文件上传到
你自己的网站。

## VAPID 是什么

VAPID 是一对加密密钥（一个**公钥**、一个**私钥**），用来向浏览器推送服务证明你的
服务器身份。你只需生成一次。

- **公钥**发送到浏览器，订阅时使用。
- **私钥**留在服务器上，用于给每条推送签名。

用了 VAPID 就**不需要** Firebase 项目或任何第三方账号。浏览器的推送服务
（Chrome 用 Google FCM、Safari 用 Apple、Firefox 用 Mozilla）由浏览器自动选择，
对你完全透明。

## 浏览器与平台支持

- **桌面 Chrome / Edge / Firefox、安卓 Chrome / Firefox**：完全支持。
- **macOS Safari 16+**：支持。
- **iOS / iPadOS 16.4+**：仅在用户「添加到主屏幕」（把网站装成 PWA）后才支持。
  普通 Safari 标签页无法接收 Web Push。
- **Google FCM 被屏蔽的网络**（如中国大陆）：Chrome/安卓投递可能失败；在这些地区
  应把 Web Push 视为「尽力而为」的渠道。
