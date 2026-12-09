import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { deleteToken, getToken, onMessage } from 'firebase/messaging';
import {
  app,
  db,
  firebaseVapidKey,
  getFirebaseMessaging,
  isWebPushConfigured,
} from '../lib/firebase';
import type { PushNotificationType, User } from '../types/models';
import {
  getAllUsers,
  removeUserFcmToken,
  saveUserFcmToken,
} from './usersService';

export const PUSH_QUEUE_COLLECTION = 'push_queue';
export const PUSH_PROMPT_DISMISSED_KEY = 'aquarium_push_prompt_dismissed_at';
export const PUSH_DENIED_DISMISSED_KEY = 'aquarium_push_denied_dismissed_at';
export const PUSH_IOS_HINT_DISMISSED_KEY = 'aquarium_push_ios_hint_dismissed_at';
export const CURRENT_DEVICE_FCM_TOKEN_KEY = 'aquarium_fcm_device_token';
export const PROMPT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const MAX_PUSH_RECIPIENTS = 30;

export interface EnablePushResult {
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  token?: string;
  error?: string;
}

export interface ForegroundPushPayload {
  title: string;
  body: string;
  url?: string;
}

export interface EnqueuePushParams {
  recipientUids: string[];
  title: string;
  body: string;
  url: string;
  type: PushNotificationType;
  aquariumId?: string | null;
  createdByUid: string;
}

/**
 * Returns true when the browser supports Notification, Service Worker, and PushManager APIs.
 */
export function isPushApiSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

/**
 * Safely returns the current Notification permission state or `'unsupported'`.
 */
export function getNotificationPermissionState():
  | NotificationPermission
  | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

/**
 * Returns true when running on iOS/iPadOS inside a normal browser tab (not added to Home Screen).
 * On iOS 16.4+, Web Push works only when opened in standalone Home Screen mode.
 */
export function isIosNonStandalone(
  userAgent?: string,
  maxTouchPoints?: number,
  isStandaloneOverride?: boolean
): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  const touchPoints =
    maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);

  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && touchPoints > 1);

  if (!isIosDevice) return false;

  if (typeof isStandaloneOverride === 'boolean') {
    return !isStandaloneOverride;
  }

  const navStandalone =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const mediaStandalone =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

  return !(navStandalone || mediaStandalone);
}

/**
 * Returns true when a dismissed prompt's 24-hour cooldown has expired (or was never dismissed).
 */
export function shouldShowCooldownPrompt(
  storageKey: string,
  nowMs: number = Date.now()
): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return true;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return true;
    return nowMs - dismissedAt >= PROMPT_COOLDOWN_MS;
  } catch {
    return true;
  }
}

/**
 * Records a dismissal timestamp in localStorage for the 24-hour cooldown.
 */
export function markCooldownPromptDismissed(
  storageKey: string,
  nowMs: number = Date.now()
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(storageKey, String(nowMs));
  } catch {
    // Ignore storage quota/privacy mode errors.
  }
}

/**
 * Returns the FCM registration token stored for this browser device, if any.
 */
export function getCurrentDeviceFcmToken(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(CURRENT_DEVICE_FCM_TOKEN_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

function saveCurrentDeviceFcmToken(token: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!token) {
      window.localStorage.removeItem(CURRENT_DEVICE_FCM_TOKEN_KEY);
    } else {
      window.localStorage.setItem(CURRENT_DEVICE_FCM_TOKEN_KEY, token);
    }
  } catch {
    // Ignore restricted storage errors.
  }
}

/**
 * Resolves `./firebase-messaging-sw.js` cleanly against the current app base path
 * so GitHub Pages subpath deployments (e.g. `/aquarium_app/`) never 404 on root `/`.
 */
export function getMessagingServiceWorkerUrl(baseHref?: string): string {
  const base =
    baseHref ??
    (typeof window !== 'undefined' && window.location
      ? window.location.href
      : '');
  if (!base) return './firebase-messaging-sw.js';
  try {
    return new URL('./firebase-messaging-sw.js', base).pathname;
  } catch {
    return './firebase-messaging-sw.js';
  }
}

/**
 * Registers the unified FCM + PWA Service Worker at `./firebase-messaging-sw.js` with scope `./`.
 */
export async function registerMessagingServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const swUrl = getMessagingServiceWorkerUrl();
    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: './',
    });
    return registration;
  } catch {
    return null;
  }
}

/**
 * Enables Web Push notifications for the signed-in user on the current device.
 * Accepts optional `preRequestedPermission` so UI handlers can invoke
 * `Notification.requestPermission()` synchronously on click (required by iOS Safari).
 */
export async function enablePushNotificationsForUser(
  user: User,
  preRequestedPermission?: NotificationPermission
): Promise<EnablePushResult> {
  if (isIosNonStandalone()) {
    return {
      ok: false,
      permission: 'unsupported',
      error:
        'במכשירי iPhone ו-iPad יש להוסיף קודם את האפליקציה למסך הבית דרך כפתור השיתוף כדי להפעיל התראות.',
    };
  }

  if (!isPushApiSupported()) {
    return {
      ok: false,
      permission: 'unsupported',
      error: 'הדפדפן או המכשיר הנוכחי אינם תומכים בהתראות דחיפה.',
    };
  }

  let permission: NotificationPermission;
  try {
    if (preRequestedPermission) {
      permission = preRequestedPermission;
    } else if (window.Notification.permission === 'default') {
      permission = await window.Notification.requestPermission();
    } else {
      permission = window.Notification.permission;
    }
  } catch {
    return {
      ok: false,
      permission: getNotificationPermissionState(),
      error: 'לא ניתן היה לבקש הרשאת התראות מהדפדפן. נסו שוב.',
    };
  }

  if (permission === 'denied') {
    return {
      ok: false,
      permission: 'denied',
      error:
        'ההתראות חסומות בהגדרות הדפדפן. יש לאפשר התראות לאתר בהגדרות הדפדפן או המכשיר.',
    };
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      error: 'לא התקבל אישור להצגת התראות.',
    };
  }

  if (!isWebPushConfigured()) {
    return {
      ok: false,
      permission: 'granted',
      error: 'מפתח ההתראות (VAPID) עדיין לא הוגדר במערכת. יש לפנות למנהל המערכת.',
    };
  }

  try {
    const messaging = await getFirebaseMessaging(app);
    if (!messaging) {
      return {
        ok: false,
        permission: 'unsupported',
        error: 'שירות התראות הדחיפה אינו נתמך בדפדפן זה.',
      };
    }

    const serviceWorkerRegistration = await registerMessagingServiceWorker();
    const token = await getToken(messaging, {
      vapidKey: firebaseVapidKey,
      ...(serviceWorkerRegistration ? { serviceWorkerRegistration } : {}),
    });

    if (!token || !token.trim()) {
      return {
        ok: false,
        permission: 'granted',
        error: 'לא ניתן להפיק מזהה התראות למכשיר. נסו לרענן את הדף ולנסות שוב.',
      };
    }

    const cleanToken = token.trim();
    saveCurrentDeviceFcmToken(cleanToken);
    await saveUserFcmToken(user.uid, cleanToken);

    return {
      ok: true,
      permission: 'granted',
      token: cleanToken,
    };
  } catch (err) {
    const fallback =
      err instanceof Error && /[\u0590-\u05FF]/.test(err.message)
        ? err.message
        : 'אירעה שגיאה בהפעלת ההתראות במכשיר. נסו שוב בעוד רגע.';
    return {
      ok: false,
      permission: 'granted',
      error: fallback,
    };
  }
}

/**
 * Silently refreshes and persists the current device's FCM token on authenticated load
 * when browser notification permission is already `'granted'`.
 */
export async function syncPushTokenIfGranted(user: User): Promise<string | null> {
  if (!user.is_active) return null;
  if (!isPushApiSupported() || !isWebPushConfigured() || isIosNonStandalone()) {
    return null;
  }
  if (getNotificationPermissionState() !== 'granted') {
    return null;
  }
  // Respect explicit opt-out if user disabled notifications and has no registered tokens left.
  if (
    user.notificationsEnabled === false &&
    (!user.fcmTokens || user.fcmTokens.length === 0)
  ) {
    return null;
  }

  try {
    const messaging = await getFirebaseMessaging(app);
    if (!messaging) return null;

    const serviceWorkerRegistration = await registerMessagingServiceWorker();
    const token = await getToken(messaging, {
      vapidKey: firebaseVapidKey,
      ...(serviceWorkerRegistration ? { serviceWorkerRegistration } : {}),
    });
    if (!token || !token.trim()) return null;

    const cleanToken = token.trim();
    const previousLocalToken = getCurrentDeviceFcmToken();
    saveCurrentDeviceFcmToken(cleanToken);

    const existingTokens = user.fcmTokens ?? [];
    if (!existingTokens.includes(cleanToken) || user.notificationsEnabled !== true) {
      await saveUserFcmToken(user.uid, cleanToken);
    }

    // If token rotated on this device, prune the obsolete local token cleanly.
    if (
      previousLocalToken &&
      previousLocalToken !== cleanToken &&
      existingTokens.includes(previousLocalToken)
    ) {
      void removeUserFcmToken(user.uid, previousLocalToken, false).catch(() => {});
    }

    return cleanToken;
  } catch {
    return null;
  }
}

/**
 * Unregisters push notifications on the current device and removes its token from Firestore.
 */
export async function disablePushOnCurrentDevice(user: User): Promise<void> {
  const storedToken = getCurrentDeviceFcmToken();
  try {
    const messaging = await getFirebaseMessaging(app);
    if (messaging) {
      await deleteToken(messaging).catch(() => {});
    }
  } catch {
    // Best-effort token deletion in browser
  }
  saveCurrentDeviceFcmToken(null);
  await removeUserFcmToken(user.uid, storedToken ?? '', true);
}

/**
 * Subscribes to foreground FCM messages when the app tab is active and focused.
 */
export async function subscribeForegroundPushMessages(
  handler: (payload: ForegroundPushPayload) => void
): Promise<() => void> {
  if (!isPushApiSupported() || !isFirebaseConfiguredSafe()) {
    return () => {};
  }
  try {
    const messaging = await getFirebaseMessaging(app);
    if (!messaging) return () => {};

    return onMessage(messaging, (payload) => {
      const title =
        payload.notification?.title?.trim() ||
        (typeof payload.data?.title === 'string' ? payload.data.title.trim() : '') ||
        'עדכון חדש מהמערכת';
      const body =
        payload.notification?.body?.trim() ||
        (typeof payload.data?.body === 'string' ? payload.data.body.trim() : '');
      const url =
        (typeof payload.data?.url === 'string' ? payload.data.url.trim() : '') ||
        payload.fcmOptions?.link?.trim() ||
        undefined;
      handler({ title, body, url });
    });
  } catch {
    return () => {};
  }
}

function isFirebaseConfiguredSafe(): boolean {
  return Boolean(app && db);
}

/**
 * Non-blocking Firestore enqueue to `push_queue` for targeted FCM dispatch.
 * Never throws or disrupts the caller's primary write.
 */
export async function enqueueTargetedPushNotification(
  params: EnqueuePushParams
): Promise<void> {
  if (!db) return;
  try {
    const uniqueUids = Array.from(
      new Set(
        (Array.isArray(params.recipientUids) ? params.recipientUids : [])
          .map((uid) => (typeof uid === 'string' ? uid.trim() : ''))
          .filter((uid) => uid.length > 0 && uid.length <= 128)
      )
    );

    const others = uniqueUids.filter((uid) => uid !== params.createdByUid);
    const keepSelfIfSoloAlert =
      params.type === 'issue_alert' || params.type === 'temp_alert';
    const recipientUids = (
      others.length > 0 ? others : keepSelfIfSoloAlert ? uniqueUids : []
    ).slice(0, MAX_PUSH_RECIPIENTS);

    if (recipientUids.length === 0) return;

    const title = params.title.trim().slice(0, 120);
    const body = params.body.trim().slice(0, 400);
    const url = params.url.trim().slice(0, 300) || '#/aquariums';
    if (!title || !body || !params.createdByUid) return;

    const newRef = doc(collection(db, PUSH_QUEUE_COLLECTION));
    await setDoc(newRef, {
      id: newRef.id,
      recipient_uids: recipientUids,
      title,
      body,
      url,
      type: params.type,
      aquarium_id: params.aquariumId ?? null,
      created_by_uid: params.createdByUid,
      created_at: serverTimestamp(),
      sent_at: null,
    });
  } catch {
    // Non-blocking best-effort queue write; never break primary aquarium/issue/care actions.
  }
}

/**
 * Helper resolving active System Admin UIDs + assigned supervising Teacher UIDs
 * (falling back to all active Teachers + Admins when `teacherIds` is empty and fallback is enabled).
 */
export async function collectActiveAdminAndTeacherUids(
  teacherIds?: string[],
  fallbackAllTeachers = false
): Promise<string[]> {
  try {
    const users = await getAllUsers();
    const assignedTeacherSet = new Set(
      (teacherIds ?? []).map((id) => id.trim()).filter(Boolean)
    );
    const hasAssignedTeachers = assignedTeacherSet.size > 0;
    const uids = new Set<string>();

    for (const user of users) {
      if (!user.is_active) continue;
      if (user.role === 'admin') {
        uids.add(user.uid);
      } else if (user.role === 'teacher') {
        if (hasAssignedTeachers) {
          if (assignedTeacherSet.has(user.uid)) {
            uids.add(user.uid);
          }
        } else if (fallbackAllTeachers) {
          uids.add(user.uid);
        }
      }
    }

    return Array.from(uids);
  } catch {
    return [];
  }
}
