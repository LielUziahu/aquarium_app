import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, getDbOrThrow } from '../lib/firebase';
import type {
  Aquarium,
  CreateIssueReportInput,
  CreateIssueResult,
  IssueReport,
  IssueStatus,
  SystemSettings,
  UpdateIssueStatusInput,
  User,
} from '../types/models';
import { toMillis } from '../utils/israelTime';
import { InFlightActionGuard, isBrowserOffline } from './careLogsService';
import { AppServiceError, translateFirestoreError } from './errors';
import { triggerInstantIssueAlertEmail } from './instantEmailService';
import {
  collectActiveAdminAndTeacherUids,
  enqueueTargetedPushNotification,
} from './pushNotificationsService';
import {
  canEditOrDeleteCareLogs,
  canManageIssues,
  canReportIssue,
} from './permissions';

export const ISSUES_COLLECTION = 'issue_reports';
export const MAX_ISSUE_PHOTO_DATA_URL_LENGTH = 280_000;

export function getIssueAlertWebhookUrl(): string | null {
  const env = (
    import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  ).env;
  const raw = env?.VITE_ISSUE_ALERT_WEBHOOK_URL;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function fireIssueAlertWebhook(payload: {
  issueId: string;
  aquariumId: string;
  aquariumName: string;
  location: string;
  reportedByName: string;
  description: string;
  hasPhoto: boolean;
  appUrl: string;
}): void {
  const webhookUrl = getIssueAlertWebhookUrl();
  if (!webhookUrl || typeof fetch !== 'function') return;
  try {
    void fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Best-effort instant alert webhook; never block or fail the Firestore write.
    });
  } catch {
    // Ignore invalid webhook URL or restricted environment fetch errors.
  }
}

const VALID_ISSUE_PHOTO_PATTERN =
  /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function validateIssuePhotoDataUrl(
  photo: string | null | undefined
): string | null {
  if (photo === null || photo === undefined) return null;
  const trimmed = photo.trim();
  if (!trimmed) return null;
  if (!VALID_ISSUE_PHOTO_PATTERN.test(trimmed)) {
    throw new AppServiceError(
      'פורמט התמונה אינו נתמך. יש לבחור תמונה תקינה בפורמט JPEG, PNG או WebP.',
      'validation-error'
    );
  }
  if (trimmed.length > MAX_ISSUE_PHOTO_DATA_URL_LENGTH) {
    throw new AppServiceError(
      'התמונה גדולה מדי לשמירה. נסו לצלם או לבחור תמונה קטנה יותר.',
      'validation-error'
    );
  }
  return trimmed;
}

export const issueReportInFlightGuard = new InFlightActionGuard();

function mapIssueReport(id: string, data: Record<string, unknown>): IssueReport {
  const status: IssueStatus =
    data.status === 'resolved' || data.status === 'in_progress' || data.status === 'open'
      ? data.status
      : 'open';

  const photoDataUrl =
    typeof data.photo_data_url === 'string' &&
    data.photo_data_url.startsWith('data:image/')
      ? data.photo_data_url
      : null;

  return {
    id,
    aquarium_id: typeof data.aquarium_id === 'string' ? data.aquarium_id : '',
    reported_by_user_id:
      typeof data.reported_by_user_id === 'string' ? data.reported_by_user_id : '',
    reported_by_name:
      typeof data.reported_by_name === 'string' && data.reported_by_name.trim()
        ? data.reported_by_name
        : 'משתמש',
    description: typeof data.description === 'string' ? data.description : '',
    photo_data_url: photoDataUrl,
    reported_at: (data.reported_at as Timestamp | null) ?? null,
    status,
    resolved_by_user_id:
      typeof data.resolved_by_user_id === 'string' && data.resolved_by_user_id.trim()
        ? data.resolved_by_user_id
        : null,
    resolved_at: (data.resolved_at as Timestamp | null) ?? null,
    resolution_note:
      typeof data.resolution_note === 'string' && data.resolution_note.trim()
        ? data.resolution_note
        : null,
  };
}

function sortIssuesNewestFirst(issues: IssueReport[]): IssueReport[] {
  return [...issues].sort((a, b) => toMillis(b.reported_at) - toMillis(a.reported_at));
}

export function subscribeIssuesForAquarium(
  aquariumId: string,
  onData: (issues: IssueReport[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !aquariumId) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, ISSUES_COLLECTION),
    where('aquarium_id', '==', aquariumId)
  );

  return onSnapshot(
    q,
    (snap) => {
      const issues = snap.docs.map((d) =>
        mapIssueReport(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortIssuesNewestFirst(issues));
    },
    (err) => {
      if (onError) {
        onError(new Error(translateFirestoreError(err, 'שגיאה בטעינת דיווחי התקלות.')));
      }
    }
  );
}

/**
 * Real-time subscription to all open and in-progress malfunction reports across the system.
 */
export function subscribeOpenIssues(
  onData: (issues: IssueReport[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, ISSUES_COLLECTION),
    where('status', 'in', ['open', 'in_progress'])
  );

  return onSnapshot(
    q,
    (snap) => {
      const issues = snap.docs.map((d) =>
        mapIssueReport(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortIssuesNewestFirst(issues));
    },
    (err) => {
      if (onError) {
        onError(
          new Error(translateFirestoreError(err, 'שגיאה בטעינת התקלות הפתוחות.'))
        );
      }
    }
  );
}

/**
 * Real-time subscription to open/in-progress issues scoped safely for any user role.
 * Teachers/Admins (or students when students_view_all_aquariums is true) subscribe globally;
 * restricted students subscribe only to their visible aquariumIds (chunked by 4 to stay well under Firestore Rules' 10-read limit).
 */
export function subscribeOpenIssuesForUser(
  options: {
    user: User;
    settings: SystemSettings;
    aquariumIds: string[];
  },
  onData: (issues: IssueReport[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const { user, settings, aquariumIds } = options;
  if (
    user.role === 'admin' ||
    user.role === 'teacher' ||
    user.role === 'duty' ||
    settings.students_view_all_aquariums
  ) {
    return subscribeOpenIssues(onData, onError);
  }

  if (!db) {
    onData([]);
    return () => {};
  }

  const uniqueIds = Array.from(new Set(aquariumIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    onData([]);
    return () => {};
  }

  // Keep chunks <= 4 so Firestore Security Rules stay well under the 10-read per-query limit
  // (users/{uid} + system_settings/default + up to 4 aquariums/{id}).
  const chunks: string[][] = [];
  for (let i = 0; i < uniqueIds.length; i += 4) {
    chunks.push(uniqueIds.slice(i, i + 4));
  }

  const resultsByChunk = new Map<number, IssueReport[]>();
  const emitMerged = () => {
    const merged: IssueReport[] = [];
    resultsByChunk.forEach((list) => merged.push(...list));
    onData(sortIssuesNewestFirst(merged));
  };

  const unsubs = chunks.map((chunk, idx) => {
    const q = query(
      collection(db!, ISSUES_COLLECTION),
      where('aquarium_id', 'in', chunk)
    );
    return onSnapshot(
      q,
      (snap) => {
        const openOnly = snap.docs
          .map((d) => mapIssueReport(d.id, d.data() as Record<string, unknown>))
          .filter((issue) => issue.status === 'open' || issue.status === 'in_progress');
        resultsByChunk.set(idx, openOnly);
        emitMerged();
      },
      (err) => {
        if (onError) {
          onError(
            new Error(translateFirestoreError(err, 'שגיאה בטעינת התקלות הפתוחות.'))
          );
        }
      }
    );
  });

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export function subscribeAllIssues(
  onData: (issues: IssueReport[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, ISSUES_COLLECTION),
    orderBy('reported_at', 'desc')
  );

  return onSnapshot(
    q,
    (snap) => {
      const issues = snap.docs.map((d) =>
        mapIssueReport(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortIssuesNewestFirst(issues));
    },
    (err) => {
      if (onError) {
        onError(new Error(translateFirestoreError(err, 'שגיאה בטעינת כל התקלות.')));
      }
    }
  );
}

/**
 * Creates a malfunction report completely decoupled from CareLogs and daily schedules.
 * Works even when no care log exists or the aquarium is not scheduled for today.
 */
export async function createIssueReport(
  input: CreateIssueReportInput,
  currentUser: User,
  aquarium: Aquarium
): Promise<CreateIssueResult> {
  if (aquarium.status !== 'active') {
    throw new AppServiceError(
      'לא ניתן לדווח על תקלה באקווריום סגור.',
      'aquarium-closed'
    );
  }

  if (!canReportIssue(currentUser, aquarium)) {
    throw new AppServiceError(
      'אין לך הרשאה לדווח על תקלה באקווריום זה.',
      'permission-denied'
    );
  }

  const description = input.description.trim();
  if (!description) {
    throw new AppServiceError(
      'יש לבחור תקלה מהרשימה או להזין תיאור תקלה.',
      'validation-error'
    );
  }

  const cleanPhoto = validateIssuePhotoDataUrl(input.photo_data_url);

  const lockKey = `${aquarium.id}:${currentUser.uid}:${description}:${cleanPhoto ? 'photo' : 'text'}`;
  return issueReportInFlightGuard.runOnce(lockKey, async () => {
    const firestore = getDbOrThrow();
    try {
      const newRef = doc(collection(firestore, ISSUES_COLLECTION));
      const payload = {
        id: newRef.id,
        aquarium_id: aquarium.id,
        reported_by_user_id: currentUser.uid,
        reported_by_name: currentUser.display_name,
        description,
        photo_data_url: cleanPhoto,
        reported_at: serverTimestamp(),
        status: 'open' as const,
        resolved_by_user_id: null,
        resolved_at: null,
        resolution_note: null,
      };

      const createdIssue: IssueReport = {
        id: newRef.id,
        aquarium_id: aquarium.id,
        reported_by_user_id: currentUser.uid,
        reported_by_name: currentUser.display_name,
        description,
        photo_data_url: cleanPhoto,
        reported_at: null,
        status: 'open',
        resolved_by_user_id: null,
        resolved_at: null,
        resolution_note: null,
      };

      if (isBrowserOffline()) {
        // Queue locally in Firestore persistent cache without hanging on server ack.
        void setDoc(newRef, payload).catch(() => {
          // Firestore automatically syncs queued writes when connectivity returns.
        });
        return { ...createdIssue, queuedOffline: true };
      }

      try {
        await setDoc(newRef, payload);

        const baseAppUrl =
          typeof window !== 'undefined' && window.location
            ? `${window.location.origin}${window.location.pathname}`
            : '';
        const appUrl = baseAppUrl
          ? `${baseAppUrl}#/aquariums/${aquarium.id}`
          : '';
        fireIssueAlertWebhook({
          issueId: newRef.id,
          aquariumId: aquarium.id,
          aquariumName: aquarium.code_or_name,
          location: aquarium.location?.trim() ?? '',
          reportedByName: currentUser.display_name,
          description,
          hasPhoto: Boolean(cleanPhoto),
          appUrl,
        });

        void triggerInstantIssueAlertEmail({
          issueId: newRef.id,
          aquarium,
          reportedByName: currentUser.display_name,
          description,
          appUrl: baseAppUrl || 'https://lieluziahu.github.io/aquarium_app/',
        });

        void (async () => {
          const recipientUids = await collectActiveAdminAndTeacherUids(
            aquarium.teacher_ids,
            true
          );
          if (recipientUids.length === 0) return;
          const locationPrefix = aquarium.location?.trim()
            ? ` (${aquarium.location.trim()})`
            : '';
          await enqueueTargetedPushNotification({
            recipientUids,
            title: `תקלה חדשה: ${aquarium.code_or_name}`,
            body: `${description}${locationPrefix} — דווח ע״י ${currentUser.display_name}`,
            url: `#/aquariums/${aquarium.id}`,
            type: 'issue_alert',
            aquariumId: aquarium.id,
            createdByUid: currentUser.uid,
          });
        })();

        return createdIssue;
      } catch (writeErr) {
        const code =
          typeof writeErr === 'object' && writeErr !== null && 'code' in writeErr
            ? String((writeErr as { code?: unknown }).code)
            : '';
        if (code === 'unavailable' || isBrowserOffline()) {
          void setDoc(newRef, payload).catch(() => {});
          return { ...createdIssue, queuedOffline: true };
        }
        throw writeErr;
      }
    } catch (err) {
      throw new AppServiceError(
        translateFirestoreError(err, 'שגיאה בשליחת דיווח התקלה. נסו שוב.')
      );
    }
  });
}

export async function updateIssueStatus(
  issueId: string,
  updates: UpdateIssueStatusInput,
  currentUser: User
): Promise<void> {
  if (!canManageIssues(currentUser)) {
    throw new AppServiceError(
      'רק מורה או מנהל מערכת יכולים לעדכן סטטוס תקלה.',
      'permission-denied'
    );
  }

  const resolutionNote =
    updates.resolution_note !== undefined
      ? updates.resolution_note && updates.resolution_note.trim()
        ? updates.resolution_note.trim()
        : null
      : undefined;

  const patch: Record<string, unknown> = {
    status: updates.status,
  };

  if (resolutionNote !== undefined) {
    patch.resolution_note = resolutionNote;
  }

  if (updates.status === 'resolved') {
    patch.resolved_by_user_id = currentUser.uid;
    patch.resolved_at = serverTimestamp();
  } else {
    patch.resolved_by_user_id = null;
    patch.resolved_at = null;
  }

  const firestore = getDbOrThrow();
  try {
    await updateDoc(doc(firestore, ISSUES_COLLECTION, issueId), patch);
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון סטטוס התקלה. נסו שוב.')
    );
  }
}

export async function deleteIssueReportByAdmin(
  issueId: string,
  adminUser: User
): Promise<void> {
  if (!canEditOrDeleteCareLogs(adminUser)) {
    throw new AppServiceError(
      'רק מנהל מערכת יכול למחוק דיווח תקלה.',
      'permission-denied'
    );
  }

  const firestore = getDbOrThrow();
  try {
    await deleteDoc(doc(firestore, ISSUES_COLLECTION, issueId));
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה במחיקת דיווח התקלה.')
    );
  }
}
