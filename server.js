/**
 * Local demo backend for the Volt MX-style DX portal Web Push example.
 *
 * This single file plays the role that, in production, would be split across
 * several Foundry components. The mapping is:
 *
 *   GET  /api/vapidPublicKey   -> a public Foundry Integration Service (key delivery)
 *   POST /api/subscriptions    -> Foundry Object Service  (create subscription)
 *   DELETE /api/subscriptions  -> Foundry Object Service  (delete subscription)
 *   POST /api/notify           -> Foundry Function (Node) using `web-push`
 *
 * The `web-push` library here is the EXACT same library you would `require`
 * inside a Foundry Node Function. Foundry is just the hosting environment;
 * the sending logic is identical.
 */

const fs = require('fs');
const path = require('path');
const express = require('express');
const webpush = require('web-push');

const PORT = process.env.PORT || 3000;
const DATA_DIR = __dirname;
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');
const SUBS_FILE = path.join(DATA_DIR, 'subscriptions.json');

// --- 1. VAPID keys -----------------------------------------------------------
// In Foundry these live in environment variables / App Secrets.
// Here we auto-generate once and persist so the demo "just runs".
function loadOrCreateVapid() {
  // 1) Preferred for hosting (Render/Railway/Fly): read from environment.
  //    These platforms have an EPHEMERAL filesystem, so keys must NOT be
  //    generated at runtime (they'd change on every restart and break subs).
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
    };
  }
  // 2) Local dev fallback: reuse a persisted file if present.
  if (fs.existsSync(VAPID_FILE)) {
    return JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
  }
  // 3) First local run: generate and persist.
  const keys = webpush.generateVAPIDKeys();
  try {
    fs.writeFileSync(VAPID_FILE, JSON.stringify(keys, null, 2));
    console.log('Generated new VAPID keys ->', VAPID_FILE);
  } catch (_) {
    console.log('Generated ephemeral VAPID keys (set env vars for production)');
  }
  return keys;
}

const vapid = loadOrCreateVapid();
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:demo@woodburn.example', // mailto: or https:
  vapid.publicKey,
  vapid.privateKey
);

// --- 2. Subscription "store" -------------------------------------------------
// In Foundry this is an Object Service backed by a database table with fields:
//   id, userId, endpoint, p256dh, auth, createdAt
// Here we keep a simple JSON file keyed by endpoint.
function loadSubs() {
  if (fs.existsSync(SUBS_FILE)) return JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8'));
  return {};
}
function saveSubs(subs) {
  fs.writeFileSync(SUBS_FILE, JSON.stringify(subs, null, 2));
}
let subscriptions = loadSubs();

// --- 2b. Tenant registry (which websites may use this push service) ----------
// Each "app" = one website. The apiKey authenticates server-to-server SENDING;
// subscribing from the browser only needs the (public) appId.
// Configure via env PUSH_APPS as JSON: {"siteA":"keyA","siteB":"keyB"}.
// Falls back to an open "demo" app so the bundled Woodburn demo keeps working.
function loadApps() {
  const apps = { demo: null }; // demo app: no key required (open, testing only)
  if (process.env.PUSH_APPS) {
    try {
      Object.assign(apps, JSON.parse(process.env.PUSH_APPS));
    } catch (e) {
      console.warn('PUSH_APPS is not valid JSON — ignoring');
    }
  }
  return apps; // tenant apps from env are merged on top; set "demo" there to lock it
}
const APPS = loadApps();
function appExists(appId) {
  return Object.prototype.hasOwnProperty.call(APPS, appId);
}
// Returns true if the request is allowed to SEND for this appId.
function isSendAuthorized(appId, apiKey) {
  if (!appExists(appId)) return false;
  const required = APPS[appId];
  if (required == null) return true; // demo app: open
  return apiKey === required;
}

// --- 3. HTTP API -------------------------------------------------------------
const app = express();
app.use(express.json());

// CORS: the SDK runs on OTHER websites, so browser calls are cross-origin.
// Public endpoints (key + subscribe) are open; sending is protected by apiKey.
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

// Public key delivery (frontend needs it to subscribe)
app.get('/api/vapidPublicKey', (_req, res) => {
  res.json({ publicKey: vapid.publicKey });
});

// Create / upsert a subscription  (== Foundry Object Service POST)
// Accepts either { appId, subscription } (SDK) or a raw PushSubscription (demo).
app.post('/api/subscriptions', (req, res) => {
  const body = req.body || {};
  const sub = body.subscription || body;
  const appId = body.appId || 'demo';
  if (!sub || !sub.endpoint) {
    return res.status(400).json({ error: 'invalid subscription' });
  }
  if (!appExists(appId)) {
    return res.status(404).json({ error: 'unknown appId: ' + appId });
  }
  subscriptions[sub.endpoint] = {
    endpoint: sub.endpoint,
    keys: sub.keys,
    appId: appId,
    userId: body.userId || 'anonymous',
    createdAt: new Date().toISOString(),
  };
  saveSubs(subscriptions);
  console.log(`Saved subscription [${appId}]:`, shortEndpoint(sub.endpoint));
  res.status(201).json({ ok: true });
});

// Remove a subscription  (== Foundry Object Service DELETE)
app.delete('/api/subscriptions', (req, res) => {
  const { endpoint } = req.body || {};
  if (endpoint && subscriptions[endpoint]) {
    delete subscriptions[endpoint];
    saveSubs(subscriptions);
  }
  res.json({ ok: true, count: Object.keys(subscriptions).length });
});

// Send a notification  (== Foundry Function / Engagement campaign)
// Server-to-server. Requires the app's apiKey (header x-api-key) unless 'demo'.
app.post('/api/notify', async (req, res) => {
  const appId = req.body.appId || 'demo';
  const apiKey = req.get('x-api-key') || (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!isSendAuthorized(appId, apiKey)) {
    return res.status(401).json({ error: 'unauthorized for appId: ' + appId });
  }

  const payload = JSON.stringify({
    title: req.body.title || 'Woodburn DX',
    body:
      req.body.body ||
      'A news article has been published in one of the channels you follow. Please click here to read it.',
    url: req.body.url || '/',
    icon: req.body.icon || '/icon.png',
    badge: req.body.badge || '/badge.png',
    tag: req.body.tag, // optional: same tag => collapse; omit => each its own banner
    timestamp: Date.now(),
  });

  // Only target subscriptions belonging to this app.
  const targets = Object.values(subscriptions).filter((s) => (s.appId || 'demo') === appId);
  const results = await Promise.allSettled(
    targets.map((sub) =>
      webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload)
    )
  );

  // Clean up expired subscriptions (404/410) — same logic you'd run in Foundry
  let sent = 0;
  let removed = 0;
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      sent++;
    } else {
      const code = r.reason && r.reason.statusCode;
      if (code === 404 || code === 410) {
        delete subscriptions[targets[i].endpoint];
        removed++;
      }
    }
  });
  if (removed) saveSubs(subscriptions);

  console.log(`notify: sent=${sent} removed=${removed} total=${targets.length}`);
  res.json({ ok: true, sent, removed, total: targets.length });
});

// Status helper for the UI
app.get('/api/status', (_req, res) => {
  res.json({ subscriptions: Object.keys(subscriptions).length });
});

function shortEndpoint(ep) {
  try {
    const u = new URL(ep);
    return `${u.host}/...${ep.slice(-8)}`;
  } catch {
    return ep.slice(0, 40);
  }
}

app.listen(PORT, () => {
  console.log(`\n  Woodburn DX Web Push demo running:`);
  console.log(`  -> http://localhost:${PORT}\n`);
  console.log(`  VAPID public key: ${vapid.publicKey.slice(0, 24)}...`);
});
