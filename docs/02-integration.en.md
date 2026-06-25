# 2. Integration Guide (add Web Push to your website)

> Chinese version: [`02-integration.zh.md`](02-integration.zh.md)

This guide is for a developer who wants to add push notifications to **their own
website** using this service.

## Prerequisites

- Your site is served over **HTTPS** (required by Service Workers; `localhost` is
  the only exception, for local testing).
- You have an **`appId`** (and, for sending, an **`apiKey`**) issued by the
  service operator. For testing you can use the open `appId` `"demo"`.
- You know the base URL of the push service, e.g.
  `https://webpush-c16k.onrender.com`.

## Step 1 — Add the SDK script tag

Put this in your page's `<head>`:

```html
<script src="https://YOUR-SERVICE/push-sdk.js"
        data-app-id="your-app-id"
        data-sw="/push-sw.js"></script>
```

- **`src`** points at the push service (loaded cross-origin — that's fine).
- **`data-app-id`** is your assigned app id. It namespaces *your* subscribers, so
  a push for your app only reaches your users.
- **`data-sw`** is the path to the Service Worker **on your own site** (default
  `/push-sw.js`).

The SDK automatically reads these attributes and infers the API base URL from the
script's own `src`, so no further configuration is needed.

## Step 2 — Host the Service Worker on your own site

Download `push-sw.js` from the service and place it at the **root** of your site
so it is reachable at `https://your-site.com/push-sw.js`.

This file is generic and needs no editing. Why it must be on your own domain: a
Service Worker can only control pages on the **same origin**, and browsers refuse
to register one from a different domain. (If you can only host it under a
subfolder, serve it with the HTTP header `Service-Worker-Allowed: /` so it can
still control the whole site.)

## Step 3 — Subscribe on a user gesture

Browsers only allow the permission prompt in response to a user action (a click).
Wire it to a button:

```html
<button onclick="WebPush.subscribe()">Enable notifications</button>
```

Or with feedback:

```html
<button id="enable">Enable notifications</button>
<script>
  document.getElementById('enable').addEventListener('click', function () {
    WebPush.subscribe()
      .then(function () { alert('Notifications enabled!'); })
      .catch(function (err) { alert('Could not enable: ' + err.message); });
  });
</script>
```

That is everything an integrator must do. The rest of this document explains how
the two client files actually work.

---

## How `push-sdk.js` works (walkthrough)

The SDK exposes a global object `WebPush`. Key behaviors:

### Auto-configuration from the script tag
When the file loads, it reads `document.currentScript` to pick up `data-app-id`,
`data-sw`, and the API base (from the script's `src` origin). You can override
any of these at runtime with `WebPush.init({ ... })`.

### `WebPush.subscribe()` — the core method
It performs the full subscription handshake:

1. `Notification.requestPermission()` — shows the browser's permission prompt.
   Must run inside a click handler.
2. `navigator.serviceWorker.register(swPath)` — registers your same-origin
   Service Worker and waits until it is ready.
3. It fetches the **VAPID public key** from `GET /api/vapidPublicKey` (cached
   after the first call).
4. `reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` —
   asks the browser to create a push subscription. The browser contacts its own
   push service and returns a **subscription object** containing an `endpoint`
   URL and two encryption keys (`p256dh`, `auth`).
5. It `POST`s `{ appId, subscription }` to `/api/subscriptions` so your server can
   later target this browser.

`userVisibleOnly: true` is required by browsers: every push must result in a
visible notification (this prevents silent background tracking).

### Other methods
- `WebPush.getSubscription()` — returns the current subscription or `null`.
- `WebPush.unsubscribe()` — unsubscribes in the browser and tells the server to
  delete the record (`DELETE /api/subscriptions`).
- `WebPush.isSupported()` — feature-detects `serviceWorker`, `PushManager`, and
  `Notification`. Always check this and fall back gracefully (e.g. hide the
  button) on unsupported browsers.

---

## How `push-sw.js` works (walkthrough)

This is the background Service Worker. It has no UI and runs independently of any
open page. Three event listeners:

### `install` / `activate`
`self.skipWaiting()` and `clients.claim()` make a freshly deployed Service Worker
take control immediately instead of waiting for all tabs to close.

### `push` — fires when a message arrives (even with the site closed)
```js
self.addEventListener('push', function (event) {
  var data = event.data.json();          // payload your server sent
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon,
      tag: data.tag || ('push-' + Date.now()), // unique => each pops its own banner
      data: { url: data.url },           // carried to the click handler
    })
  );
});
```
`event.waitUntil(...)` keeps the Service Worker alive until the notification is
shown. The `tag` controls grouping: a **unique** tag makes every message pop its
own banner; sending the **same** tag intentionally collapses repeats into one.

### `notificationclick` — fires when the user clicks the notification
It focuses an already-open tab if one exists, otherwise opens a new window at the
`url` you sent — effectively re-launching your closed site on the right page.

---

## What the user experiences

1. Clicks "Enable notifications" → sees the browser permission prompt → allows.
2. Can now close the tab (or the whole browser, as long as the browser process
   keeps running in the background).
3. When your backend sends a push, a system notification appears. Clicking it
   opens your site.
