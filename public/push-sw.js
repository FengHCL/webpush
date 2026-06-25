/**
 * push-sw.js  —  copy this file to the ROOT of YOUR website (same origin).
 *
 * A Service Worker cannot be loaded cross-origin, so this small file must live
 * on your own domain at the path referenced by the SDK's `data-sw` (default
 * "/push-sw.js"). It is generic — no configuration needed.
 *
 * It receives pushes (even when your site is closed) and shows notifications.
 */

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Notification', body: event.data ? event.data.text() : '' };
  }

  var title = data.title || 'Notification';
  var options = {
    body: data.body || 'You have a new notification.',
    icon: data.icon || undefined,
    badge: data.badge || undefined,
    // Unique tag => each push pops its own banner. Send a shared `tag` from the
    // server to intentionally collapse repeats into one.
    tag: data.tag || 'push-' + (data.timestamp || Date.now()),
    renotify: true,
    // Keep it on screen until dismissed/clicked (set requireInteraction:false
    // in the payload to let it auto-hide into the notification center).
    requireInteraction: data.requireInteraction !== false,
    timestamp: data.timestamp || Date.now(),
    data: { url: data.url || '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ('focus' in list[i]) {
          if ('navigate' in list[i]) list[i].navigate(url);
          return list[i].focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
