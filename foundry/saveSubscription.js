/**
 * Volt MX Foundry — Node Function: saveSubscription
 * -------------------------------------------------
 * Production equivalent of the local server's POST /api/subscriptions.
 *
 * In most cases you do NOT even need a Function for this: a Foundry
 * Object Service "create" operation on a `Subscription` object gives you
 * this endpoint automatically. This file shows the logic for clarity / when
 * you want validation or to attach the authenticated userId.
 *
 * Object model `Subscription` (Object Service fields):
 *   id (pk) | userId | endpoint (unique) | p256dh | auth | createdAt
 */

async function saveSubscription(context, callback) {
  const inputs = context.getInputs ? context.getInputs() : {};
  const sub = inputs.subscription || inputs; // PushSubscription JSON from the browser

  if (!sub || !sub.endpoint || !sub.keys) {
    const err = { code: 400, message: 'invalid subscription' };
    return callback ? callback(err) : err;
  }

  const record = {
    userId: context.getIdentityUserId ? context.getIdentityUserId() : inputs.userId || 'anonymous',
    endpoint: sub.endpoint,           // FCM / Apple / Mozilla address lives here
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    createdAt: new Date().toISOString(),
  };

  // Upsert by endpoint into the Object Service.
  // e.g. await context.invokeObjectService('Subscription', 'upsert', record);
  await upsert(context, record);

  const result = { ok: true };
  return callback ? callback(null, result) : result;
}

async function upsert(context, record) {
  // Replace with the Object Service create/update call for your environment.
  return record;
}

module.exports = saveSubscription;
