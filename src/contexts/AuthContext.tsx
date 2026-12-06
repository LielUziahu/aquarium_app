import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  FIREBASE_NOT_CONFIGURED_ERROR_HE,
  googleProvider,
  isFirebaseConfigured,
} from '../lib/firebase';
import {
  DEFAULT_SYSTEM_SETTINGS,
  type SystemSettings,
  type User,
} from '../types/models';
import { translateAuthError, translateFirestoreError } from '../services/errors';
import {
  normalizeEmail,
  resolveEffectiveUpgradeRole,
  resolveInitialUserRole,
} from '../services/permissions';
import {
  ensureDefaultSystemSettings,
  getSystemSettings,
  subscribeSystemSettings,
} from '../services/settingsService';

export interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  userProfile: User | null;
  systemSettings: SystemSettings;
  loading: boolean;
  error: string | null;
  isConfigured: boolean;
  isAdmin: boolean;
  isTeacher: boolean;
  isTeacherOrAdmin: boolean;
  isStudent: boolean;
  isDeactivated: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapUserDoc(uid: string, data: Record<string, unknown>): User {
  const role =
    data.role === 'admin' || data.role === 'teacher' || data.role === 'student'
      ? data.role
      : 'student';

  return {
    uid,
    display_name:
      typeof data.display_name === 'string' && data.display_name.trim()
        ? data.display_name
        : 'משתמש',
    email: typeof data.email === 'string' ? data.email : '',
    role,
    is_active: typeof data.is_active === 'boolean' ? data.is_active : true,
    created_at: (data.created_at as Timestamp | null) ?? null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isFirebaseConfigured();
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<User | null>(null);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(
    DEFAULT_SYSTEM_SETTINGS
  );
  const [loading, setLoading] = useState<boolean>(configured);
  const [error, setError] = useState<string | null>(null);

  const pendingDisplayNameRef = useRef<string | null>(null);

  const ensureUserProfile = useCallback(async (fbUser: FirebaseUser): Promise<void> => {
    if (!db) return;
    const userRef = doc(db, 'users', fbUser.uid);
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const existing = mapUserDoc(
        existingSnap.id,
        existingSnap.data() as Record<string, unknown>
      );
      let effectiveRole = existing.role;

      if (fbUser.emailVerified && existing.is_active) {
        const email = normalizeEmail(fbUser.email ?? existing.email);
        const settings = await getSystemSettings();
        const upgradedRole = resolveEffectiveUpgradeRole(
          existing.role,
          email,
          settings
        );
        if (upgradedRole !== existing.role) {
          await updateDoc(userRef, { role: upgradedRole });
          effectiveRole = upgradedRole;
        }
      }

      if (effectiveRole === 'admin') {
        void ensureDefaultSystemSettings().catch(() => {
          // Non-fatal if settings already exist or offline
        });
      }
      return;
    }

    const settings = await getSystemSettings();
    const email = normalizeEmail(fbUser.email ?? '');
    // Match firestore.rules: only verified emails (e.g. Google Sign-In) auto-elevate
    // to admin/teacher; unverified Email/Password signups start safely as 'student'.
    const initialRole = fbUser.emailVerified
      ? resolveInitialUserRole(email, settings)
      : 'student';
    const fallbackName = email ? email.split('@')[0] : 'משתמש';
    const displayName = (
      pendingDisplayNameRef.current ||
      fbUser.displayName ||
      fallbackName
    ).trim();
    pendingDisplayNameRef.current = null;

    await setDoc(userRef, {
      uid: fbUser.uid,
      display_name: displayName || 'משתמש',
      email,
      role: initialRole,
      is_active: true,
      created_at: serverTimestamp(),
    });

    if (initialRole === 'admin') {
      void ensureDefaultSystemSettings().catch(() => {
        // Ignore if already initialized
      });
    }
  }, []);

  useEffect(() => {
    if (!configured || !auth || !db) {
      setLoading(false);
      return;
    }

    let profileUnsub: Unsubscribe | null = null;
    let settingsUnsub: Unsubscribe | null = null;
    let cancelled = false;

    void getRedirectResult(auth).catch((err) => {
      if (!cancelled) {
        setError(translateAuthError(err));
      }
    });

    const authUnsub = onAuthStateChanged(auth, async (fbUser) => {
      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }
      if (settingsUnsub) {
        settingsUnsub();
        settingsUnsub = null;
      }

      if (cancelled) return;

      setFirebaseUser(fbUser);

      if (!fbUser) {
        setUserProfile(null);
        setSystemSettings(DEFAULT_SYSTEM_SETTINGS);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        await ensureUserProfile(fbUser);
      } catch (err) {
        if (!cancelled) {
          setError(
            translateFirestoreError(
              err,
              'שגיאה ביצירת פרופיל המשתמש במערכת. נסו להתחבר מחדש.'
            )
          );
          setLoading(false);
        }
        return;
      }

      if (cancelled || !db) return;

      settingsUnsub = subscribeSystemSettings((nextSettings) => {
        if (!cancelled) {
          setSystemSettings(nextSettings);
        }
      });

      const userRef = doc(db, 'users', fbUser.uid);
      profileUnsub = onSnapshot(
        userRef,
        (snap) => {
          if (cancelled) return;
          if (snap.exists()) {
            setUserProfile(
              mapUserDoc(snap.id, snap.data() as Record<string, unknown>)
            );
          } else {
            setUserProfile(null);
          }
          setLoading(false);
        },
        (err) => {
          if (cancelled) return;
          setError(
            translateFirestoreError(err, 'שגיאה בטעינת פרטי המשתמש. נסו לרענן את הדף.')
          );
          setLoading(false);
        }
      );
    });

    return () => {
      cancelled = true;
      authUnsub();
      if (profileUnsub) profileUnsub();
      if (settingsUnsub) settingsUnsub();
    };
  }, [configured, ensureUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    if (!configured || !auth || !googleProvider) {
      setError(FIREBASE_NOT_CONFIGURED_ERROR_HE);
      throw new Error(FIREBASE_NOT_CONFIGURED_ERROR_HE);
    }

    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';

      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      const hebrewMsg = translateAuthError(err);
      setError(hebrewMsg);
      throw new Error(hebrewMsg);
    }
  }, [configured]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!configured || !auth) {
        setError(FIREBASE_NOT_CONFIGURED_ERROR_HE);
        throw new Error(FIREBASE_NOT_CONFIGURED_ERROR_HE);
      }

      setError(null);
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } catch (err) {
        const hebrewMsg = translateAuthError(err);
        setError(hebrewMsg);
        throw new Error(hebrewMsg);
      }
    },
    [configured]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      if (!configured || !auth) {
        setError(FIREBASE_NOT_CONFIGURED_ERROR_HE);
        throw new Error(FIREBASE_NOT_CONFIGURED_ERROR_HE);
      }

      const cleanName = displayName.trim();
      if (!cleanName) {
        const msg = 'יש להזין שם מלא.';
        setError(msg);
        throw new Error(msg);
      }

      setError(null);
      pendingDisplayNameRef.current = cleanName;
      try {
        const credential = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        await updateProfile(credential.user, { displayName: cleanName });
        await ensureUserProfile(credential.user);
      } catch (err) {
        pendingDisplayNameRef.current = null;
        const hebrewMsg = translateAuthError(err);
        setError(hebrewMsg);
        throw new Error(hebrewMsg);
      }
    },
    [configured, ensureUserProfile]
  );

  const signOut = useCallback(async () => {
    if (!auth) return;
    setError(null);
    try {
      await firebaseSignOut(auth);
      setUserProfile(null);
      setFirebaseUser(null);
    } catch (err) {
      const hebrewMsg = translateAuthError(err);
      setError(hebrewMsg);
      throw new Error(hebrewMsg);
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const active = Boolean(userProfile?.is_active);
    const isAdmin = active && userProfile?.role === 'admin';
    const isTeacher = active && userProfile?.role === 'teacher';
    const isStudent = active && userProfile?.role === 'student';
    const isDeactivated = Boolean(userProfile && !userProfile.is_active);

    return {
      firebaseUser,
      userProfile,
      systemSettings,
      loading,
      error,
      isConfigured: configured,
      isAdmin,
      isTeacher,
      isTeacherOrAdmin: isAdmin || isTeacher,
      isStudent,
      isDeactivated,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      signOut,
      clearError,
    };
  }, [
    firebaseUser,
    userProfile,
    systemSettings,
    loading,
    error,
    configured,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    signOut,
    clearError,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
