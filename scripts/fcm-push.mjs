export const DEFAULT_APP_URL = 'https://lieluziahu.github.io/aquarium_app/';

const STALE_FCM_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

const MULTICAST_CHUNK_SIZE = 500;

/**
 * Resolves a relative/hash app path (e.g. `#/aquariums/123`) against `appUrl`
 * into a full HTTPS URL suitable for Web Push `fcmOptions.link`.
 */
export function resolveFullPushUrl(url, appUrl = DEFAULT_APP_URL) {
  const baseUrl = appUrl.endsWith('/') ? appUrl : `${appUrl}/`;
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw) return `${baseUrl}#/`;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('#')) return `${baseUrl}${raw}`;
  if (raw.startsWith('/#/')) return `${baseUrl}${raw.slice(1)}`;
  if (raw.startsWith('./')) return `${baseUrl}${raw.slice(2)}`;
  if (raw.startsWith('/')) return `${baseUrl}#${raw}`;
  return `${baseUrl}${raw}`;
}

/**
 * Returns true when an FCM error code indicates a dead/unregistered browser token
 * that should be pruned from `users/{uid}.fcmTokens`.
 */
export function isStaleFcmErrorCode(code) {
  return typeof code === 'string' && STALE_FCM_ERROR_CODES.has(code);
}

/**
 * Collects deduplicated active FCM tokens across `users` matching `targetUids`,
 * along with a reverse map (`token -> uid[]`) for automatic stale-token cleanup.
 */
export function collectUserFcmTokens(users = [], targetUids = []) {
  const targetSet = new Set();
  for (const rawUid of targetUids ?? []) {
    if (typeof rawUid === 'string' && rawUid.trim()) {
      targetSet.add(rawUid.trim());
    }
  }

  const tokenToUids = new Map();
  const tokens = [];

  if (targetSet.size === 0) {
    return { tokens, tokenToUids };
  }

  for (const user of users ?? []) {
    if (!user || typeof user.uid !== 'string') continue;
    const uid = user.uid.trim();
    if (!uid || !targetSet.has(uid)) continue;
    if (user.is_active === false) continue;
    if (user.notificationsEnabled === false) continue;

    const rawTokens = Array.isArray(user.fcmTokens) ? user.fcmTokens : [];
    for (const rawToken of rawTokens) {
      if (typeof rawToken !== 'string') continue;
      const token = rawToken.trim();
      if (!token) continue;

      const owners = tokenToUids.get(token);
      if (!owners) {
        tokenToUids.set(token, [uid]);
        tokens.push(token);
      } else if (!owners.includes(uid)) {
        owners.push(uid);
      }
    }
  }

  return { tokens, tokenToUids };
}

/**
 * Sends a targeted Web Push notification via Firebase Admin FCM multicast
 * (chunked by 500 tokens) and automatically removes stale/unregistered tokens
 * from `users/{uid}.fcmTokens`.
 */
export async function sendPushToUsers({
  db,
  messaging,
  users = [],
  targetUids = [],
  title,
  body,
  url = '#/',
  type = 'task_assigned',
  aquariumId = '',
  appUrl = DEFAULT_APP_URL,
  arrayRemoveFn,
}) {
  const { tokens, tokenToUids } = collectUserFcmTokens(users, targetUids);
  if (tokens.length === 0 || !messaging) {
    return {
      targetedTokens: tokens.length,
      successCount: 0,
      failureCount: 0,
      cleanedTokens: 0,
    };
  }

  const baseUrl = appUrl.endsWith('/') ? appUrl : `${appUrl}/`;
  const fullUrl = resolveFullPushUrl(url, baseUrl);
  const iconUrl = `${baseUrl}icons/icon-192.png`;
  const cleanTitle = String(title ?? '').trim() || 'המגמה לחקלאות ימית • מבואות ים';
  const cleanBody = String(body ?? '').trim();

  let successCount = 0;
  let failureCount = 0;
  const staleByUid = new Map();

  for (let i = 0; i < tokens.length; i += MULTICAST_CHUNK_SIZE) {
    const chunk = tokens.slice(i, i + MULTICAST_CHUNK_SIZE);
    const response = await messaging.sendEachForMulticast({
      tokens: chunk,
      notification: {
        title: cleanTitle,
        body: cleanBody,
      },
      data: {
        title: cleanTitle,
        body: cleanBody,
        url: String(url || '#/'),
        type: String(type || 'task_assigned'),
        aquariumId: String(aquariumId || ''),
      },
      webpush: {
        fcmOptions: {
          link: fullUrl,
        },
        notification: {
          title: cleanTitle,
          body: cleanBody,
          dir: 'rtl',
          lang: 'he',
          icon: iconUrl,
          badge: iconUrl,
        },
      },
    });

    successCount += Number(response?.successCount ?? 0);
    failureCount += Number(response?.failureCount ?? 0);

    const results = Array.isArray(response?.responses) ? response.responses : [];
    for (let idx = 0; idx < results.length; idx += 1) {
      const item = results[idx];
      if (!item || item.success) continue;
      const code = item.error?.code;
      if (!isStaleFcmErrorCode(code)) continue;

      const deadToken = chunk[idx];
      const owners = tokenToUids.get(deadToken) ?? [];
      for (const uid of owners) {
        let set = staleByUid.get(uid);
        if (!set) {
          set = new Set();
          staleByUid.set(uid, set);
        }
        set.add(deadToken);
      }
    }
  }

  let cleanedTokens = 0;
  if (db && staleByUid.size > 0) {
    let removeHelper = arrayRemoveFn;
    if (!removeHelper) {
      const { FieldValue } = await import('firebase-admin/firestore');
      removeHelper = (...vals) => FieldValue.arrayRemove(...vals);
    }

    for (const [uid, tokenSet] of staleByUid.entries()) {
      const deadList = Array.from(tokenSet);
      try {
        await db
          .collection('users')
          .doc(uid)
          .update({
            fcmTokens: removeHelper(...deadList),
          });
        cleanedTokens += deadList.length;
      } catch (err) {
        console.warn(
          `[fcm-push] Failed to prune ${deadList.length} stale token(s) for user ${uid}:`,
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  return {
    targetedTokens: tokens.length,
    successCount,
    failureCount,
    cleanedTokens,
  };
}
