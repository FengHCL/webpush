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

// --- 3. HTTP API -------------------------------------------------------------
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Public key delivery (frontend needs it to subscribe)
app.get('/api/vapidPublicKey', (_req, res) => {
  res.json({ publicKey: vapid.publicKey });
});

// Create / upsert a subscription  (== Foundry Object Service POST)
app.post('/api/subscriptions', (req, res) => {
  const sub = req.body;
  if (!sub || !sub.endpoint) {
    return res.status(400).json({ error: 'invalid subscription' });
  }
  subscriptions[sub.endpoint] = {
    ...sub,
    userId: req.body.userId || 'anonymous',
    createdAt: new Date().toISOString(),
  };
  saveSubs(subscriptions);
  console.log('Saved subscription:', shortEndpoint(sub.endpoint));
  res.status(201).json({ ok: true, count: Object.keys(subscriptions).length });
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

// Send a notification to everyone  (== Foundry Function / Engagement campaign)
app.post('/api/notify', async (req, res) => {
  const payload = JSON.stringify({
    title: req.body.title || 'Woodburn DX',
    body:
      req.body.body ||
      'A news article has been published in one of the channels you follow. Please click here to read it.',
    url: req.body.url || '/',
    icon: '/icon.png',
    badge: '/badge.png',
    timestamp: Date.now(),
  });

  const targets = Object.values(subscriptions);
  const results = await Promise.allSettled(
    targets.map((sub) => webpush.sendNotification(sub, payload))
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
