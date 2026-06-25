/**
 * push-sdk.js  —  drop-in Web Push SDK for any website.
 *
 * Other sites embed it with a single tag:
 *
 *   <script src="https://YOUR-SERVICE/push-sdk.js"
 *           data-app-id="my-site"
 *           data-sw="/push-sw.js"></script>
 *
 * Then, on a user gesture (e.g. a button click):
 *
 *   WebPush.subscribe().then(() => console.log('subscribed'));
 *
 * IMPORTANT: the site MUST also host the small `push-sw.js` file at the path
 * given in `data-sw` (default "/push-sw.js"), on its OWN origin. A Service
 * Worker cannot be loaded cross-origin — this is a hard browser rule. Copy
 * `push-sw.js` from this service to your site root.
 *
 * The API base (where subscriptions are stored / pushes are sent from) is
 * inferred from the <script src> origin, so no extra config is needed.
 */
(function (global) {
  var cfg = {
    apiBase: '',            // inferred from script src
    appId: 'demo',
    swPath: '/push-sw.js',
    vapidPublicKey: null,   // optional: skip the key fetch by hardcoding it
  };

  // Auto-config from the <script> tag attributes.
  var tag = document.currentScript;
  if (tag) {
    try { cfg.apiBase = new URL(tag.src).origin; } catch (e) {}
    cfg.appId = tag.getAttribute('data-app-id') || cfg.appId;
    cfg.swPath = tag.getAttribute('data-sw') || cfg.swPath;
    cfg.vapidPublicKey = tag.getAttribute('data-vapid') || cfg.vapidPublicKey;
  }

  function isSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function urlB64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function getKey() {
    if (cfg.vapidPublicKey) return Promise.resolve(cfg.vapidPublicKey);
    return fetch(cfg.apiBase + '/api/vapidPublicKey')
      .then(function (r) { return r.json(); })
      .then(function (j) { cfg.vapidPublicKey = j.publicKey; return j.publicKey; });
  }

  var SDK = {
    /** Override any config value (appId, swPath, apiBase, vapidPublicKey). */
    init: function (opts) { Object.assign(cfg, opts || {}); return SDK; },

    isSupported: isSupported,

    config: function () { return Object.assign({}, cfg); },

    /** Register the (same-origin) service worker without subscribing. */
    register: function () {
      if (!isSupported()) return Promise.reject(new Error('unsupported'));
      return navigator.serviceWorker.register(cfg.swPath);
    },

    /** Returns the current PushSubscription or null. */
    getSubscription: function () {
      if (!isSupported()) return Promise.resolve(null);
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription();
      });
    },

    /**
     * Ask permission, subscribe, and register the subscription with the service.
     * MUST be called from a user gesture (click). Returns the PushSubscription.
     */
    subscribe: function () {
      if (!isSupported()) return Promise.reject(new Error('unsupported'));
      return Notification.requestPermission().then(function (perm) {
        if (perm !== 'granted') throw new Error('permission-' + perm);
        return navigator.serviceWorker.register(cfg.swPath)
          .then(function () { return navigator.serviceWorker.ready; })
          .then(function (reg) {
            return getKey().then(function (key) {
              return reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlB64ToUint8Array(key),
              });
            });
          })
          .then(function (sub) {
            return fetch(cfg.apiBase + '/api/subscriptions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ appId: cfg.appId, subscription: sub.toJSON() }),
            }).then(function () { return sub; });
          });
      });
    },

    /** Unsubscribe locally and tell the service to drop it. */
    unsubscribe: function () {
      return SDK.getSubscription().then(function (sub) {
        if (!sub) return false;
        var endpoint = sub.endpoint;
        return sub.unsubscribe().then(function () {
          return fetch(cfg.apiBase + '/api/subscriptions', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: endpoint }),
          }).then(function () { return true; });
        });
      });
    },
  };

  global.WebPush = SDK;
})(window);
