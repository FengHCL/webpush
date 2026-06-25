# 2. 接入指南（把 Web Push 加到你的网站）

> 英文版本：[`02-integration.en.md`](02-integration.en.md)

本指南面向想把推送通知加到**自己网站**的开发者。

## 前置条件

- 你的网站通过 **HTTPS** 提供服务（Service Worker 的强制要求；`localhost` 是本地
  测试时的唯一例外）。
- 你已从服务运营方拿到一个 **`appId`**（发送时还需 **`apiKey`**）。测试时可用开放的
  `appId` `"demo"`。
- 你知道推送服务的基础 URL，例如 `https://webpush-c16k.onrender.com`。

## 第 1 步 — 加入 SDK 脚本标签

放进页面的 `<head>`：

```html
<script src="https://你的服务/push-sdk.js"
        data-app-id="你的-app-id"
        data-sw="/push-sw.js"></script>
```

- **`src`** 指向推送服务（跨域加载，没问题）。
- **`data-app-id`** 是分配给你的 app id。它为**你的**订阅者划分命名空间，使得发给你
  应用的推送只会到达你的用户。
- **`data-sw`** 是 Service Worker 在**你自己网站上**的路径（默认 `/push-sw.js`）。

SDK 会自动读取这些属性，并从脚本自身的 `src` 推断出 API 基础 URL，无需额外配置。

## 第 2 步 — 在你自己的网站托管 Service Worker

从服务下载 `push-sw.js`，放到你网站的**根目录**，使其可通过
`https://你的网站.com/push-sw.js` 访问。

该文件是通用的，无需修改。为什么必须放在你自己的域名下：Service Worker 只能控制
**同源**的页面，浏览器拒绝注册来自其它域名的 Service Worker。（如果你只能放在子目录
下，请用 HTTP 头 `Service-Worker-Allowed: /` 提供它，这样它仍能控制整个站点。）

## 第 3 步 — 在用户手势中触发订阅

浏览器只允许在用户操作（点击）响应中弹出权限请求。把它绑到按钮上：

```html
<button onclick="WebPush.subscribe()">开启通知</button>
```

或带反馈：

```html
<button id="enable">开启通知</button>
<script>
  document.getElementById('enable').addEventListener('click', function () {
    WebPush.subscribe()
      .then(function () { alert('通知已开启！'); })
      .catch(function (err) { alert('开启失败：' + err.message); });
  });
</script>
```

接入方要做的就这些。本文档其余部分解释两个客户端文件的实际工作原理。

---

## `push-sdk.js` 工作原理（逐步讲解）

SDK 暴露一个全局对象 `WebPush`。关键行为：

### 从脚本标签自动配置
文件加载时，通过 `document.currentScript` 读取 `data-app-id`、`data-sw`，以及 API
基础地址（来自脚本 `src` 的源）。你可以用 `WebPush.init({ ... })` 在运行时覆盖任意项。

### `WebPush.subscribe()` — 核心方法
它完成完整的订阅握手：

1. `Notification.requestPermission()` — 弹出浏览器权限请求。必须在点击处理函数中运行。
2. `navigator.serviceWorker.register(swPath)` — 注册你的同源 Service Worker 并等待
   其就绪。
3. 从 `GET /api/vapidPublicKey` 获取 **VAPID 公钥**（首次调用后缓存）。
4. `reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` —
   请求浏览器创建推送订阅。浏览器联系它自己的推送服务，返回一个**订阅对象**，其中
   包含一个 `endpoint` 地址和两个加密密钥（`p256dh`、`auth`）。
5. 把 `{ appId, subscription }` `POST` 到 `/api/subscriptions`，以便你的服务器之后能
   定向到这个浏览器。

`userVisibleOnly: true` 是浏览器的强制要求：每条推送都必须产生一个可见通知（防止
静默的后台追踪）。

### 其它方法
- `WebPush.getSubscription()` — 返回当前订阅或 `null`。
- `WebPush.unsubscribe()` — 在浏览器中取消订阅，并通知服务器删除记录
  （`DELETE /api/subscriptions`）。
- `WebPush.isSupported()` — 检测 `serviceWorker`、`PushManager`、`Notification`
  是否可用。务必先检查它，并在不支持的浏览器上优雅降级（例如隐藏按钮）。

---

## `push-sw.js` 工作原理（逐步讲解）

这是后台 Service Worker。它没有界面，独立于任何打开的页面运行。三个事件监听器：

### `install` / `activate`
`self.skipWaiting()` 和 `clients.claim()` 让新部署的 Service Worker 立即接管，而不必
等所有标签页关闭。

### `push` — 消息到达时触发（网站关闭也触发）
```js
self.addEventListener('push', function (event) {
  var data = event.data.json();          // 你服务器发来的内容
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon,
      tag: data.tag || ('push-' + Date.now()), // 唯一 => 每条独立弹横幅
      data: { url: data.url },           // 传给点击处理函数
    })
  );
});
```
`event.waitUntil(...)` 让 Service Worker 保持存活直到通知弹出。`tag` 控制分组：
**唯一**的 tag 让每条消息都弹自己的横幅；发送**相同**的 tag 则会有意地把重复消息合并
成一条。

### `notificationclick` — 用户点击通知时触发
如果已有打开的标签页就聚焦它，否则在你发送的 `url` 打开新窗口——相当于在正确的页面
上重新启动你已关闭的网站。

---

## 用户实际体验

1. 点击「开启通知」→ 看到浏览器权限请求 → 允许。
2. 之后可以关闭标签页（甚至整个浏览器，只要浏览器进程仍在后台运行）。
3. 当你的后端发送推送时，弹出系统通知。点击它会打开你的网站。
