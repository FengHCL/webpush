/* Frontend logic: feature-detect, register SW, subscribe, talk to backend.
 * In Volt MX Iris these same browser APIs are called from your JS controllers. */

// ============================================================================
// CONFIG — where the backend lives.
//   BACKEND_BASE = ''   -> use the local Node server (default, all-in-one demo)
//   BACKEND_BASE = 'https://your-foundry-app'  -> backend runs on Foundry,
//                          while this HTML/JS keeps running locally.
//   When using Foundry, paste your VAPID *public* key below so the frontend
//   does not need a key-delivery endpoint (the public key is safe to ship).
// ============================================================================
const BACKEND_BASE = '';
const VAPID_PUBLIC_KEY = ''; // e.g. 'BOpxfuzW...'; leave '' to fetch from local server

const $ = (id) => document.getElementById(id);
const api = (p, opt) => fetch(BACKEND_BASE + p, opt).then((r) => r.json());

let swRegistration = null;

// VAPID public key (base64url) must be converted to a Uint8Array for subscribe().
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function setStatus(msg) {
  $('dockStatus').textContent = msg;
}

// --- Diagnostics ------------------------------------------------------------
// Shows the three things that decide whether a "site closed" push works:
// (1) browser permission, (2) an active push subscription, (3) SW controller.
async function renderDiagnostics() {
  const box = $('diagBox');
  if (!box) return;
  const perm = (window.Notification && Notification.permission) || 'unsupported';
  let sub = null;
  try {
    sub = swRegistration && (await swRegistration.pushManager.getSubscription());
  } catch (_) {}
  const swActive = !!(swRegistration && swRegistration.active);
  const ok = (b) => (b ? '✅' : '❌');
  box.innerHTML = `
    <div>${ok(perm === 'granted')} OS permission: <b>${perm}</b></div>
    <div>${ok(swActive)} Service Worker active</div>
    <div>${ok(!!sub)} Push subscription saved</div>
    <div class="diag-tip">${diagTip(perm, swActive, !!sub)}</div>`;
}

function diagTip(perm, swActive, hasSub) {
  if (perm === 'denied')
    return 'Chrome is blocking notifications for this site. Click the 🔒 in the address bar → Notifications → Allow, then reload.';
  if (perm !== 'granted') return 'Click “Enable notifications” first.';
  if (!hasSub) return 'No subscription yet — click “Enable notifications”.';
  if (!swActive) return 'Service Worker not active yet — reload the page.';
  return 'All set. If “Test system notification” below shows NO banner, the problem is macOS: System Settings → Notifications → Google Chrome → Allow.';
}

// Direct OS notification — bypasses the push server entirely.
// If THIS shows no banner, the issue is OS/Chrome permission, not push delivery.
async function testSystemNotification() {
  if (Notification.permission !== 'granted') {
    const p = await Notification.requestPermission();
    if (p !== 'granted') {
      setStatus('⚠️ Permission not granted — cannot show notifications.');
      renderDiagnostics();
      return;
    }
  }
  await swRegistration.showNotification('Woodburn DX (local test)', {
    body: 'If you can see THIS as a desktop banner, system notifications work. The problem is push delivery, not the OS.',
    icon: '/icon.png',
    badge: '/badge.png',
    tag: 'woodburn-local-test',
    renotify: true,
  });
  setStatus('Fired a direct system notification. Did a desktop banner appear (outside the browser)?');
}

async function init() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    setStatus('❌ This browser does not support Web Push.');
    $('enableBtn').disabled = true;
    return;
  }
  swRegistration = await navigator.serviceWorker.register('/sw.js');
  const existing = await swRegistration.pushManager.getSubscription();
  if (existing && Notification.permission === 'granted') {
    setStatus('✅ Subscribed. Try closing the tab, then send a push.');
    $('enableBtn').textContent = 'Notifications enabled';
  } else {
    setStatus('Notifications are off. Click “Enable notifications”.');
  }
  refreshBadge();
  renderDiagnostics();
}

async function enableNotifications() {
  const permission = await Notification.requestPermission(); // needs a user gesture
  if (permission !== 'granted') {
    setStatus('⚠️ Permission denied. Enable it in browser settings.');
    return;
  }
  const publicKey = VAPID_PUBLIC_KEY || (await api('/api/vapidPublicKey')).publicKey;
  const sub = await swRegistration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
  await api('/api/subscriptions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sub),
  });
  setStatus('✅ Subscribed. Try closing the tab, then send a push.');
  $('enableBtn').textContent = 'Notifications enabled';
  renderDiagnostics();
}

async function sendTestPush() {
  setStatus('Asking server to send a push…');
  const res = await api('/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Woodburn DX',
      body: 'A news article has been published in one of the channels you follow. Please click here to read it.',
      url: '/',
    }),
  });
  setStatus(`Server sent push → delivered to ${res.sent} subscription(s).`);
}

// --- In-page notification panel (mimics the screenshot) ---------------------
// The real, OS-level "site closed" notification is shown by the Service Worker.
// This panel is just the in-app inbox UI from your screenshot.
const inbox = [];
function pushToInbox(text) {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  inbox.unshift({ text, time: `${hh}:${mm}  June 25, 2026` });
  renderInbox();
}
function renderInbox() {
  $('notifCount').textContent = `${inbox.length} unread notifications`;
  const badge = $('bellBadge');
  badge.textContent = inbox.length;
  badge.hidden = inbox.length === 0;
  $('notifList').innerHTML = inbox
    .map(
      (n) => `
      <div class="notif-item">
        <p>${n.text.replace('click here', '<a href="#">click here</a>')}</p>
        <div class="notif-row"><span class="notif-time">${n.time}</span>
        <button class="mark">Mark as Read</button></div>
      </div>`
    )
    .join('');
}
function refreshBadge() {
  // seed with a few like the screenshot
  if (inbox.length === 0) {
    for (let i = 0; i < 5; i++)
      inbox.push({
        text: 'A news article has been published in one of the channels you follow. Please click here to read it.',
        time: ['21:41', '21:16', '17:25', '17:22', '17:20'][i] + '  June 25, 2026',
      });
  }
  renderInbox();
}

// If the SW receives a push while a tab IS open, mirror it into the inbox UI.
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'push') pushToInbox(e.data.body);
});

// --- wiring ---
$('enableBtn').addEventListener('click', enableNotifications);
$('pushBtn').addEventListener('click', sendTestPush);
$('localBtn').addEventListener('click', testSystemNotification);
$('bellBtn').addEventListener('click', () => ($('notifPanel').hidden = !$('notifPanel').hidden));
$('notifClose').addEventListener('click', () => ($('notifPanel').hidden = true));

init();
