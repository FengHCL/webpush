/**
 * Volt MX Foundry — Node Function: sendNotification
 * --------------------------------------------------
 * This is the production equivalent of the local server's POST /api/notify.
 * Drop this into a Foundry "Node Function" service. It uses the SAME
 * `web-push` library (declare it in the Function's package.json).
 *
 * package.json (for the Function):
 *   { "dependencies": { "web-push": "^3.6.7" } }
 *
 * Configure these as Foundry Environment Variables / App Secrets:
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (e.g. mailto:you@app.com)
 *
 * Inputs (from the request / orchestration):
 *   - title, body, url           : the notification content
 *   - (subscriptions are fetched from the Object Service, see getSubscriptions)
 */

const webpush = require('web-push');

function configureVapid() {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:demo@woodburn.example',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

/**
 * @param {Object} context  Foundry Function context (getInputs, getServiceData, callback...)
 * The exact signature depends on your Foundry SDK version; adapt the
 * getInputs()/callback() calls to your environment.
 */
async function sendNotification(context, callback) {
  configureVapid();

  const inputs = context.getInputs ? context.getInputs() : {};
  const payload = JSON.stringify({
    title: inputs.title || 'Woodburn DX',
    body:
      inputs.body ||
      'A news article has been published in one of the channels you follow. Please click here to read it.',
    url: inputs.url || '/',
    icon: '/icon.png',
    badge: '/badge.png',
    timestamp: Date.now(),
  });

  // 1) Read target subscriptions from the Object Service.
  //    Replace this with a real Object Service / Integration call.
  const subscriptions = await getSubscriptions(context, inputs.userId);

  // 2) Fan out. web-push routes each message to FCM/Apple/Mozilla automatically
  //    based on the endpoint stored in each subscription — no per-browser code.
  const results = await Promise.allSettled(
    subscriptions.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload
      )
    )
  );

  // 3) Clean up expired subscriptions (HTTP 404/410).
  let sent = 0;
  const expired = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') sent++;
    else if ([404, 410].includes(r.reason && r.reason.statusCode))
      expired.push(subscriptions[i].endpoint);
  });
  if (expired.length) await deleteSubscriptions(context, expired);

  const result = { ok: true, sent, removed: expired.length, total: subscriptions.length };
  return callback ? callback(null, result) : result;
}

// --- Helpers that wrap your Foundry Object Service ---------------------------
// Implement these with the Foundry Object Service SDK / Integration calls.
async function getSubscriptions(context, userId) {
  // e.g. context.invokeObjectService('Subscription', 'getAll', { userId })
  // Must return: [{ endpoint, p256dh, auth }, ...]
  return (context.getServiceData && context.getServiceData('subscriptions')) || [];
}
async function deleteSubscriptions(context, endpoints) {
  // e.g. for each endpoint -> context.invokeObjectService('Subscription','delete',{endpoint})
  return endpoints;
}

module.exports = sendNotification;
