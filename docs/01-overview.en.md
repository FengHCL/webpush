# 1. Overview & How It Works

> Chinese version: [`01-overview.zh.md`](01-overview.zh.md)

## What this is

This project is a small **"Push-as-a-Service"** system. It lets *any* website
deliver browser push notifications to its visitors — **even when the website is
closed** — by adding a single `<script>` tag and one small file. It is a
miniature, self-hosted version of services like OneSignal or Firebase Cloud
Messaging, built only on open web standards (no Firebase account required).

## The problem it solves

A normal web page can only show messages while it is open. Web Push lets a
server wake up a tiny background script in the browser (a **Service Worker**) and
show a system notification at any time — while the tab is closed, while the
browser is minimized, even while the device is locked. The notification is shown
by the operating system, exactly like a native app notification.

## The three pieces

| Piece | Where it runs | Role |
|-------|---------------|------|
| **`push-sdk.js`** | In the visitor's browser, on the integrator's site | Asks permission, subscribes, sends the subscription to the API |
| **`push-sw.js`** | A Service Worker on the integrator's site | Receives the push and shows the notification (works when site is closed) |
| **API server (`server.js`)** | Your server (Render/Foundry/etc.) | Stores subscriptions and sends pushes |

## The end-to-end flow

**A. Subscribe (one time, per browser):**

```
Visitor clicks "Enable"            push-sdk.js
        │                              │
        ▼                              ▼
Browser asks permission  ──►  pushManager.subscribe(VAPID public key)
        │                              │
        ▼                              ▼
Browser returns a "subscription"  ──►  POST /api/subscriptions  ──►  stored on your server
(an endpoint URL + encryption keys)
```

**B. Send (any time later):**

```
Site owner's backend                Your API server                Push Service (Google/Apple/Mozilla)
        │                                │                                  │
        ▼                                ▼                                  ▼
POST /api/notify  ──────────►  web-push signs (VAPID) +  ──►  routes by endpoint  ──►  wakes the
(appId + message + apiKey)     encrypts + POSTs to endpoint                            Service Worker
                                                                                            │
                                                                                            ▼
                                                                              push-sw.js shows the
                                                                              notification (site closed!)
```

## The one hard rule you must understand

> **A Service Worker can only be registered from the SAME origin as the page.**

This is a browser security rule with no workaround. Consequences:

- The **`push-sdk.js`** script *can* be loaded cross-origin (a normal
  `<script src="https://your-service/push-sdk.js">` works fine).
- The **`push-sw.js`** Service Worker file **cannot** be loaded cross-origin. The
  integrating website must host it on **its own domain** (e.g.
  `https://their-site.com/push-sw.js`).

This is exactly how OneSignal works too: you add their script, but you also
upload their Service Worker file to your own site.

## What is VAPID?

VAPID is a pair of cryptographic keys (a **public** key and a **private** key)
that identifies your server to the browser push services. You generate them once.

- The **public** key is shipped to the browser and used when subscribing.
- The **private** key stays on your server and is used to sign each push.

With VAPID you do **not** need a Firebase project or any third-party account. The
browser's push service (Google's FCM for Chrome, Apple for Safari, Mozilla for
Firefox) is chosen automatically by the browser and is transparent to you.

## Browser & platform support

- **Desktop Chrome / Edge / Firefox, Android Chrome / Firefox**: fully supported.
- **macOS Safari 16+**: supported.
- **iOS / iPadOS 16.4+**: only after the user "Adds to Home Screen" (installs the
  site as a PWA). A normal Safari tab cannot receive Web Push.
- **Networks where Google FCM is blocked** (e.g. mainland China): Chrome/Android
  delivery may fail; treat Web Push as a best-effort channel there.
