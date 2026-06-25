/**
 * Service Worker — the background script that the browser can wake up to
 * display a notification EVEN WHEN THE SITE / TAB IS CLOSED.
 *
 * It runs independently of any open page. The browser's Push Service
 * (FCM for Chrome/Edge, Mozilla for Firefox, Apple for Safari) wakes it
 * on each incoming push.
 */

self.addEventListener('install', (event) => {
  // Activate immediately without waiting for old SW to be released.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Fired when a push message arrives — even with no page open.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Woodburn DX', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Woodburn DX';
  const options = {
    body: data.body || 'You have a new notification.',
    icon: data.icon || '/icon.png',
    badge: data.badge || '/badge.png',
    // Unique tag per message => each one pops its own banner.
    // (A shared tag would make macOS REPLACE the previous notification
    //  in place and skip the banner — which is what you just saw.)
    // To intentionally collapse messages, send the same `tag` in the payload.
    tag: data.tag || `woodburn-${data.timestamp || Date.now()}`,
    renotify: true,
    // Keep the notification on screen until the user dismisses/clicks it,
    // instead of auto-hiding into the macOS Notification Center after a few
    // seconds. (Can also be controlled per-message via payload.requireInteraction.)
    requireInteraction: data.requireInteraction !== false,
    timestamp: data.timestamp || Date.now(),
    data: { url: data.url || '/' }, // carried to the click handler
  };

  // waitUntil keeps the SW alive until the notification is shown.
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      // If any tab is open, mirror the message into the in-app inbox UI.
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((clients) =>
          clients.forEach((c) => c.postMessage({ type: 'push', body: options.body }))
        ),
    ])
  );
});

// Fired when the user clicks the notification.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Focus an existing tab if the app is already open.
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      // Otherwise open a new window (this re-launches the closed site).
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
