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
  type AuthProvider as FirebaseAuthProvider,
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
  microsoftProvider,
} from '../lib/firebase';
import {
  DEFAULT_SYSTEM_SETTINGS,
  type GraduationYear,
  type SystemSettings,
  type User,
  type UserRole,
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
import {
  isValidGraduationYear,
  isValidHebrewNamePart,
  normalizeGraduationYear,
  updateUserFullName,
  validateHebrewFullName,
} from '../services/usersService';

export interface PendingNameInput {
  firstName: string;
  lastName: string;
  graduationYear?: GraduationYear | null;
}

export const PENDING_REG_NAME_STORAGE_KEY = 'aquarium_pending_reg_name';
const VIEW_AS_ROLE_STORAGE_KEY = 'aquarium_admin_view_as_role';

export interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  userProfile: User | null;
  systemSettings: SystemSettings;
  loading: boolean;
  error: string | null;
  isConfigured: boolean;
  isAdmin: boolean;
  isRealAdmin: boolean;
  viewAsRole: UserRole | null;
  isImpersonatingRole: boolean;
  setViewAsRole: (role: UserRole | null) => void;
  isTeacher: boolean;
  isTeacherOrAdmin: boolean;
  isDuty: boolean;
  canAccessDuty: boolean;
  isStudent: boolean;
  isDeactivated: boolean;
  needsProfileCompletion: boolean;
  signInWithMicrosoft: (nameInput?: PendingNameInput) => Promise<void>;
  signInWithGoogle: (nameInput?: PendingNameInput) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    firstName: string,
    lastName: string,
    graduationYear?: GraduationYear | null
  ) => Promise<void>;
  completeProfileName: (
    firstName: string,
    lastName: string,
    graduationYear?: GraduationYear | null
  ) => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readPendingNameFromStorage(): PendingNameInput | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_REG_NAME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingNameInput> | null;
    const firstName =
      typeof parsed?.firstName === 'string'
        ? parsed.firstName.trim().replace(/\s+/g, ' ')
        : '';
    const lastName =
      typeof parsed?.lastName === 'string'
        ? parsed.lastName.trim().replace(/\s+/g, ' ')
        : '';
    if (!isValidHebrewNamePart(firstName) || !isValidHebrewNamePart(lastName)) {
      return null;
    }
    const graduationYear = isValidGraduationYear(parsed?.graduationYear)
      ? parsed.graduationYear
      : null;
    return { firstName, lastName, graduationYear };
  } catch {
    return null;
  }
}

function writePendingNameToStorage(input: PendingNameInput | null): void {
  try {
    if (!input) {
      window.sessionStorage.removeItem(PENDING_REG_NAME_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(
        PENDING_REG_NAME_STORAGE_KEY,
        JSON.stringify(input)
      );
    }
  } catch {
    // Ignore storage quota/privacy mode errors; ref still holds in-memory copy.
  }
}

function isTrustedElevationUser(fbUser: FirebaseUser): boolean {
  return (
    fbUser.emailVerified ||
    fbUser.providerData.some((p) => p.providerId === 'microsoft.com')
  );
}

function resolveFirebaseUserEmail(fbUser: FirebaseUser): string {
  const raw =
    fbUser.email ??
    fbUser.providerData.find((p) => typeof p.email === 'string' && p.email.trim())
      ?.email ??
    '';
  return normalizeEmail(raw);
}

function mapUserDoc(uid: string, data: Record<string, unknown>): User {
  const role =
    data.role === 'admin' ||
    data.role === 'teacher' ||
    data.role === 'duty' ||
    data.role === 'student'
      ? data.role
      : 'student';

  const firstName =
    typeof data.first_name === 'string' && data.first_name.trim()
      ? data.first_name.trim()
      : undefined;
  const lastName =
    typeof data.last_name === 'string' && data.last_name.trim()
      ? data.last_name.trim()
      : undefined;
  const profileCompleted =
    typeof data.profile_completed === 'boolean' ? data.profile_completed : true;
  const graduationYear = isValidGraduationYear(data.graduation_year)
    ? data.graduation_year
    : null;
  const fcmTokens = Array.isArray(data.fcmTokens)
    ? Array.from(
        new Set(
          data.fcmTokens
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter((t) => t.length > 0)
        )
      )
    : [];
  const notificationsEnabled =
    typeof data.notificationsEnabled === 'boolean'
      ? data.notificationsEnabled
      : fcmTokens.length > 0;
  const lastTokenUpdate = (data.lastTokenUpdate as Timestamp | null) ?? null;

  return {
    uid,
    display_name:
      typeof data.display_name === 'string' && data.display_name.trim()
        ? data.display_name
        : 'משתמש',
    ...(firstName !== undefined ? { first_name: firstName } : {}),
    ...(lastName !== undefined ? { last_name: lastName } : {}),
    profile_completed: profileCompleted,
    graduation_year: graduationYear,
    email: typeof data.email === 'string' ? data.email : '',
    role,
    is_active: typeof data.is_active === 'boolean' ? data.is_active : true,
    created_at: (data.created_at as Timestamp | null) ?? null,
    fcmTokens,
    notificationsEnabled,
    lastTokenUpdate,
    pwaInstalled: Boolean(data.pwaInstalled),
    lastStandaloneOpenAt: (data.lastStandaloneOpenAt as Timestamp | null) ?? null,
    guide_acknowledged:
      typeof data.guide_acknowledged === 'boolean' ? data.guide_acknowledged : true,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isFirebaseConfigured();
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<User | null>(null);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(
    DEFAULT_SYSTEM_SETTINGS
  );
  const [viewAsRoleState, setViewAsRoleState] = useState<UserRole | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const saved = window.sessionStorage.getItem(VIEW_AS_ROLE_STORAGE_KEY);
      if (saved === 'teacher' || saved === 'duty' || saved === 'student') {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return null;
  });

  const setViewAsRole = useCallback((role: UserRole | null) => {
    const normalized: UserRole | null =
      role === 'teacher' || role === 'duty' || role === 'student' ? role : null;
    setViewAsRoleState(normalized);
    if (typeof window !== 'undefined') {
      try {
        if (normalized) {
          window.sessionStorage.setItem(VIEW_AS_ROLE_STORAGE_KEY, normalized);
        } else {
          window.sessionStorage.removeItem(VIEW_AS_ROLE_STORAGE_KEY);
        }
      } catch {
        // Ignore storage errors
      }
    }
  }, []);
  const [loading, setLoading] = useState<boolean>(configured);
  const [error, setError] = useState<string | null>(null);

  const pendingNameRef = useRef<PendingNameInput | null>(null);

  const setPendingRegistrationName = useCallback(
    (input: PendingNameInput | null) => {
      pendingNameRef.current = input;
      writePendingNameToStorage(input);
    },
    []
  );

  const consumePendingRegistrationName = useCallback((): PendingNameInput | null => {
    const fromRef = pendingNameRef.current;
    const resolved = fromRef ?? readPendingNameFromStorage();
    pendingNameRef.current = null;
    writePendingNameToStorage(null);
    return resolved;
  }, []);

  const ensureUserProfile = useCallback(
    async (fbUser: FirebaseUser): Promise<void> => {
      if (!db) return;
      const userRef = doc(db, 'users', fbUser.uid);
      const existingSnap = await getDoc(userRef);

      if (existingSnap.exists()) {
        // Clear any leftover pending registration name so it doesn't leak on shared devices.
        setPendingRegistrationName(null);

        const existing = mapUserDoc(
          existingSnap.id,
          existingSnap.data() as Record<string, unknown>
        );
        let effectiveRole = existing.role;

        const canAutoElevate = isTrustedElevationUser(fbUser);

        if (canAutoElevate && existing.is_active) {
          const email = resolveFirebaseUserEmail(fbUser) || normalizeEmail(existing.email);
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
      const email = resolveFirebaseUserEmail(fbUser);
      // Match firestore.rules: verified emails (Google) and Microsoft 365 OAuth
      // accounts may auto-elevate to admin/teacher; unverified Email/Password
      // signups always start safely as 'student'.
      const canAutoElevate = isTrustedElevationUser(fbUser);
      const initialRole = canAutoElevate
        ? resolveInitialUserRole(email, settings)
        : 'student';

      const isMicrosoftProvider = fbUser.providerData.some(
        (p) => p?.providerId === 'microsoft.com'
      );
      const isAllowedSchoolDomain = email.endsWith('@m-yam.org.il');
      const isPreapprovedStaff = initialRole !== 'student';

      if (!(isMicrosoftProvider && isAllowedSchoolDomain) && !isPreapprovedStaff) {
        consumePendingRegistrationName();
        if (auth) {
          await firebaseSignOut(auth).catch(() => {});
        }
        throw new Error(
          'ההרשמה למערכת מותרת למשתמשי מיקרוסופט 365 עם כתובת @m-yam.org.il בלבד.'
        );
      }

      const pendingName = consumePendingRegistrationName();
      if (pendingName) {
        const fullName = `${pendingName.firstName} ${pendingName.lastName}`.slice(
          0,
          120
        );
        const validGradYear = isValidGraduationYear(pendingName.graduationYear)
          ? pendingName.graduationYear
          : null;
        await setDoc(userRef, {
          uid: fbUser.uid,
          display_name: fullName,
          first_name: pendingName.firstName,
          last_name: pendingName.lastName,
          profile_completed: true,
          graduation_year: validGradYear,
          email,
          role: initialRole,
          is_active: true,
          guide_acknowledged: false,
          created_at: serverTimestamp(),
        });
      } else {
        const fallbackName = email ? email.split('@')[0] : 'משתמש';
        const displayName = (fbUser.displayName || fallbackName)
          .trim()
          .slice(0, 120);
        await setDoc(userRef, {
          uid: fbUser.uid,
          display_name: displayName || 'משתמש',
          profile_completed: false,
          email,
          role: initialRole,
          is_active: true,
          guide_acknowledged: false,
          created_at: serverTimestamp(),
        });
      }

      if (initialRole === 'admin') {
        void ensureDefaultSystemSettings().catch(() => {
          // Ignore if already initialized
        });
      }
    },
    [consumePendingRegistrationName, setPendingRegistrationName]
  );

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

  const signInWithOAuthProvider = useCallback(
    async (
      provider: FirebaseAuthProvider | null,
      nameInput?: PendingNameInput
    ) => {
      if (!configured || !auth || !provider) {
        setError(FIREBASE_NOT_CONFIGURED_ERROR_HE);
        throw new Error(FIREBASE_NOT_CONFIGURED_ERROR_HE);
      }

      setError(null);

      if (nameInput) {
        const hasFirst = nameInput.firstName.trim().length > 0;
        const hasLast = nameInput.lastName.trim().length > 0;
        if (hasFirst || hasLast) {
          try {
            const validated = validateHebrewFullName(
              nameInput.firstName,
              nameInput.lastName
            );
            const validatedGradYear =
              nameInput.graduationYear !== undefined
                ? normalizeGraduationYear(nameInput.graduationYear)
                : null;
            setPendingRegistrationName({
              firstName: validated.firstName,
              lastName: validated.lastName,
              graduationYear: validatedGradYear,
            });
          } catch (err) {
            const msg =
              err instanceof Error ? err.message : 'יש להזין שם פרטי ושם משפחה בעברית בלבד.';
            setError(msg);
            throw err;
          }
        } else {
          setPendingRegistrationName(null);
        }
      } else {
        setPendingRegistrationName(null);
      }

      try {
        await signInWithPopup(auth, provider);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';

        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          await signInWithRedirect(auth, provider);
          return;
        }

        setPendingRegistrationName(null);
        const hebrewMsg = translateAuthError(err);
        setError(hebrewMsg);
        throw new Error(hebrewMsg);
      }
    },
    [configured, setPendingRegistrationName]
  );

  const signInWithMicrosoft = useCallback(
    (nameInput?: PendingNameInput) =>
      signInWithOAuthProvider(microsoftProvider, nameInput),
    [signInWithOAuthProvider]
  );

  const signInWithGoogle = useCallback(
    (nameInput?: PendingNameInput) =>
      signInWithOAuthProvider(googleProvider, nameInput),
    [signInWithOAuthProvider]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!configured || !auth) {
        setError(FIREBASE_NOT_CONFIGURED_ERROR_HE);
        throw new Error(FIREBASE_NOT_CONFIGURED_ERROR_HE);
      }

      setError(null);
      setPendingRegistrationName(null);
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } catch (err) {
        const hebrewMsg = translateAuthError(err);
        setError(hebrewMsg);
        throw new Error(hebrewMsg);
      }
    },
    [configured, setPendingRegistrationName]
  );

  const registerWithEmail = useCallback(
    async (
      email: string,
      password: string,
      firstName: string,
      lastName: string,
      graduationYear?: GraduationYear | null
    ) => {
      if (!configured || !auth) {
        setError(FIREBASE_NOT_CONFIGURED_ERROR_HE);
        throw new Error(FIREBASE_NOT_CONFIGURED_ERROR_HE);
      }

      let validated: { firstName: string; lastName: string; displayName: string };
      let validatedGradYear: GraduationYear | null;
      try {
        validated = validateHebrewFullName(firstName, lastName);
        validatedGradYear = normalizeGraduationYear(graduationYear);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'יש להזין שם פרטי ושם משפחה בעברית בלבד.';
        setError(msg);
        throw err;
      }

      setError(null);
      setPendingRegistrationName({
        firstName: validated.firstName,
        lastName: validated.lastName,
        graduationYear: validatedGradYear,
      });
      try {
        const credential = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        await updateProfile(credential.user, {
          displayName: validated.displayName,
        });
        await ensureUserProfile(credential.user);
      } catch (err) {
        setPendingRegistrationName(null);
        const hebrewMsg = translateAuthError(err);
        setError(hebrewMsg);
        throw new Error(hebrewMsg);
      }
    },
    [configured, ensureUserProfile, setPendingRegistrationName]
  );

  const completeProfileName = useCallback(
    async (
      firstName: string,
      lastName: string,
      graduationYear?: GraduationYear | null
    ) => {
      const targetUid = auth?.currentUser?.uid ?? firebaseUser?.uid;
      if (!targetUid) {
        const msg = 'יש להתחבר למערכת כדי לעדכן את פרטי השם.';
        setError(msg);
        throw new Error(msg);
      }

      let validated: { firstName: string; lastName: string; displayName: string };
      let validatedGradYear: GraduationYear | null | undefined = undefined;
      try {
        validated = validateHebrewFullName(firstName, lastName);
        if (graduationYear !== undefined) {
          validatedGradYear = normalizeGraduationYear(graduationYear);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'יש להזין שם פרטי ושם משפחה בעברית בלבד.';
        setError(msg);
        throw err;
      }

      setError(null);
      await updateUserFullName(
        targetUid,
        validated.firstName,
        validated.lastName,
        validatedGradYear
      );
      if (auth?.currentUser) {
        void updateProfile(auth.currentUser, {
          displayName: validated.displayName,
        }).catch(() => {
          // Best-effort sync to Firebase Auth profile
        });
      }
    },
    [firebaseUser]
  );

  const signOut = useCallback(async () => {
    if (!auth) return;
    setError(null);
    try {
      await firebaseSignOut(auth);
      setViewAsRole(null);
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
    const isRealAdmin = active && userProfile?.role === 'admin';
    const effectiveViewAsRole: UserRole | null =
      isRealAdmin && viewAsRoleState && viewAsRoleState !== 'admin'
        ? viewAsRoleState
        : null;
    const isImpersonatingRole = Boolean(effectiveViewAsRole);
    const effectiveUserProfile: User | null =
      userProfile && effectiveViewAsRole
        ? { ...userProfile, role: effectiveViewAsRole }
        : userProfile;

    const isAdmin = active && effectiveUserProfile?.role === 'admin';
    const isTeacher = active && effectiveUserProfile?.role === 'teacher';
    const isDuty = active && effectiveUserProfile?.role === 'duty';
    const isStudent = active && effectiveUserProfile?.role === 'student';
    const isDeactivated = Boolean(userProfile && !userProfile.is_active);
    const needsProfileCompletion = Boolean(
      userProfile && userProfile.is_active && userProfile.profile_completed === false
    );

    return {
      firebaseUser,
      userProfile: effectiveUserProfile,
      systemSettings,
      loading,
      error,
      isConfigured: configured,
      isAdmin,
      isRealAdmin,
      viewAsRole: effectiveViewAsRole,
      isImpersonatingRole,
      setViewAsRole,
      isTeacher,
      isTeacherOrAdmin: isAdmin || isTeacher,
      isDuty,
      canAccessDuty: isDuty || isTeacher || isAdmin,
      isStudent,
      isDeactivated,
      needsProfileCompletion,
      signInWithMicrosoft,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      completeProfileName,
      signOut,
      clearError,
    };
  }, [
    firebaseUser,
    userProfile,
    viewAsRoleState,
    setViewAsRole,
    systemSettings,
    loading,
    error,
    configured,
    signInWithMicrosoft,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    completeProfileName,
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
