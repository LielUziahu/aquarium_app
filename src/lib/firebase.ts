import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  GoogleAuthProvider,
  OAuthProvider,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import {
  firebaseConfig,
  firebaseVapidKey,
  getFirebaseMessaging,
  isFirebaseConfigured,
  isWebPushConfigured,
} from '../firebaseConfig';

export {
  firebaseConfig,
  firebaseVapidKey,
  getFirebaseMessaging,
  isFirebaseConfigured,
  isWebPushConfigured,
};

export const FIREBASE_NOT_CONFIGURED_ERROR_HE =
  'חיבור Firebase עדיין לא הוגדר. יש להזין את פרטי פרויקט Firebase של mevohaki@gmail.com בקובץ src/firebaseConfig.ts.';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;
let microsoftProviderInstance: OAuthProvider | null = null;

function createFirestoreInstance(firebaseApp: FirebaseApp): Firestore {
  try {
    return initializeFirestore(firebaseApp, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    try {
      return initializeFirestore(firebaseApp, {
        localCache: persistentLocalCache(),
      });
    } catch {
      return getFirestore(firebaseApp);
    }
  }
}

if (isFirebaseConfigured()) {
  appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(appInstance);
  dbInstance = createFirestoreInstance(appInstance);

  // Persist login locally so students remain signed in across QR code scans on mobile.
  void setPersistence(authInstance, browserLocalPersistence).catch(() => {
    // Some restricted private browsing modes disallow local persistence; fallback silently.
  });

  googleProviderInstance = new GoogleAuthProvider();
  googleProviderInstance.setCustomParameters({
    prompt: 'select_account',
  });

  microsoftProviderInstance = new OAuthProvider('microsoft.com');
  microsoftProviderInstance.setCustomParameters({
    prompt: 'select_account',
  });
  microsoftProviderInstance.addScope('openid');
  microsoftProviderInstance.addScope('profile');
  microsoftProviderInstance.addScope('email');
}

export const app = appInstance;
export const auth = authInstance;
export const db = dbInstance;
export const googleProvider = googleProviderInstance;
export const microsoftProvider = microsoftProviderInstance;

export function getDbOrThrow(): Firestore {
  if (!dbInstance) {
    throw new Error(FIREBASE_NOT_CONFIGURED_ERROR_HE);
  }
  return dbInstance;
}

export function getAuthOrThrow(): Auth {
  if (!authInstance) {
    throw new Error(FIREBASE_NOT_CONFIGURED_ERROR_HE);
  }
  return authInstance;
}
