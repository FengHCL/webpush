# Woodburn DX — Web Push demo (notifications even when the site is closed)

A small, runnable example that mimics the **Woodburn Digital Experience** portal
and delivers push notifications **even after the tab/site is closed**, using the
open Web Push standard (**VAPID — no Firebase, no FCM account**).

It also doubles as an embeddable **Push-as-a-Service**: other sites can add the
SDK and receive pushes. See [`docs/`](docs/) for detailed EN/中文 guides and
[`INTEGRATION.md`](INTEGRATION.md) for the quick integration overview.

```
web-push-demo/
├── server.js                 # backend API (stores subscriptions, sends pushes)
├── public/
│   ├── index.html            # the woodburn-style DX portal demo UI
│   ├── app.js                # demo: SW registration + push subscription
│   ├── sw.js                 # demo Service Worker (receives push when site CLOSED)
│   ├── styles.css
│   ├── manifest.webmanifest  # makes it installable (required for iOS push)
│   ├── icon.png / badge.png
│   ├── push-sdk.js           # embeddable SDK other sites load via <script>
│   ├── push-sw.js            # generic SW integrators host on their own origin
│   └── integrate-example.html# third-party integration demo
└── docs/                     # detailed EN + 中文 guides
```

## Run it

```bash
cd web-push-demo
npm install
npm start
# open http://localhost:3000
```

`localhost` counts as a secure context, so Service Workers + Push work without
HTTPS. (On a real domain you MUST serve over HTTPS.)

## Try the "site closed" flow

1. Open http://localhost:3000 and click **Enable notifications** (accept the
   browser permission prompt).
2. **Close the tab** (and you can close the whole browser window — just keep the
   browser process running in the background).
3. Trigger a push from anywhere, e.g. another terminal:

   ```bash
   curl -X POST http://localhost:3000/api/notify \
     -H 'Content-Type: application/json' \
     -d '{"title":"Woodburn DX","body":"A news article has been published in one of the channels you follow. Please click here to read it."}'
   ```

4. An OS-level notification appears even though the site is closed. Clicking it
   re-opens the portal.

> The in-page bell/panel reproduces the inbox from the screenshot; the true
> "site closed" notification is the one shown by the Service Worker.

## How it works (1 paragraph)

The page registers a **Service Worker** and calls `pushManager.subscribe()` with
your **VAPID public key**. The resulting subscription (which contains an
`endpoint` pointing at the browser's own push service — FCM/Apple/Mozilla) is
saved by the backend. To notify, the backend uses **`web-push`** to sign the
message with the **VAPID private key**, encrypt it, and POST it to that endpoint.
The browser wakes the Service Worker — even with no page open — which calls
`showNotification()`.

## Platform notes

- **Desktop Chrome/Edge/Firefox + Android Chrome/Firefox**: works out of the box.
- **macOS Safari 16+**: works.
- **iOS/iPadOS 16.4+**: only after the user **Adds to Home Screen** (installs the
  PWA). A regular Safari tab cannot receive Web Push. The `manifest.webmanifest`
  here makes that possible.
- **China / networks where FCM is blocked**: Chrome/Android delivery via FCM may
  fail; consider native app + local vendor push as a fallback.
