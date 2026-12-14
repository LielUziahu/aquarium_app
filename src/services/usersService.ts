import {
  arrayRemove,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, getDbOrThrow } from '../lib/firebase';
import {
  STAFF_GRADUATION_YEAR,
  type GraduationYear,
  type User,
  type UserRole,
} from '../types/models';
import { AppServiceError, translateFirestoreError } from './errors';
import { isBootstrapAdminEmail, normalizeEmail } from './permissions';

export const USERS_COLLECTION = 'users';

export const HEBREW_NAME_ERROR_HE =
  'יש להזין שם פרטי ושם משפחה באותיות עברית בלבד (לפחות 2 אותיות בכל שדה).';

export const GRADUATION_YEAR_ERROR_HE =
  'שנת סיום הלימודים חייבת להיות בין 2027 ל-2032 (או "צוות" בהרשאת מנהל).';

export function isValidGraduationYear(year: unknown): year is GraduationYear {
  if (year === STAFF_GRADUATION_YEAR) return true;
  return (
    typeof year === 'number' &&
    Number.isInteger(year) &&
    year >= 2027 &&
    year <= 2032
  );
}

export function normalizeGraduationYear(
  year: GraduationYear | number | string | null | undefined
): GraduationYear | null {
  if (year === null || year === undefined || year === '') return null;
  if (year === STAFF_GRADUATION_YEAR) return STAFF_GRADUATION_YEAR;
  const num = typeof year === 'string' ? Number(year) : year;
  if (!isValidGraduationYear(num)) {
    throw new AppServiceError(GRADUATION_YEAR_ERROR_HE, 'validation-error');
  }
  return num;
}

const HEBREW_NAME_ALLOWED_PATTERN = /^[\u05D0-\u05EA \-'׳״]+$/;
const HEBREW_LETTER_GLOBAL_PATTERN = /[\u05D0-\u05EA]/g;

function normalizeHebrewNamePart(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * Returns true if the input contains any character disallowed in Hebrew names
 * (e.g., English letters, digits, emojis, or unsupported symbols).
 */
export function hasInvalidHebrewNameChars(value: string): boolean {
  const normalized = normalizeHebrewNamePart(value);
  if (!normalized) return false;
  return !HEBREW_NAME_ALLOWED_PATTERN.test(normalized);
}

/**
 * Validates a single Hebrew first or last name part:
 * - Only Hebrew letters (א-ת), spaces, hyphen (-), apostrophe ('), geresh (׳), gershayim (״)
 * - At least 2 Hebrew letters
 * - Total normalized length <= 60
 */
export function isValidHebrewNamePart(value: string): boolean {
  if (typeof value !== 'string') return false;
  const normalized = normalizeHebrewNamePart(value);
  if (!normalized || normalized.length > 60) return false;
  if (!HEBREW_NAME_ALLOWED_PATTERN.test(normalized)) return false;
  const hebrewLetters = normalized.match(HEBREW_LETTER_GLOBAL_PATTERN);
  return Boolean(hebrewLetters && hebrewLetters.length >= 2);
}

/**
 * Validates both first and last name parts in Hebrew and returns trimmed/normalized values.
 * Throws AppServiceError(HEBREW_NAME_ERROR_HE, 'validation-error') on invalid input.
 */
export function validateHebrewFullName(
  firstName: string,
  lastName: string
): { firstName: string; lastName: string; displayName: string } {
  const cleanFirst = normalizeHebrewNamePart(
    typeof firstName === 'string' ? firstName : ''
  );
  const cleanLast = normalizeHebrewNamePart(
    typeof lastName === 'string' ? lastName : ''
  );

  if (
    !isValidHebrewNamePart(cleanFirst) ||
    !isValidHebrewNamePart(cleanLast) ||
    cleanFirst.length + cleanLast.length + 1 > 120
  ) {
    throw new AppServiceError(HEBREW_NAME_ERROR_HE, 'validation-error');
  }

  return {
    firstName: cleanFirst,
    lastName: cleanLast,
    displayName: `${cleanFirst} ${cleanLast}`,
  };
}

function mapUser(uid: string, data: Record<string, unknown>): User {
  const role: UserRole =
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
  const pwaInstalled = Boolean(data.pwaInstalled);
  const lastStandaloneOpenAt =
    (data.lastStandaloneOpenAt as Timestamp | null) ?? null;
  const guideAcknowledged =
    typeof data.guide_acknowledged === 'boolean' ? data.guide_acknowledged : true;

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
    pwaInstalled,
    lastStandaloneOpenAt,
    guide_acknowledged: guideAcknowledged,
  };
}

function sortUsersHebrew(users: User[]): User[] {
  return [...users].sort((a, b) =>
    a.display_name.localeCompare(b.display_name, 'he')
  );
}

export async function getUserById(uid: string): Promise<User | null> {
  const firestore = getDbOrThrow();
  try {
    const snap = await getDoc(doc(firestore, USERS_COLLECTION, uid));
    if (!snap.exists()) return null;
    return mapUser(snap.id, snap.data() as Record<string, unknown>);
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בטעינת פרטי המשתמש.')
    );
  }
}

export async function getAllUsers(): Promise<User[]> {
  const firestore = getDbOrThrow();
  try {
    const snap = await getDocs(collection(firestore, USERS_COLLECTION));
    return sortUsersHebrew(
      snap.docs.map((d) => mapUser(d.id, d.data() as Record<string, unknown>))
    );
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בטעינת רשימת המשתמשים.')
    );
  }
}

export function subscribeUsers(
  onData: (users: User[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, USERS_COLLECTION),
    (snap) => {
      const users = snap.docs.map((d) =>
        mapUser(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortUsersHebrew(users));
    },
    (err) => {
      if (onError) {
        onError(
          new Error(translateFirestoreError(err, 'שגיאה בטעינת רשימת המשתמשים.'))
        );
      }
    }
  );
}

export function subscribeUser(
  uid: string,
  onData: (user: User | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !uid) {
    onData(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, USERS_COLLECTION, uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData(mapUser(snap.id, snap.data() as Record<string, unknown>));
      }
    },
    (err) => {
      if (onError) {
        onError(new Error(translateFirestoreError(err, 'שגיאה בטעינת פרטי המשתמש.')));
      }
    }
  );
}

export async function updateUserRole(
  targetUid: string,
  newRole: UserRole,
  actingAdminUid: string
): Promise<void> {
  const firestore = getDbOrThrow();

  if (targetUid === actingAdminUid && newRole !== 'admin') {
    throw new AppServiceError(
      'לא ניתן להסיר לעצמך הרשאות מנהל מערכת.',
      'self-demote-blocked'
    );
  }

  try {
    const targetRef = doc(firestore, USERS_COLLECTION, targetUid);
    const snap = await getDoc(targetRef);
    if (!snap.exists()) {
      throw new AppServiceError('המשתמש המבוקש לא נמצא.', 'not-found');
    }

    const target = mapUser(snap.id, snap.data() as Record<string, unknown>);
    if (isBootstrapAdminEmail(target.email) && newRole !== 'admin') {
      throw new AppServiceError(
        `לא ניתן להסיר הרשאות מנהל מערכת ממנהל ראשי קבוע (${normalizeEmail(target.email)}).`,
        'bootstrap-admin-protected'
      );
    }

    await updateDoc(targetRef, { role: newRole });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון תפקיד המשתמש.')
    );
  }
}

export async function setUserActiveStatus(
  targetUid: string,
  isActive: boolean,
  actingAdminUid: string
): Promise<void> {
  const firestore = getDbOrThrow();

  if (targetUid === actingAdminUid && !isActive) {
    throw new AppServiceError(
      'לא ניתן להשבית את חשבון המנהל הפעיל שלך.',
      'self-deactivate-blocked'
    );
  }

  try {
    const targetRef = doc(firestore, USERS_COLLECTION, targetUid);
    const snap = await getDoc(targetRef);
    if (!snap.exists()) {
      throw new AppServiceError('המשתמש המבוקש לא נמצא.', 'not-found');
    }

    const target = mapUser(snap.id, snap.data() as Record<string, unknown>);
    if (isBootstrapAdminEmail(target.email) && !isActive) {
      throw new AppServiceError(
        `לא ניתן להשבית חשבון של מנהל ראשי קבוע (${normalizeEmail(target.email)}).`,
        'bootstrap-admin-protected'
      );
    }

    await updateDoc(targetRef, { is_active: isActive });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון סטטוס הפעילות של המשתמש.')
    );
  }
}

export async function bulkSetUsersActiveStatus(
  targetUids: string[],
  isActive: boolean,
  actingAdminUid: string
): Promise<{ updatedCount: number; skippedCount: number }> {
  const firestore = getDbOrThrow();
  const uniqueUids = Array.from(
    new Set(
      (Array.isArray(targetUids) ? targetUids : [])
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length > 0)
    )
  );

  if (uniqueUids.length === 0) {
    return { updatedCount: 0, skippedCount: 0 };
  }

  let updatedCount = 0;
  let skippedCount = 0;
  const eligibleUids: string[] = [];

  try {
    for (const uid of uniqueUids) {
      if (!isActive && uid === actingAdminUid) {
        skippedCount += 1;
        continue;
      }

      const targetRef = doc(firestore, USERS_COLLECTION, uid);
      const snap = await getDoc(targetRef);
      if (!snap.exists()) {
        skippedCount += 1;
        continue;
      }

      const target = mapUser(snap.id, snap.data() as Record<string, unknown>);
      if (!isActive && isBootstrapAdminEmail(target.email)) {
        skippedCount += 1;
        continue;
      }

      if (target.is_active === isActive) {
        skippedCount += 1;
        continue;
      }

      eligibleUids.push(uid);
    }

    const BATCH_LIMIT = 400;
    for (let i = 0; i < eligibleUids.length; i += BATCH_LIMIT) {
      const chunk = eligibleUids.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(firestore);
      for (const uid of chunk) {
        batch.update(doc(firestore, USERS_COLLECTION, uid), {
          is_active: isActive,
        });
      }
      await batch.commit();
      updatedCount += chunk.length;
    }

    return { updatedCount, skippedCount };
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(
        err,
        'שגיאה בעדכון סטטוס הפעילות של קבוצת המשתמשים.'
      )
    );
  }
}

export async function updateUserFullName(
  uid: string,
  firstName: string,
  lastName: string,
  graduationYear?: GraduationYear | null
): Promise<void> {
  const firestore = getDbOrThrow();
  const {
    firstName: cleanFirst,
    lastName: cleanLast,
    displayName,
  } = validateHebrewFullName(firstName, lastName);

  const patch: Record<string, unknown> = {
    display_name: displayName,
    first_name: cleanFirst,
    last_name: cleanLast,
    profile_completed: true,
  };

  if (graduationYear !== undefined) {
    patch.graduation_year = normalizeGraduationYear(graduationYear);
  }

  try {
    await updateDoc(doc(firestore, USERS_COLLECTION, uid), patch);
    void import('./aquariumsService')
      .then((m) => m.syncUserDisplayNameOnAquariums(uid))
      .catch(() => {
        // Non-blocking Smart TV name cache sync
      });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון שם המשתמש.')
    );
  }
}

export async function updateUserDisplayName(
  uid: string,
  displayName: string
): Promise<void> {
  const firestore = getDbOrThrow();
  const cleanName = displayName.trim();
  if (!cleanName) {
    throw new AppServiceError('שם התצוגה אינו יכול להיות ריק.', 'validation-error');
  }
  try {
    await updateDoc(doc(firestore, USERS_COLLECTION, uid), {
      display_name: cleanName,
    });
    void import('./aquariumsService')
      .then((m) => m.syncUserDisplayNameOnAquariums(uid))
      .catch(() => {
        // Non-blocking Smart TV name cache sync
      });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון שם המשתמש.')
    );
  }
}

export const MAX_USER_FCM_TOKENS = 10;

/**
 * Saves an FCM Web Push registration token for a user, capped at 10 unique tokens.
 */
export async function saveUserFcmToken(
  uid: string,
  token: string
): Promise<void> {
  const cleanToken = token.trim();
  if (!uid || !cleanToken || cleanToken.length > 512) {
    throw new AppServiceError('מזהה ההתראות של המכשיר אינו תקין.', 'validation-error');
  }

  const firestore = getDbOrThrow();
  const userRef = doc(firestore, USERS_COLLECTION, uid);
  try {
    const snap = await getDoc(userRef);
    const existingRaw = snap.exists()
      ? (snap.data() as Record<string, unknown>).fcmTokens
      : [];
    const existingTokens = Array.isArray(existingRaw)
      ? existingRaw
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim())
          .filter((t) => t.length > 0 && t !== cleanToken)
      : [];
    const nextTokens = [...existingTokens, cleanToken].slice(-MAX_USER_FCM_TOKENS);

    await updateDoc(userRef, {
      fcmTokens: nextTokens,
      notificationsEnabled: true,
      lastTokenUpdate: serverTimestamp(),
    });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בשמירת הגדרת ההתראות למכשיר.')
    );
  }
}

/**
 * Removes an FCM token from the user's profile and optionally marks notifications disabled.
 */
export async function removeUserFcmToken(
  uid: string,
  token: string,
  disableFlag = false
): Promise<void> {
  if (!uid) return;
  const firestore = getDbOrThrow();
  const cleanToken = token.trim();
  const patch: Record<string, unknown> = {
    lastTokenUpdate: serverTimestamp(),
  };
  if (cleanToken) {
    patch.fcmTokens = arrayRemove(cleanToken);
  }
  if (disableFlag) {
    patch.notificationsEnabled = false;
  }

  try {
    await updateDoc(doc(firestore, USERS_COLLECTION, uid), patch);
    void import('./aquariumsService')
      .then((m) => m.syncUserDisplayNameOnAquariums(uid))
      .catch(() => {
        // Non-blocking Smart TV name cache sync
      });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון הגדרת ההתראות למכשיר.')
    );
  }
}

/**
 * Records that the user opened or installed the app from their mobile Home Screen (PWA standalone mode).
 */
export async function recordUserPwaInstalled(uid: string): Promise<void> {
  if (!uid || !db) return;
  try {
    await updateDoc(doc(db, USERS_COLLECTION, uid), {
      pwaInstalled: true,
      lastStandaloneOpenAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal telemetry: never block app usage.
  }
}

/**
 * Marks that a newly registered user has read and acknowledged the role user guide before first use.
 */
export async function acknowledgeUserGuide(uid: string): Promise<void> {
  if (!uid) return;
  const firestore = getDbOrThrow();
  try {
    await updateDoc(doc(firestore, USERS_COLLECTION, uid), {
      guide_acknowledged: true,
    });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בשמירת אישור קריאת המדריך. נסו שוב.')
    );
  }
}
