import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getMessaging,
  isSupported as isMessagingSupported,
  type Messaging,
} from 'firebase/messaging';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

const env = (
  import.meta as ImportMeta & { env?: Record<string, string | undefined> }
).env ?? {};

/**
 * Firebase Web App credentials for the Mevo'ot Yam Aquarium Management project
 * (Firebase project owner account: mevohaki@gmail.com).
 *
 * You can either:
 * 1. Paste your Firebase Web App config values directly below, OR
 * 2. Provide VITE_FIREBASE_* environment variables (e.g. in .env.local or GitHub Actions Secrets).
 */
export const firebaseConfig: FirebaseWebConfig = {
  apiKey:
    env.VITE_FIREBASE_API_KEY || 'AIzaSyAB5FgtdvaHZ9GlPlPSwtweLbCSrCNKPH4',
  authDomain:
    env.VITE_FIREBASE_AUTH_DOMAIN ||
    'aquarium-management-syst-3d043.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'aquarium-management-syst-3d043',
  storageBucket:
    env.VITE_FIREBASE_STORAGE_BUCKET ||
    'aquarium-management-syst-3d043.firebasestorage.app',
  messagingSenderId:
    env.VITE_FIREBASE_MESSAGING_SENDER_ID || '15100765800',
  appId:
    env.VITE_FIREBASE_APP_ID || '1:15100765800:web:dc2833279ebd7c29dcfddd',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || 'G-YSYK2BYQBX',
};

function isConfiguredValue(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  if (
    upper.startsWith('YOUR_') ||
    upper.includes('YOUR_PROJECT_ID') ||
    upper.includes('REPLACE_ME') ||
    upper === 'PLACEHOLDER'
  ) {
    return false;
  }
  return true;
}

export const firebaseVapidKey: string = (
  env.VITE_FIREBASE_VAPID_KEY || ''
).trim();

/**
 * Returns true only when valid Firebase project credentials have been supplied.
 */
export function isFirebaseConfigured(): boolean {
  return (
    isConfiguredValue(firebaseConfig.apiKey) &&
    isConfiguredValue(firebaseConfig.authDomain) &&
    isConfiguredValue(firebaseConfig.projectId) &&
    isConfiguredValue(firebaseConfig.appId)
  );
}

/**
 * Returns true when both Firebase credentials and a Web Push VAPID key are configured.
 */
export function isWebPushConfigured(): boolean {
  return isFirebaseConfigured() && firebaseVapidKey.length > 0;
}

let messagingInstance: Messaging | null = null;
let messagingInitAttempted = false;

/**
 * Lazily initializes Firebase Cloud Messaging only on supported browsers.
 * Returns null safely on unsupported browsers (never throws).
 */
export async function getFirebaseMessaging(
  firebaseApp?: FirebaseApp | null
): Promise<Messaging | null> {
  if (messagingInstance) return messagingInstance;
  if (messagingInitAttempted) return null;
  if (typeof window === 'undefined' || !isFirebaseConfigured()) {
    return null;
  }

  try {
    const supported = await isMessagingSupported();
    if (!supported) {
      messagingInitAttempted = true;
      return null;
    }

    const targetApp =
      firebaseApp ??
      (getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig));
    messagingInstance = getMessaging(targetApp);
    return messagingInstance;
  } catch {
    messagingInitAttempted = true;
    return null;
  }
}
