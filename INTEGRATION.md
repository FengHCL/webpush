# Push-as-a-Service — integrate Web Push into any website

Turn this project into a shared push service: other websites add **one script
tag**, host **one small file**, and can send notifications via your **API** —
even when their site is closed.

It works like OneSignal at a small scale. The two moving parts:

1. **`push-sdk.js`** — loaded cross-origin from your service (a `<script src>`).
2. **`push-sw.js`** — the Service Worker, which the site MUST host on its **own
   origin** (a Service Worker cannot be loaded cross-origin — hard browser rule).

```
Other website (acme.com)                Your service (Render/Foundry)
┌───────────────────────────┐           ┌──────────────────────────┐
│ <script src=.../push-sdk.js>│ ───────> │ /push-sdk.js (served)     │
│ /push-sw.js  (hosted by them)│         │ GET  /api/vapidPublicKey  │
│ WebPush.subscribe()         │ ───────> │ POST /api/subscriptions   │  (public)
└───────────────────────────┘           │ POST /api/notify (apiKey) │  (auth)
   site owner's backend  ───────────────>│                           │
                                         └──────────────────────────┘
```

---

## For the website that wants notifications (the integrator)

### Step 1 — Add the script tag
```html
<script src="https://YOUR-SERVICE/push-sdk.js"
        data-app-id="acme"
        data-sw="/push-sw.js"></script>
```
- `data-app-id`: the app id you were assigned (namespaces their audience).
- `data-sw`: path to the Service Worker on THEIR site (default `/push-sw.js`).

### Step 2 — Host the Service Worker on their own site
Copy `push-sw.js` (from your service) to the **root** of their site so it is
reachable at `https://acme.com/push-sw.js`. This is mandatory (same-origin rule).
If they can only host it under a subpath, serve it with header
`Service-Worker-Allowed: /`.

### Step 3 — Subscribe on a user gesture
```html
<button onclick="WebPush.subscribe()">Enable notifications</button>
```
That's it. `subscribe()` asks permission, registers the SW, subscribes, and
sends the subscription to your `/api/subscriptions` with their `appId`.

SDK methods: `WebPush.subscribe()`, `WebPush.unsubscribe()`,
`WebPush.getSubscription()`, `WebPush.isSupported()`, `WebPush.init({...})`.

---

## For the site owner: sending a push (server-to-server)

Send from THEIR backend (never expose the API key in the browser):
```bash
curl -X POST https://YOUR-SERVICE/api/notify \
  -H 'Content-Type: application/json' \
  -H 'x-api-key: ACME_SECRET_KEY' \
  -d '{
        "appId": "acme",
        "title": "Acme Blog",
        "body": "A new post is live!",
        "url": "https://acme.com/post/1"
      }'
```
Only subscriptions belonging to `appId` are targeted.

---

## For YOU (the service operator)

### Register tenant apps
Set the `PUSH_APPS` environment variable to a JSON map of `appId -> apiKey`:
```
PUSH_APPS={"acme":"ACME_SECRET_KEY","globex":"GLOBEX_SECRET_KEY"}
```
- Each website gets its own `appId` + `apiKey`.
- The `apiKey` is required on `/api/notify` (sending). Subscribing is public.
- If `PUSH_APPS` is unset, only an open `demo` app exists (no key) — testing only.

### VAPID keys
One VAPID key pair is shared across all tenants (set `VAPID_PUBLIC_KEY` /
`VAPID_PRIVATE_KEY` env vars as in `DEPLOY.md`). The SDK fetches the public key
from `/api/vapidPublicKey` automatically.

### API summary
| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/vapidPublicKey` | public | SDK fetches the public key |
| POST | `/api/subscriptions` | public (CORS *) | store `{ appId, subscription }` |
| DELETE | `/api/subscriptions` | public | remove `{ endpoint }` |
| POST | `/api/notify` | `x-api-key` (per app) | send `{ appId, title, body, url, tag? }` |

### Production notes
- Subscriptions are stored in `subscriptions.json` (ephemeral on Render). Swap
  for a database (or Foundry Object Service) for real use.
- CORS is currently `*` for the public endpoints; you can tighten it to an
  allowlist of integrator origins per `appId`.
- Rate-limit `/api/subscriptions` to prevent abuse.

---

## Try it locally

The bundled `public/integrate-example.html` simulates a third-party site using
the SDK against the `demo` app:

```
npm start
# open http://localhost:3100/integrate-example.html
# click "Enable notifications", close the tab, then:
curl -X POST http://localhost:3100/api/notify \
  -H 'Content-Type: application/json' \
  -d '{"appId":"demo","title":"Acme Blog","body":"New post!"}'
```
