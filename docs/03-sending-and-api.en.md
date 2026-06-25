# 3. Sending Notifications & API Reference

> Chinese version: [`03-sending-and-api.zh.md`](03-sending-and-api.zh.md)

## How to send a push (server-to-server)

You send pushes from **your backend**, not from the browser. Make an HTTP `POST`
to the service's `/api/notify` endpoint with your app's API key:

```bash
curl -X POST https://YOUR-SERVICE/api/notify \
  -H 'Content-Type: application/json' \
  -H 'x-api-key: YOUR_APP_API_KEY' \
  -d '{
        "appId": "your-app-id",
        "title": "Acme Blog",
        "body":  "A new post is live!",
        "url":   "https://your-site.com/post/1"
      }'
```

Only subscriptions that belong to `appId` are targeted. The server signs the
message with VAPID, encrypts it, and delivers it to each subscriber's push
service.

### Why not send from the browser?
The API key grants the power to push to *all* of your subscribers. If you put it
in front-end JavaScript, anyone could read it and spam your users. Always send
from a trusted backend (your server, a cron job, a webhook handler, etc.).

> Exception: the built-in `demo` app is open (no key) **for local testing only**.
> Never use `demo` in production.

### Example: send from a Node backend
```js
await fetch('https://YOUR-SERVICE/api/notify', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.PUSH_API_KEY },
  body: JSON.stringify({
    appId: 'your-app-id',
    title: 'Acme Blog',
    body: 'A new post is live!',
    url: 'https://your-site.com/post/1',
  }),
});
```

## API reference

Base URL = the deployed service, e.g. `https://webpush-c16k.onrender.com`.

### `GET /api/vapidPublicKey`
Returns the shared VAPID public key. Called automatically by the SDK.
- **Auth**: none.
- **Response**: `{ "publicKey": "BOpxfuzW..." }`

### `POST /api/subscriptions`
Stores a browser subscription. Called automatically by the SDK.
- **Auth**: none (public; CORS open). 
- **Body**: `{ "appId": "your-app-id", "subscription": { endpoint, keys: { p256dh, auth } } }`
  (also accepts a raw PushSubscription, which defaults to `appId` `"demo"`).
- **Response**: `201 { "ok": true }`, or `404` for an unknown `appId`.

### `DELETE /api/subscriptions`
Removes a subscription. Called by `WebPush.unsubscribe()`.
- **Auth**: none.
- **Body**: `{ "endpoint": "https://..." }`
- **Response**: `{ "ok": true }`

### `POST /api/notify`
Sends a notification to every subscriber of an app.
- **Auth**: header `x-api-key: <app apiKey>` (or `Authorization: Bearer <apiKey>`).
  Not required for the open `demo` app.
- **Body**:
  | Field | Required | Description |
  |-------|----------|-------------|
  | `appId` | yes | which app's subscribers to target |
  | `title` | yes | notification title |
  | `body` | yes | notification text |
  | `url` | no | where to go when clicked (default `/`) |
  | `icon` / `badge` | no | image URLs |
  | `tag` | no | same tag collapses messages; omit for an independent banner |
- **Response**: `{ "ok": true, "sent": N, "removed": M, "total": T }`
  (`removed` = expired subscriptions that were auto-cleaned).
- **Errors**: `401` if the API key is missing/wrong for a non-demo app.

## Multi-tenant operation (for the service operator)

Each website is one **tenant** identified by an `appId`, with its own `apiKey`.
Configure them with the `PUSH_APPS` environment variable — a JSON map of
`appId → apiKey`:

```
PUSH_APPS={"acme":"ACME_SECRET_KEY","globex":"GLOBEX_SECRET_KEY"}
```

- Subscribing is public (browsers must be able to call it).
- Sending requires the matching `apiKey`, so one tenant can never push to
  another tenant's users.
- A built-in `demo` app always exists and is open (no key) for testing. To lock
  it down, include `"demo":"some-key"` in `PUSH_APPS`.

### VAPID keys
One VAPID key pair is shared by all tenants. Generate once and set as env vars:

```bash
npm run keys     # prints { publicKey, privateKey }
```
```
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@example.com
```
The private key must stay on the server. The public key is safe to ship and is
served via `/api/vapidPublicKey`.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| `401 unauthorized` on notify | wrong/missing `x-api-key` for that `appId` | send the correct key; check `PUSH_APPS` |
| `404 unknown appId` on subscribe | `appId` not registered | add it to `PUSH_APPS` |
| No banner, but message in Notification Center | repeated same `tag` | omit `tag` or send a unique one |
| Nothing at all, even with page open | OS notifications disabled | enable the browser in OS notification settings |
| Works open, fails when closed | browser fully quit, or OS permission off | keep the browser running; check OS settings |
| `/push-sw.js` 404 | Service Worker not hosted at site root | place `push-sw.js` at the integrator's root |
| Subscriptions lost after redeploy | ephemeral filesystem | use a database instead of `subscriptions.json` |

## Production hardening checklist

- Replace `subscriptions.json` with a real database (or Foundry Object Service).
- Tighten CORS from `*` to an allowlist of integrator origins per `appId`.
- Rate-limit `/api/subscriptions` to prevent abuse.
- Rotate `apiKey`s per tenant; never expose them in front-end code.
- Keep `VAPID_PRIVATE_KEY` only in server secrets.
