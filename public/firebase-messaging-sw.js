// Unified PWA + Firebase Cloud Messaging (FCM) Service Worker for Mevo'ot Yam Aquarium Management.
// Compatible with GitHub Pages subpath hosting (/aquarium_app/) with zero root-path 404s.

const DEFAULT_TITLE_HE = 'מערכת ניהול אקווריומים • מבואות ים';
const DEFAULT_BODY_HE = 'יש עדכון חדש במערכת האקווריומים.';

const FIREBASE_PUBLIC_CONFIG = {
  apiKey: 'AIzaSyAB5FgtdvaHZ9GlPlPSwtweLbCSrCNKPH4',
  authDomain: 'aquarium-management-syst-3d043.firebaseapp.com',
  projectId: 'aquarium-management-syst-3d043',
  storageBucket: 'aquarium-management-syst-3d043.firebasestorage.app',
  messagingSenderId: '15100765800',
  appId: '1:15100765800:web:dc2833279ebd7c29dcfddd',
};

function getScopeBaseUrl() {
  if (self.registration && self.registration.scope) {
    return self.registration.scope;
  }
  return self.location.href;
}

function getIconUrl() {
  try {
    return new URL('icons/icon-192.png', getScopeBaseUrl()).href;
  } catch (_err) {
    return './icons/icon-192.png';
  }
}

function resolveTargetUrl(rawUrl) {
  const scopeBase = getScopeBaseUrl();
  if (!rawUrl || typeof rawUrl !== 'string') {
    return scopeBase;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return scopeBase;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const cleanRelative = trimmed.replace(/^\/+/, '');
  try {
    return new URL(cleanRelative, scopeBase).href;
  } catch (_err) {
    return scopeBase;
  }
}

function buildNotificationOptions(title, body, rawUrl, extraData) {
  const iconUrl = getIconUrl();
  const targetUrl = resolveTargetUrl(rawUrl);
  return {
    title: (title && String(title).trim()) || DEFAULT_TITLE_HE,
    options: {
      body: (body && String(body).trim()) || DEFAULT_BODY_HE,
      dir: 'rtl',
      lang: 'he',
      icon: iconUrl,
      badge: iconUrl,
      data: Object.assign({}, extraData || {}, { url: targetUrl }),
    },
  };
}

// 1. PWA Lifecycle & same-origin GET passthrough (never intercepts Firebase APIs)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(fetch(request));
});

// 2. Firebase Cloud Messaging (compat) background handler inside safe try/catch
let fcmCompatInitialized = false;

try {
  importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

  if (self.firebase && typeof self.firebase.initializeApp === 'function') {
    if (!self.firebase.apps || self.firebase.apps.length === 0) {
      self.firebase.initializeApp(FIREBASE_PUBLIC_CONFIG);
    }
    const messaging = self.firebase.messaging();
    fcmCompatInitialized = true;

    messaging.onBackgroundMessage((payload) => {
      const notif = (payload && payload.notification) || {};
      const data = (payload && payload.data) || {};
      const built = buildNotificationOptions(
        notif.title || data.title,
        notif.body || data.body,
        data.url || (payload && payload.fcmOptions && payload.fcmOptions.link),
        data
      );
      return self.registration.showNotification(built.title, built.options);
    });
  }
} catch (_err) {
  fcmCompatInitialized = false;
}

// 3. Native Push Event fallback (guarantees Hebrew RTL display even if compat scripts failed to load)
self.addEventListener('push', (event) => {
  if (fcmCompatInitialized) return;

  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch (_jsonErr) {
      try {
        payload = { notification: { body: event.data.text() } };
      } catch (_textErr) {
        payload = {};
      }
    }
  }

  const notif = (payload && payload.notification) || {};
  const data = (payload && payload.data) || {};
  const built = buildNotificationOptions(
    notif.title || data.title,
    notif.body || data.body,
    data.url || (payload && payload.fcmOptions && payload.fcmOptions.link),
    data
  );

  event.waitUntil(self.registration.showNotification(built.title, built.options));
});

// 4. Notification Click Handler (deep-links cleanly under GitHub Pages scope)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData = (event.notification && event.notification.data) || {};
  const fcmMsg = notifData.FCM_MSG || {};
  const rawUrl =
    notifData.url ||
    (fcmMsg.data && fcmMsg.data.url) ||
    (fcmMsg.fcmOptions && fcmMsg.fcmOptions.link) ||
    '';

  const targetUrl = resolveTargetUrl(rawUrl);

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          try {
            const clientOrigin = new URL(client.url).origin;
            if (clientOrigin === self.location.origin) {
              if ('navigate' in client && typeof client.navigate === 'function') {
                return client.navigate(targetUrl).then((navigated) => {
                  const activeClient = navigated || client;
                  return activeClient.focus();
                });
              }
              return client.focus();
            }
          } catch (_err) {
            // Continue searching clients
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
