import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, getDbOrThrow } from '../lib/firebase';
import type { User, UserRole } from '../types/models';
import { AppServiceError, translateFirestoreError } from './errors';
import { isBootstrapAdminEmail, normalizeEmail } from './permissions';

export const USERS_COLLECTION = 'users';

export const HEBREW_NAME_ERROR_HE =
  'יש להזין שם פרטי ושם משפחה באותיות עברית בלבד (לפחות 2 אותיות בכל שדה).';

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

  return {
    uid,
    display_name:
      typeof data.display_name === 'string' && data.display_name.trim()
        ? data.display_name
        : 'משתמש',
    ...(firstName !== undefined ? { first_name: firstName } : {}),
    ...(lastName !== undefined ? { last_name: lastName } : {}),
    profile_completed: profileCompleted,
    email: typeof data.email === 'string' ? data.email : '',
    role,
    is_active: typeof data.is_active === 'boolean' ? data.is_active : true,
    created_at: (data.created_at as Timestamp | null) ?? null,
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

export async function updateUserFullName(
  uid: string,
  firstName: string,
  lastName: string
): Promise<void> {
  const firestore = getDbOrThrow();
  const {
    firstName: cleanFirst,
    lastName: cleanLast,
    displayName,
  } = validateHebrewFullName(firstName, lastName);
  try {
    await updateDoc(doc(firestore, USERS_COLLECTION, uid), {
      display_name: displayName,
      first_name: cleanFirst,
      last_name: cleanLast,
      profile_completed: true,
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
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון שם המשתמש.')
    );
  }
}
