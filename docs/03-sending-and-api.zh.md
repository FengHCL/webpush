# 3. 发送通知与 API 参考

> 英文版本：[`03-sending-and-api.en.md`](03-sending-and-api.en.md)

## 如何发送推送（服务器对服务器）

你从**自己的后端**发送推送，而不是从浏览器。向服务的 `/api/notify` 端点发起 HTTP
`POST`，带上你应用的 API key：

```bash
curl -X POST https://你的服务/api/notify \
  -H 'Content-Type: application/json' \
  -H 'x-api-key: 你的_APP_API_KEY' \
  -d '{
        "appId": "你的-app-id",
        "title": "Acme Blog",
        "body":  "有新文章发布了！",
        "url":   "https://你的网站.com/post/1"
      }'
```

只有属于该 `appId` 的订阅会被定向。服务器用 VAPID 给消息签名、加密，并投递到每个
订阅者的推送服务。

### 为什么不从浏览器发送？
API key 拥有向你**所有**订阅者推送的权力。如果把它放进前端 JavaScript，任何人都能
读到并骚扰你的用户。务必从可信后端发送（你的服务器、定时任务、Webhook 处理器等）。

> 例外：内置的 `demo` app 是开放的（无需 key），**仅供本地测试**。生产环境绝不要用
> `demo`。

### 示例：从 Node 后端发送
```js
await fetch('https://你的服务/api/notify', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.PUSH_API_KEY },
  body: JSON.stringify({
    appId: '你的-app-id',
    title: 'Acme Blog',
    body: '有新文章发布了！',
    url: 'https://你的网站.com/post/1',
  }),
});
```

## API 参考

基础 URL = 已部署的服务，例如 `https://webpush-c16k.onrender.com`。

### `GET /api/vapidPublicKey`
返回共享的 VAPID 公钥。由 SDK 自动调用。
- **鉴权**：无。
- **响应**：`{ "publicKey": "BOpxfuzW..." }`

### `POST /api/subscriptions`
存储浏览器订阅。由 SDK 自动调用。
- **鉴权**：无（公开；CORS 开放）。
- **请求体**：`{ "appId": "你的-app-id", "subscription": { endpoint, keys: { p256dh, auth } } }`
  （也接受原始 PushSubscription，此时 `appId` 默认为 `"demo"`）。
- **响应**：`201 { "ok": true }`，未知 `appId` 返回 `404`。

### `DELETE /api/subscriptions`
删除一个订阅。由 `WebPush.unsubscribe()` 调用。
- **鉴权**：无。
- **请求体**：`{ "endpoint": "https://..." }`
- **响应**：`{ "ok": true }`

### `POST /api/notify`
向某个应用的所有订阅者发送通知。
- **鉴权**：请求头 `x-api-key: <应用 apiKey>`（或 `Authorization: Bearer <apiKey>`）。
  开放的 `demo` app 不需要。
- **请求体**：
  | 字段 | 必填 | 说明 |
  |------|------|------|
  | `appId` | 是 | 定向到哪个应用的订阅者 |
  | `title` | 是 | 通知标题 |
  | `body` | 是 | 通知正文 |
  | `url` | 否 | 点击后跳转地址（默认 `/`） |
  | `icon` / `badge` | 否 | 图片 URL |
  | `tag` | 否 | 相同 tag 合并消息；省略则各自独立弹横幅 |
- **响应**：`{ "ok": true, "sent": N, "removed": M, "total": T }`
  （`removed` = 被自动清理的失效订阅）。
- **错误**：非 demo 应用缺少/错误的 API key 时返回 `401`。

## 多租户运营（面向服务运营方）

每个网站是一个**租户**，由 `appId` 标识，并有自己的 `apiKey`。用环境变量 `PUSH_APPS`
配置——一个 `appId → apiKey` 的 JSON 映射：

```
PUSH_APPS={"acme":"ACME_SECRET_KEY","globex":"GLOBEX_SECRET_KEY"}
```

- 订阅是公开的（浏览器必须能调用）。
- 发送需要匹配的 `apiKey`，因此一个租户永远无法向另一个租户的用户推送。
- 内置的 `demo` app 始终存在且开放（无 key），供测试用。要锁定它，就在 `PUSH_APPS`
  中加入 `"demo":"某个key"`。

### VAPID 密钥
所有租户共用一对 VAPID 密钥。生成一次并设为环境变量：

```bash
npm run keys     # 打印 { publicKey, privateKey }
```
```
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@example.com
```
私钥必须留在服务器上。公钥可以公开，通过 `/api/vapidPublicKey` 提供。

## 故障排查

| 现象 | 可能原因 | 解决 |
|------|----------|------|
| notify 返回 `401 unauthorized` | 该 `appId` 的 `x-api-key` 错误/缺失 | 发送正确的 key；检查 `PUSH_APPS` |
| subscribe 返回 `404 unknown appId` | `appId` 未注册 | 在 `PUSH_APPS` 中添加 |
| 无横幅，但通知中心有消息 | 重复使用相同 `tag` | 省略 `tag` 或发送唯一的 |
| 页面开着也什么都没有 | 系统通知被禁用 | 在系统通知设置里允许该浏览器 |
| 开着正常、关闭后失败 | 浏览器被完全退出，或系统权限关闭 | 保持浏览器运行；检查系统设置 |
| `/push-sw.js` 404 | Service Worker 没放在站点根 | 把 `push-sw.js` 放到接入方的根目录 |
| 重新部署后订阅丢失 | 临时文件系统 | 用数据库替代 `subscriptions.json` |

## 生产加固清单

- 用真正的数据库（或 Foundry Object Service）替代 `subscriptions.json`。
- 把 CORS 从 `*` 收紧为按 `appId` 的接入方来源白名单。
- 给 `/api/subscriptions` 加限流以防滥用。
- 为每个租户轮换 `apiKey`；绝不在前端代码中暴露。
- `VAPID_PRIVATE_KEY` 只保存在服务器密钥中。
