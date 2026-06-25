# Foundry mapping (Path B — standard Web Push with VAPID, no Firebase)

This folder shows how the local demo backend maps onto **Volt MX Foundry**
components. The browser side (the `public/` folder) is unchanged whether you run
the local Express server or real Foundry — it only talks to HTTP endpoints.

## Component mapping

| Local demo (`server.js`) | Foundry component | Notes |
|--------------------------|-------------------|-------|
| `GET /api/vapidPublicKey` | **Integration Service** (public) | Returns the VAPID **public** key to the Iris frontend |
| `POST /api/subscriptions` | **Object Service** `Subscription.create` (or `saveSubscription.js`) | Stores `endpoint`, `p256dh`, `auth`, `userId` |
| `DELETE /api/subscriptions` | **Object Service** `Subscription.delete` | Removes expired/unsubscribed records |
| `POST /api/notify` | **Node Function** `sendNotification.js` | Uses `web-push` to fan out |
| `vapid.json` | **Environment Variables / App Secrets** | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| `subscriptions.json` | **Object Service datasource** (DB table) | Real persistence |

## Foundry setup checklist

1. **VAPID keys** — generate once locally (`npm run keys`) and store the
   **private** key only in Foundry App Secrets. Never ship it to Iris.
2. **Object Service** — create a `Subscription` object with fields
   `userId, endpoint, p256dh, auth, createdAt`. This auto-generates the
   create/delete endpoints used by the frontend.
3. **Node Function** — create `sendNotification`, add `web-push` to its
   `package.json` dependencies, and paste `sendNotification.js`. Wire
   `getSubscriptions` / `deleteSubscriptions` to your Object Service.
4. **Identity** (optional) — protect the subscription endpoints and attach the
   logged-in `userId` so you can target individual users.
5. **CORS** — allow your Iris Web/PWA domain to call these services.
6. **HTTPS** — required end-to-end for Service Workers and Web Push.
7. **Publish** to your Dev/Test/Prod environment.

## Why no FCM/Firebase here

With VAPID you do **not** register a Firebase project or use FCM credentials.
`web-push` signs each message with your VAPID key and POSTs it to the
`endpoint` stored in the subscription. Chrome endpoints physically transit
Google's FCM servers, Safari's transit Apple, Firefox's transit Mozilla — but
that routing is transparent and requires zero configuration on your side.

> If you instead want Foundry **Engagement Services** (campaigns, segments,
> analytics), that is "Path A" and *does* require FCM/APNs gateway credentials,
> and its Web-channel support depends on your Volt MX version.
