# Deploy the Web Push demo to Render / Railway / Fly.io

The whole demo (static frontend + push backend) deploys as **one Node web
service**. These platforms give you **HTTPS automatically**, which Web Push
requires. No frontend changes are needed: `app.js` keeps `BACKEND_BASE=''` and
`VAPID_PUBLIC_KEY=''` because the static files and the API are served from the
same origin, and the public key is fetched from `/api/vapidPublicKey`.

> Important: these platforms have an **ephemeral filesystem**. VAPID keys are
> therefore read from **environment variables** (already wired in `server.js`),
> NOT generated at runtime. Subscriptions saved to `subscriptions.json` are lost
> on restart/redeploy — fine for a demo; use a database for production.

---

## Step 0 — Generate your VAPID keys (once)

```bash
cd web-push-demo
npm run keys
```

Copy the `publicKey` and `privateKey` from the output. You'll paste them as
environment variables below. Keep the private key secret.

## Step 1 — Put the code on GitHub

`.gitignore` already excludes `node_modules`, `vapid.json`, `subscriptions.json`.

```bash
cd web-push-demo
git init
git add .
git commit -m "Web Push demo"
# create an empty repo on github.com, then:
git remote add origin https://github.com/<you>/<repo>.git
git branch -M main
git push -u origin main
```

(If you keep it inside the bigger QNA repo, note the subfolder path — Render lets
you set a Root Directory in Step 2.)

---

## Option A — Render (simplest, recommended)

1. Go to https://render.com → sign up (can use GitHub login).
2. **New +** → **Web Service** → connect your GitHub → pick the repo.
3. Configure:
   - **Root Directory**: `web-push-demo` (only if the repo root is NOT the demo;
     skip if you pushed the demo folder as the repo root)
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Free
4. **Environment** → add variables:
   - `VAPID_PUBLIC_KEY`  = (from Step 0)
   - `VAPID_PRIVATE_KEY` = (from Step 0)
   - `VAPID_SUBJECT`     = `mailto:you@example.com`
   - (Do NOT set PORT — Render injects it; `server.js` reads `process.env.PORT`.)
5. **Create Web Service** → wait for build → you get a URL like
   `https://woodburn-dx.onrender.com`.
6. Test (see "Verify" below).

**Free tier note**: the instance sleeps after ~15 min idle. Sending a push hits
`/api/notify`, which wakes it (first call has a ~30s cold start). Receiving a
push does NOT need your server — the browser's push service handles delivery.

---

## Option B — Railway

1. https://railway.app → **New Project** → **Deploy from GitHub repo** → pick repo.
2. If the demo is in a subfolder, set the service **Root Directory** to
   `web-push-demo` (Settings → Source).
3. Railway auto-detects Node and runs `npm install` + `npm start`.
4. **Variables** tab → add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT`.
5. **Settings → Networking → Generate Domain** to get a public HTTPS URL.
6. Test.

CLI alternative:
```bash
npm i -g @railway/cli
railway login
railway init
railway up
railway variables set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com
```

---

## Option C — Fly.io (most control, uses Docker)

1. Install CLI: `brew install flyctl` (or see fly.io/docs).
2. `fly auth signup` (or `fly auth login`).
3. From `web-push-demo/`: `fly launch`
   - Accept Node detection; it generates `fly.toml` (and a Dockerfile if needed).
   - Say **no** to deploying immediately (so you can set secrets first).
   - Ensure the internal port matches `process.env.PORT` (Fly sets `PORT=8080`
     by default; the code already honors `PORT`).
4. Set secrets (Fly's encrypted env vars):
   ```bash
   fly secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com
   ```
5. `fly deploy` → get an `https://<app>.fly.dev` URL.
6. Test.

---

## Verify (all platforms)

1. Open the HTTPS URL in Chrome.
2. Confirm the SW loads: visit `https://<your-url>/sw.js` → should return JS.
3. Click **Enable notifications**, accept the prompt.
4. **Close the tab** (don't quit Chrome).
5. Trigger a push:
   ```bash
   curl -X POST https://<your-url>/api/notify \
     -H 'Content-Type: application/json' \
     -d '{"title":"Woodburn DX","body":"hello from the cloud"}'
   ```
6. The notification banner appears even with the site closed.

## Troubleshooting

- **No subscription / nothing happens**: check the browser console; ensure the
  `VAPID_PUBLIC_KEY` env var matches the private key from the SAME `npm run keys`
  output.
- **Subscriptions disappear after redeploy**: expected (ephemeral FS). Re-enable
  notifications, or add a database/persistent disk for production.
- **`/sw.js` 404**: confirm Root Directory is set to `web-push-demo` so `public/`
  is served.
