/**
 * voltmxWebPush.js  —  Web Push helper for Volt MX Iris 10.3 (Responsive Web)
 * ---------------------------------------------------------------------------
 * Paste this as a Require JS Module in Iris (Project > Modules) or inline into
 * a controller. Responsive Web compiles to browser JS, so the standard
 * navigator.serviceWorker / Notification / PushManager APIs are available.
 *
 * Wire-up:
 *   1) Call VoltMxWebPush.init()    from the App's postAppInit event (once).
 *   2) Call VoltMxWebPush.enable()  from your "Enable notifications" button.
 *
 * Requirements (see iris/README.md):
 *   - sw.js, manifest.webmanifest, icon.png served from the app's web ROOT over HTTPS
 *   - Foundry services reachable + CORS allowing your web origin
 */
var VoltMxWebPush = (function () {
  // --- configure these ------------------------------------------------------
  var FOUNDRY_BASE = 'https://<your-foundry-app-domain>'; // Foundry services base URL
  var SAVE_SUB_PATH = '/services/data/v1/Subscription/operations/Subscription/create';
  var VAPID_PUBLIC_KEY = '<paste-your-VAPID-public-key>'; // or fetch from Foundry at runtime
  // --------------------------------------------------------------------------

  function isSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  // Run once at startup: register the SW + inject the manifest link.
  // (Responsive Web does NOT add a manifest automatically, so we do it here.)
  function init() {
    if (!isSupported()) {
      kony.print && kony.print('[WebPush] not supported in this browser');
      return;
    }
    if (!document.querySelector('link[rel="manifest"]')) {
      var link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/manifest.webmanifest';
      document.head.appendChild(link);
    }
    navigator.serviceWorker.register('/sw.js').then(function () {
      kony.print && kony.print('[WebPush] service worker registered');
    })['catch'](function (e) {
      kony.print && kony.print('[WebPush] SW register failed: ' + e);
    });
  }

  function urlB64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  // Call from the "Enable notifications" button. cb(errOrNull).
  function enable(cb) {
    cb = cb || function () {};
    if (!isSupported()) return cb(new Error('unsupported'));

    Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') return cb(new Error('permission-' + perm));
      return navigator.serviceWorker.ready
        .then(function (reg) {
          return reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC_KEY),
          });
        })
        .then(saveSubscription)
        .then(function () { cb(null); });
    })['catch'](function (e) { cb(e); });
  }

  // Persist the PushSubscription via Foundry.
  // Shown with plain fetch; you can swap this for the Foundry Integration SDK.
  function saveSubscription(sub) {
    var json = sub.toJSON ? sub.toJSON() : sub;
    return fetch(FOUNDRY_BASE + SAVE_SUB_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      }),
    });
  }

  return { init: init, enable: enable, isSupported: isSupported };
})();

// If using as a Require module in Iris, export it:
if (typeof module !== 'undefined' && module.exports) module.exports = VoltMxWebPush;
