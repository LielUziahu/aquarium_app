import { pathToFileURL } from 'node:url';
import { DEFAULT_APP_URL, sendPushToUsers } from './fcm-push.mjs';

function toJsDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'object' && typeof value.toDate === 'function') {
    const d = value.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Filters unsent `push_queue` items (`sent_at == null`) that have valid recipients,
 * title, and body, sorted oldest-first so notifications are delivered in order.
 */
export function filterUnsentPushQueueItems(items = []) {
  return items
    .filter(
      (item) =>
        item &&
        item.id &&
        item.sent_at == null &&
        Array.isArray(item.recipient_uids) &&
        item.recipient_uids.length > 0 &&
        typeof item.title === 'string' &&
        item.title.trim().length > 0 &&
        typeof item.body === 'string' &&
        item.body.trim().length > 0
    )
    .sort((a, b) => {
      const aMs = toJsDate(a.created_at)?.getTime() ?? 0;
      const bMs = toJsDate(b.created_at)?.getTime() ?? 0;
      return aMs - bMs;
    });
}

export async function runPushDispatch() {
  const appUrl = process.env.APP_URL || DEFAULT_APP_URL;
  const serviceAccountRaw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();

  if (!serviceAccountRaw) {
    console.warn(
      '[push-dispatch] Missing GitHub Secret FIREBASE_SERVICE_ACCOUNT_JSON. Configure it in Settings -> Secrets and variables -> Actions. Skipping cleanly.'
    );
    return;
  }

  const [
    { cert, getApps, initializeApp },
    { FieldValue, getFirestore },
    { getMessaging },
  ] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/firestore'),
    import('firebase-admin/messaging'),
  ]);

  const serviceAccount = JSON.parse(serviceAccountRaw);
  const adminApp =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({ credential: cert(serviceAccount) });
  const db = getFirestore(adminApp);
  const messaging = getMessaging(adminApp);

  const queueSnap = await db
    .collection('push_queue')
    .where('sent_at', '==', null)
    .limit(100)
    .get();

  const rawItems = queueSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const pendingItems = filterUnsentPushQueueItems(rawItems);

  if (pendingItems.length === 0) {
    console.log('[push-dispatch] No unsent push_queue notifications found.');
    return;
  }

  const usersSnap = await db.collection('users').where('is_active', '==', true).get();
  const users = usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));

  let processedCount = 0;
  let totalSuccess = 0;
  let totalFailures = 0;
  let totalCleaned = 0;

  for (const item of pendingItems) {
    const result = await sendPushToUsers({
      db,
      messaging,
      users,
      targetUids: item.recipient_uids,
      title: item.title,
      body: item.body,
      url: typeof item.url === 'string' && item.url.trim() ? item.url : '#/',
      type: typeof item.type === 'string' ? item.type : 'task_assigned',
      aquariumId: typeof item.aquarium_id === 'string' ? item.aquarium_id : '',
      appUrl,
    });

    await db.collection('push_queue').doc(item.id).update({
      sent_at: FieldValue.serverTimestamp(),
    });

    processedCount += 1;
    totalSuccess += result.successCount;
    totalFailures += result.failureCount;
    totalCleaned += result.cleanedTokens;

    console.log(
      `[push-dispatch] Processed ${item.id} (${item.type || 'push'}): ${result.successCount}/${result.targetedTokens} delivered, ${result.cleanedTokens} stale token(s) pruned.`
    );
  }

  console.log(
    `[push-dispatch] Completed: ${processedCount} queued item(s), ${totalSuccess} sent, ${totalFailures} failed, ${totalCleaned} stale token(s) pruned.`
  );
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runPushDispatch().catch((err) => {
    console.error('[push-dispatch] Fatal error:', err);
    process.exit(1);
  });
}
