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
import { BOOTSTRAP_ADMIN_EMAIL, type User, type UserRole } from '../types/models';
import { AppServiceError, translateFirestoreError } from './errors';
import { normalizeEmail } from './permissions';

export const USERS_COLLECTION = 'users';

function mapUser(uid: string, data: Record<string, unknown>): User {
  const role: UserRole =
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
    if (normalizeEmail(target.email) === BOOTSTRAP_ADMIN_EMAIL && newRole !== 'admin') {
      throw new AppServiceError(
        `לא ניתן להסיר הרשאות מנהל מערכת מהחשבון הראשי (${BOOTSTRAP_ADMIN_EMAIL}).`,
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
    if (normalizeEmail(target.email) === BOOTSTRAP_ADMIN_EMAIL && !isActive) {
      throw new AppServiceError(
        `לא ניתן להשבית את חשבון המנהל הראשי (${BOOTSTRAP_ADMIN_EMAIL}).`,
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
