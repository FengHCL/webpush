# Migrating the demo to Volt MX Iris 10.3 — Responsive Web

Responsive Web compiles to a normal browser SPA, so all the Web Push browser
APIs work. Unlike the **PWA** channel, Responsive Web does **not** auto-generate
a Service Worker — so you register your own `sw.js` (cleaner: no scope conflict).

Three things must be true:
1. `sw.js`, `manifest.webmanifest`, `icon.png` are served from the **web ROOT**
   of the deployed app, over **HTTPS**, same origin as the app.
2. The SW is registered at startup, and the manifest `<link>` is injected.
3. Foundry exposes the subscription + send services, with CORS for your origin.

---

## Step 1 — Get the static files to the web ROOT (the only tricky part)

The Service Worker MUST be reachable at `https://<your-app>/sw.js` (root scope).
Two reliable options for Iris 10.3 Responsive Web:

**Option A (recommended, always works): host at the web-server root.**
Deploy the Iris Responsive Web build, then place `sw.js`, `manifest.webmanifest`
and `icon.png` (copy them from `../public/`) at the **root of the web server**
that serves the app (Foundry web server / your CDN / nginx, etc.).

**Option B: bundle through Iris.**
Add the files as custom web resources so the build copies them to the output
root. In Iris 10.3 the resource-bundling location can vary by setup — verify the
built output actually serves `/sw.js` at the root before relying on it.

> If you cannot place `sw.js` exactly at root, serve it from a subpath AND return
> the header `Service-Worker-Allowed: /` so it can still control the whole site.
> Also ensure `sw.js` is served with `Content-Type: application/javascript`.

Copy the files you already have:
```
web-push-demo/public/sw.js                -> <web-root>/sw.js
web-push-demo/public/manifest.webmanifest -> <web-root>/manifest.webmanifest
web-push-demo/public/icon.png             -> <web-root>/icon.png
web-push-demo/public/badge.png            -> <web-root>/badge.png
```

## Step 2 — Add the helper module

Add `voltmxWebPush.js` (in this folder) to the Iris project as a **Require JS
Module** (Project > Modules), or paste it into a shared controller. Set the two
config values at the top:
- `FOUNDRY_BASE` — your Foundry app services base URL
- `VAPID_PUBLIC_KEY` — your VAPID public key (or fetch it from Foundry at runtime)

## Step 3 — Register the SW at app startup

In Iris: **Project Settings / App Events → `postAppInit`** add:

```js
VoltMxWebPush.init();
```

This registers `/sw.js` and injects the `<link rel="manifest">` (Responsive Web
won't add it for you).

## Step 4 — Wire the "Enable notifications" button

Build the portal UI with native Iris widgets (FlexContainers/Labels/Images).
On your bell / "Enable notifications" button `onClick`:

```js
VoltMxWebPush.enable(function (err) {
  if (err) {
    // show a toast: permission denied / unsupported
    return;
  }
  // update UI: "Notifications enabled"
});
```

## Step 5 — Foundry services (see ../foundry/)

- **Object Service** `Subscription` (fields: userId, endpoint, p256dh, auth, createdAt)
  → gives you the create/delete endpoints the helper calls.
- **Node Function** `sendNotification` (paste `../foundry/sendNotification.js`,
  add `web-push` to its package.json) → sends pushes.
- **App Secrets**: `VAPID_PRIVATE_KEY` (+ public, subject). Private key stays in Foundry.
- **CORS**: allow your Responsive Web origin to call these services.

## Step 6 — Verify

1. Deploy over HTTPS, open the app in Chrome.
2. Confirm `https://<app>/sw.js` returns the file (200, JS mime).
3. Click "Enable notifications", accept the prompt.
4. Close the tab (do NOT quit Chrome), trigger the Node Function, confirm the
   banner appears.

---

## Notes / gotchas for Responsive Web

- **Do NOT put the push logic inside a Browser Widget.** Its content runs in an
  opaque / cross-origin context where Service Workers can't register and
  notification permission is blocked. Use native Iris widgets for the UI; use a
  Browser Widget only to display article HTML if needed.
- **iOS**: still requires "Add to Home Screen" (PWA install) — the injected
  manifest enables that.
- **HTTPS is mandatory** end-to-end (localhost is the only exception, for dev).
- **`kony.net` / Foundry SDK**: the helper uses `fetch` for clarity; you may swap
  `saveSubscription` to a Foundry Integration Object call if you prefer the SDK
  and want automatic identity/session handling.
