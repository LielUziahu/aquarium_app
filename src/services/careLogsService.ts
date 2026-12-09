import {
  collection,
  deleteDoc,
  doc,
  getDocFromCache,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentReference,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, getDbOrThrow } from '../lib/firebase';
import {
  CLEANING_ACTION_TYPE,
  type Aquarium,
  type CareLog,
  type CreateCareLogInput,
  type LogCareResult,
  type SystemSettings,
  type UpdateCareLogInput,
  type User,
} from '../types/models';
import { getIsraelDateKey, toMillis } from '../utils/israelTime';
import { evaluateTemperatureRange, formatTempRangeLabel } from '../utils/tempRange';
import { AppServiceError, translateFirestoreError } from './errors';
import { triggerInstantTempAlertEmail } from './instantEmailService';
import {
  collectActiveAdminAndTeacherUids,
  enqueueTargetedPushNotification,
} from './pushNotificationsService';
import {
  canEditOrDeleteCareLogs,
  canLogCare,
  getAquariumDailyFeedingsCount,
} from './permissions';

export const CARE_LOGS_COLLECTION = 'care_logs';

/**
 * Returns true when running in a browser that currently reports no network connectivity.
 */
export function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isUnavailableError(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return (error as { code?: unknown }).code === 'unavailable';
  }
  return false;
}

/**
 * Deterministic Firestore document ID for an aquarium's primary daily care log (slot 1).
 * Prevents duplicate writes across rapid double-taps, retries, or simultaneous group clicks.
 */
export function buildDailyCareLogDocId(aquariumId: string, dateKey: string): string {
  return `${aquariumId}__${dateKey}`;
}

/**
 * Deterministic Firestore document ID for multi-feeding daily slots:
 * - slotIndex <= 1 -> `${aquariumId}__${dateKey}` (backward compatible)
 * - slotIndex >= 2 -> `${aquariumId}__${dateKey}__${slotIndex}`
 */
export function buildDailyCareLogSlotDocId(
  aquariumId: string,
  dateKey: string,
  slotIndex: number
): string {
  if (slotIndex <= 1) {
    return buildDailyCareLogDocId(aquariumId, dateKey);
  }
  return `${aquariumId}__${dateKey}__${Math.floor(slotIndex)}`;
}

/**
 * Deterministic Firestore document ID for an aquarium's daily cleaning log.
 * Completely independent from feeding slot IDs so cleaning never blocks or counts toward feeding.
 */
export function buildDailyCleaningLogDocId(
  aquariumId: string,
  dateKey: string
): string {
  return `${aquariumId}__${dateKey}__clean`;
}

/**
 * Returns true if the care log represents a tank cleaning action rather than a feeding/treatment.
 */
export function isCleaningCareLog(
  log: Pick<CareLog, 'action_type' | 'id'>
): boolean {
  return (
    log.action_type === CLEANING_ACTION_TYPE || log.id.endsWith('__clean')
  );
}

/**
 * Pure client-side in-flight lock guard that coalesces concurrent calls for the same key
 * so rapid double-taps never fire duplicate writes.
 */
export class InFlightActionGuard {
  private readonly locks = new Map<string, Promise<unknown>>();

  has(key: string): boolean {
    return this.locks.has(key);
  }

  runOnce<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.locks.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }

    const promise = fn().finally(() => {
      if (this.locks.get(key) === promise) {
        this.locks.delete(key);
      }
    });

    this.locks.set(key, promise);
    return promise;
  }

  clear(): void {
    this.locks.clear();
  }
}

export const careLogInFlightGuard = new InFlightActionGuard();

function mapCareLog(id: string, data: Record<string, unknown>): CareLog {
  return {
    id,
    aquarium_id: typeof data.aquarium_id === 'string' ? data.aquarium_id : '',
    user_id: typeof data.user_id === 'string' ? data.user_id : '',
    user_display_name:
      typeof data.user_display_name === 'string' && data.user_display_name.trim()
        ? data.user_display_name
        : 'משתמש',
    action_type: typeof data.action_type === 'string' ? data.action_type : 'טיפול',
    date_key: typeof data.date_key === 'string' ? data.date_key : '',
    performed_at: (data.performed_at as Timestamp | null) ?? null,
    temperature_c:
      typeof data.temperature_c === 'number' && Number.isFinite(data.temperature_c)
        ? data.temperature_c
        : null,
    note: typeof data.note === 'string' && data.note.trim() ? data.note : null,
    updated_by_admin_id:
      typeof data.updated_by_admin_id === 'string' && data.updated_by_admin_id.trim()
        ? data.updated_by_admin_id
        : null,
    updated_at: (data.updated_at as Timestamp | null) ?? null,
  };
}

function sortCareLogsNewestFirst(logs: CareLog[]): CareLog[] {
  return [...logs].sort((a, b) => {
    const diff = toMillis(b.performed_at) - toMillis(a.performed_at);
    if (diff !== 0) return diff;
    return b.date_key.localeCompare(a.date_key);
  });
}

export function subscribeCareLogsForAquarium(
  aquariumId: string,
  onData: (logs: CareLog[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !aquariumId) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, CARE_LOGS_COLLECTION),
    where('aquarium_id', '==', aquariumId)
  );

  return onSnapshot(
    q,
    (snap) => {
      const logs = snap.docs.map((d) =>
        mapCareLog(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortCareLogsNewestFirst(logs));
    },
    (err) => {
      if (onError) {
        onError(
          new Error(translateFirestoreError(err, 'שגיאה בטעינת היסטוריית הטיפולים.'))
        );
      }
    }
  );
}

export function subscribeCareLogsForAquariumOnDate(
  aquariumId: string,
  dateKey: string,
  onData: (logs: CareLog[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !aquariumId || !dateKey) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, CARE_LOGS_COLLECTION),
    where('aquarium_id', '==', aquariumId),
    where('date_key', '==', dateKey)
  );

  return onSnapshot(
    q,
    (snap) => {
      const logs = snap.docs.map((d) =>
        mapCareLog(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortCareLogsNewestFirst(logs));
    },
    (err) => {
      if (onError) {
        onError(
          new Error(translateFirestoreError(err, 'שגיאה בטעינת סטטוס הטיפול להיום.'))
        );
      }
    }
  );
}

export function subscribeCareLogsByDate(
  dateKey: string,
  onData: (logs: CareLog[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !dateKey) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, CARE_LOGS_COLLECTION),
    where('date_key', '==', dateKey)
  );

  return onSnapshot(
    q,
    (snap) => {
      const logs = snap.docs.map((d) =>
        mapCareLog(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortCareLogsNewestFirst(logs));
    },
    (err) => {
      if (onError) {
        onError(
          new Error(translateFirestoreError(err, 'שגיאה בטעינת יומן הטיפולים היומי.'))
        );
      }
    }
  );
}

/**
 * Role-safe subscription to care logs for a given dateKey across visible aquariums.
 */
export function subscribeCareLogsByDateForUser(
  options: {
    user: User;
    settings: SystemSettings;
    aquariumIds: string[];
    dateKey: string;
  },
  onData: (logs: CareLog[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const { user, settings, aquariumIds, dateKey } = options;
  if (
    user.role === 'admin' ||
    user.role === 'teacher' ||
    user.role === 'duty' ||
    settings.students_view_all_aquariums
  ) {
    return subscribeCareLogsByDate(dateKey, onData, onError);
  }

  if (!db || !dateKey) {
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

  const resultsByChunk = new Map<number, CareLog[]>();
  const emitMerged = () => {
    const merged: CareLog[] = [];
    resultsByChunk.forEach((list) => merged.push(...list));
    onData(sortCareLogsNewestFirst(merged));
  };

  const unsubs = chunks.map((chunk, idx) => {
    const q = query(
      collection(db!, CARE_LOGS_COLLECTION),
      where('aquarium_id', 'in', chunk),
      where('date_key', '==', dateKey)
    );
    return onSnapshot(
      q,
      (snap) => {
        const logs = snap.docs.map((d) =>
          mapCareLog(d.id, d.data() as Record<string, unknown>)
        );
        resultsByChunk.set(idx, logs);
        emitMerged();
      },
      (err) => {
        if (onError) {
          onError(
            new Error(translateFirestoreError(err, 'שגיאה בטעינת יומן הטיפולים היומי.'))
          );
        }
      }
    );
  });

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export function subscribeAllCareLogs(
  onData: (logs: CareLog[]) => void,
  onError?: (error: Error) => void,
  maxLimit = 1000
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, CARE_LOGS_COLLECTION),
    orderBy('performed_at', 'desc'),
    limit(maxLimit)
  );

  return onSnapshot(
    q,
    (snap) => {
      const logs = snap.docs.map((d) =>
        mapCareLog(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortCareLogsNewestFirst(logs));
    },
    (err) => {
      if (onError) {
        onError(
          new Error(translateFirestoreError(err, 'שגיאה בטעינת יומן הטיפולים.'))
        );
      }
    }
  );
}

export async function getCareLogsForAquariumOnDate(
  aquariumId: string,
  dateKey: string = getIsraelDateKey()
): Promise<CareLog[]> {
  const firestore = getDbOrThrow();
  try {
    const q = query(
      collection(firestore, CARE_LOGS_COLLECTION),
      where('aquarium_id', '==', aquariumId),
      where('date_key', '==', dateKey)
    );
    const snap = await getDocs(q);
    return sortCareLogsNewestFirst(
      snap.docs.map((d) => mapCareLog(d.id, d.data() as Record<string, unknown>))
    );
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בבדיקת תיעוד הטיפול להיום.')
    );
  }
}

/**
 * Logs a care action (feeding/treatment) with:
 * 1. Client-side in-flight lock preventing duplicate writes on rapid double-taps.
 * 2. Atomic Firestore transaction on deterministic ID `${aquariumId}__${dateKey}`
 *    preventing duplicate primary daily logs across devices/retries.
 */
export async function logCareAction(
  input: CreateCareLogInput,
  currentUser: User,
  aquarium: Aquarium
): Promise<LogCareResult> {
  if (aquarium.status !== 'active') {
    throw new AppServiceError(
      'לא ניתן לתעד פעולה באקווריום סגור. להתחלת ניסוי חדש יש ליצור אקווריום חדש.',
      'aquarium-closed'
    );
  }

  if (!canLogCare(currentUser, aquarium)) {
    throw new AppServiceError(
      'אין לך הרשאה לתעד טיפול או האכלה באקווריום זה.',
      'permission-denied'
    );
  }

  const actionType = (input.action_type || aquarium.action_type).trim();
  if (!actionType) {
    throw new AppServiceError('יש לבחור סוג פעולה לתיעוד.', 'validation-error');
  }

  const dateKey = input.date_key?.trim() || getIsraelDateKey();
  const note = input.note?.trim() ? input.note.trim() : null;
  let temperatureC: number | null = null;
  if (input.temperature_c !== undefined && input.temperature_c !== null) {
    if (
      typeof input.temperature_c !== 'number' ||
      !Number.isFinite(input.temperature_c) ||
      input.temperature_c < -10 ||
      input.temperature_c > 60
    ) {
      throw new AppServiceError(
        'יש להזין טמפרטורה תקינה במעלות צלזיוס (בין 10- ל-60).',
        'validation-error'
      );
    }
    temperatureC = Math.round(input.temperature_c * 10) / 10;
  }
  const allowAdditional = Boolean(input.allowAdditionalToday);
  const dailyTarget = getAquariumDailyFeedingsCount(aquarium);

  const lockKey = allowAdditional
    ? `${aquarium.id}:${dateKey}:${currentUser.uid}:extra:${input.idempotencyKey ?? 'default'}`
    : `${aquarium.id}:${dateKey}:primary`;

  return careLogInFlightGuard.runOnce(lockKey, async () => {
    const firestore = getDbOrThrow();

    const makePayload = (docId: string) => ({
      id: docId,
      aquarium_id: aquarium.id,
      user_id: currentUser.uid,
      user_display_name: currentUser.display_name,
      action_type: actionType,
      date_key: dateKey,
      performed_at: serverTimestamp(),
      ...(temperatureC !== null ? { temperature_c: temperatureC } : {}),
      note,
      updated_by_admin_id: null,
    });

    const makeOptimisticLog = (docId: string): CareLog => ({
      id: docId,
      aquarium_id: aquarium.id,
      user_id: currentUser.uid,
      user_display_name: currentUser.display_name,
      action_type: actionType,
      date_key: dateKey,
      performed_at: null,
      temperature_c: temperatureC,
      note,
      updated_by_admin_id: null,
    });

    const maybeTriggerOutOfRangeTempAlert = (result: LogCareResult) => {
      if (!result.created || result.queuedOffline || temperatureC === null) {
        return;
      }
      const rangeStatus = evaluateTemperatureRange(temperatureC, aquarium);
      if (!rangeStatus.outOfRange) return;
      const baseAppUrl =
        typeof window !== 'undefined' && window.location
          ? `${window.location.origin}${window.location.pathname}`
          : 'https://lieluziahu.github.io/aquarium_app/';
      void triggerInstantTempAlertEmail({
        aquarium,
        temperatureC,
        rangeStatus,
        recordedByName: currentUser.display_name,
        appUrl: baseAppUrl,
      });

      const rangeLabel = formatTempRangeLabel(rangeStatus.min, rangeStatus.max);
      void (async () => {
        const recipientUids = await collectActiveAdminAndTeacherUids(
          aquarium.teacher_ids,
          true
        );
        if (recipientUids.length === 0) return;
        const rangeInfo = rangeLabel ? ` (טווח תקין: ${rangeLabel})` : '';
        await enqueueTargetedPushNotification({
          recipientUids,
          title: `חריגת טמפרטורה: ${aquarium.code_or_name}`,
          body: `נמדדו ${temperatureC}°C${rangeInfo} — נרשם ע״י ${currentUser.display_name}`,
          url: `#/aquariums/${aquarium.id}`,
          type: 'temp_alert',
          aquariumId: aquarium.id,
          createdByUid: currentUser.uid,
        });
      })();
    };

    try {
      // Explicit extra log override (admin/special case)
      if (allowAdditional) {
        const targetDocId = input.idempotencyKey
          ? `${aquarium.id}__${dateKey}__${input.idempotencyKey}`
          : doc(collection(firestore, CARE_LOGS_COLLECTION)).id;
        const logRef = doc(firestore, CARE_LOGS_COLLECTION, targetDocId);
        const payload = makePayload(targetDocId);
        const optimisticLog = makeOptimisticLog(targetDocId);

        const queueExtraOffline = async (
          ref: DocumentReference
        ): Promise<LogCareResult> => {
          try {
            const cachedSnap = await getDocFromCache(ref);
            if (cachedSnap.exists()) {
              return {
                log: mapCareLog(
                  cachedSnap.id,
                  cachedSnap.data() as Record<string, unknown>
                ),
                created: false,
                alreadyLoggedToday: true,
                dailyTarget,
              };
            }
          } catch {
            // Not in local cache yet
          }

          void setDoc(ref, payload).catch(() => {});
          return {
            log: optimisticLog,
            created: true,
            alreadyLoggedToday: false,
            queuedOffline: true,
            dailyTarget,
          };
        };

        if (isBrowserOffline()) {
          return queueExtraOffline(logRef);
        }

        try {
          const extraResult = await runTransaction(firestore, async (tx) => {
            const existingSnap = await tx.get(logRef);
            if (existingSnap.exists()) {
              return {
                log: mapCareLog(
                  existingSnap.id,
                  existingSnap.data() as Record<string, unknown>
                ),
                created: false,
                alreadyLoggedToday: true,
                dailyTarget,
              } satisfies LogCareResult;
            }
            tx.set(logRef, payload);
            return {
              log: optimisticLog,
              created: true,
              alreadyLoggedToday: false,
              dailyTarget,
            } satisfies LogCareResult;
          });
          maybeTriggerOutOfRangeTempAlert(extraResult);
          return extraResult;
        } catch (txErr) {
          if (isUnavailableError(txErr) || isBrowserOffline()) {
            return queueExtraOffline(logRef);
          }
          throw txErr;
        }
      }

      // Standard deterministic multi-feeding daily slots (1..dailyTarget)
      const slotEntries = Array.from({ length: dailyTarget }, (_, index) => {
        const slotIndex = index + 1;
        const docId = buildDailyCareLogSlotDocId(aquarium.id, dateKey, slotIndex);
        return {
          slotIndex,
          docId,
          ref: doc(firestore, CARE_LOGS_COLLECTION, docId),
        };
      });

      const queueSlotsOffline = async (): Promise<LogCareResult> => {
        let existingCount = 0;
        let lastExistingLog: CareLog | null = null;
        let nextMissingSlot: (typeof slotEntries)[number] | null = null;

        for (const entry of slotEntries) {
          let existsInCache = false;
          try {
            const cachedSnap = await getDocFromCache(entry.ref);
            if (cachedSnap.exists()) {
              const mapped = mapCareLog(
                cachedSnap.id,
                cachedSnap.data() as Record<string, unknown>
              );
              if (!isCleaningCareLog(mapped)) {
                existsInCache = true;
                existingCount += 1;
                lastExistingLog = mapped;
              }
            }
          } catch {
            // Slot not present in local cache
          }
          if (!existsInCache && !nextMissingSlot) {
            nextMissingSlot = entry;
          }
        }

        if (!nextMissingSlot && lastExistingLog) {
          return {
            log: lastExistingLog,
            created: false,
            alreadyLoggedToday: true,
            completedCountToday: existingCount,
            dailyTarget,
          };
        }

        const chosen = nextMissingSlot ?? slotEntries[0];
        const payload = makePayload(chosen.docId);
        const optimisticLog = makeOptimisticLog(chosen.docId);

        // Fire-and-forget into Firestore persistent cache so the write commits locally
        // immediately (updating local onSnapshot listeners) and syncs when back online.
        void setDoc(chosen.ref, payload).catch(() => {
          // Firestore retries automatically when connectivity returns.
        });

        return {
          log: optimisticLog,
          created: true,
          alreadyLoggedToday: false,
          queuedOffline: true,
          completedCountToday: existingCount + 1,
          dailyTarget,
        };
      };

      if (isBrowserOffline()) {
        return queueSlotsOffline();
      }

      try {
        const txResult = await runTransaction(firestore, async (tx) => {
          const snaps = await Promise.all(
            slotEntries.map((entry) => tx.get(entry.ref))
          );

          let existingCount = 0;
          let lastExistingLog: CareLog | null = null;
          let nextMissingSlot: (typeof slotEntries)[number] | null = null;

          for (let i = 0; i < snaps.length; i += 1) {
            const snap = snaps[i];
            if (snap.exists()) {
              const mapped = mapCareLog(
                snap.id,
                snap.data() as Record<string, unknown>
              );
              if (!isCleaningCareLog(mapped)) {
                existingCount += 1;
                lastExistingLog = mapped;
              }
            } else if (!nextMissingSlot) {
              nextMissingSlot = slotEntries[i];
            }
          }

          if (!nextMissingSlot && lastExistingLog) {
            return {
              log: lastExistingLog,
              created: false,
              alreadyLoggedToday: true,
              completedCountToday: existingCount,
              dailyTarget,
            } satisfies LogCareResult;
          }

          const chosen = nextMissingSlot ?? slotEntries[0];
          const payload = makePayload(chosen.docId);
          tx.set(chosen.ref, payload);

          return {
            log: makeOptimisticLog(chosen.docId),
            created: true,
            alreadyLoggedToday: false,
            completedCountToday: existingCount + 1,
            dailyTarget,
          } satisfies LogCareResult;
        });

        maybeTriggerOutOfRangeTempAlert(txResult);
        return txResult;
      } catch (txErr) {
        if (isUnavailableError(txErr) || isBrowserOffline()) {
          return queueSlotsOffline();
        }
        throw txErr;
      }
    } catch (err) {
      throw new AppServiceError(
        translateFirestoreError(err, 'שגיאה בשמירת תיעוד הטיפול. נסו שוב.')
      );
    }
  });
}

/**
 * Logs a daily aquarium cleaning action using deterministic ID `${aquarium.id}__${dateKey}__clean`
 * with atomic transaction, double-tap protection, and offline persistent-cache fallback.
 * Completely independent from daily feeding slots.
 */
export async function logCleaningAction(
  aquarium: Aquarium,
  currentUser: User,
  note?: string | null,
  dateKey?: string
): Promise<LogCareResult> {
  if (aquarium.status !== 'active') {
    throw new AppServiceError(
      'לא ניתן לתעד ניקוי באקווריום לא פעיל.',
      'aquarium-closed'
    );
  }

  if (!canLogCare(currentUser, aquarium)) {
    throw new AppServiceError(
      'אין לך הרשאה לתעד ניקוי באקווריום זה.',
      'permission-denied'
    );
  }

  const resolvedDateKey = dateKey?.trim() || getIsraelDateKey();
  const cleanNote = note?.trim() ? note.trim() : null;
  const targetDocId = buildDailyCleaningLogDocId(aquarium.id, resolvedDateKey);
  const lockKey = `${aquarium.id}:${resolvedDateKey}:clean`;

  return careLogInFlightGuard.runOnce(lockKey, async () => {
    const firestore = getDbOrThrow();
    const logRef = doc(firestore, CARE_LOGS_COLLECTION, targetDocId);

    const payload = {
      id: targetDocId,
      aquarium_id: aquarium.id,
      user_id: currentUser.uid,
      user_display_name: currentUser.display_name,
      action_type: CLEANING_ACTION_TYPE,
      date_key: resolvedDateKey,
      performed_at: serverTimestamp(),
      note: cleanNote,
      updated_by_admin_id: null,
    };

    const optimisticLog: CareLog = {
      id: targetDocId,
      aquarium_id: aquarium.id,
      user_id: currentUser.uid,
      user_display_name: currentUser.display_name,
      action_type: CLEANING_ACTION_TYPE,
      date_key: resolvedDateKey,
      performed_at: null,
      temperature_c: null,
      note: cleanNote,
      updated_by_admin_id: null,
    };

    const queueCleaningOffline = async (): Promise<LogCareResult> => {
      try {
        const cachedSnap = await getDocFromCache(logRef);
        if (cachedSnap.exists()) {
          return {
            log: mapCareLog(
              cachedSnap.id,
              cachedSnap.data() as Record<string, unknown>
            ),
            created: false,
            alreadyLoggedToday: true,
            completedCountToday: 1,
            dailyTarget: 1,
          };
        }
      } catch {
        // Cleaning log not in local cache yet
      }

      void setDoc(logRef, payload).catch(() => {
        // Firestore retries automatically when connectivity returns.
      });

      return {
        log: optimisticLog,
        created: true,
        alreadyLoggedToday: false,
        queuedOffline: true,
        completedCountToday: 1,
        dailyTarget: 1,
      };
    };

    try {
      if (isBrowserOffline()) {
        return queueCleaningOffline();
      }

      try {
        return await runTransaction(firestore, async (tx) => {
          const existingSnap = await tx.get(logRef);
          if (existingSnap.exists()) {
            return {
              log: mapCareLog(
                existingSnap.id,
                existingSnap.data() as Record<string, unknown>
              ),
              created: false,
              alreadyLoggedToday: true,
              completedCountToday: 1,
              dailyTarget: 1,
            } satisfies LogCareResult;
          }

          tx.set(logRef, payload);

          return {
            log: optimisticLog,
            created: true,
            alreadyLoggedToday: false,
            completedCountToday: 1,
            dailyTarget: 1,
          } satisfies LogCareResult;
        });
      } catch (txErr) {
        if (isUnavailableError(txErr) || isBrowserOffline()) {
          return queueCleaningOffline();
        }
        throw txErr;
      }
    } catch (err) {
      throw new AppServiceError(
        translateFirestoreError(err, 'שגיאה בשמירת תיעוד הניקוי. נסו שוב.')
      );
    }
  });
}

export async function updateCareLogByAdmin(
  logId: string,
  updates: UpdateCareLogInput,
  adminUser: User
): Promise<void> {
  if (!canEditOrDeleteCareLogs(adminUser)) {
    throw new AppServiceError(
      'רק מנהל מערכת יכול לערוך רשומות ביומן הטיפולים.',
      'permission-denied'
    );
  }

  const patch: Record<string, unknown> = {
    updated_by_admin_id: adminUser.uid,
    updated_at: serverTimestamp(),
  };

  if (updates.action_type !== undefined) {
    const trimmed = updates.action_type.trim();
    if (!trimmed) {
      throw new AppServiceError('סוג הפעולה אינו יכול להיות ריק.', 'validation-error');
    }
    patch.action_type = trimmed;
  }

  if (updates.note !== undefined) {
    patch.note = updates.note && updates.note.trim() ? updates.note.trim() : null;
  }

  if (updates.temperature_c !== undefined) {
    if (updates.temperature_c === null) {
      patch.temperature_c = null;
    } else if (
      typeof updates.temperature_c !== 'number' ||
      !Number.isFinite(updates.temperature_c) ||
      updates.temperature_c < -10 ||
      updates.temperature_c > 60
    ) {
      throw new AppServiceError(
        'יש להזין טמפרטורה תקינה במעלות צלזיוס (בין 10- ל-60).',
        'validation-error'
      );
    } else {
      patch.temperature_c = Math.round(updates.temperature_c * 10) / 10;
    }
  }

  if (updates.date_key !== undefined) {
    const trimmed = updates.date_key.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      throw new AppServiceError('תאריך הרשומה אינו תקין.', 'validation-error');
    }
    patch.date_key = trimmed;
  }

  const firestore = getDbOrThrow();
  try {
    await updateDoc(doc(firestore, CARE_LOGS_COLLECTION, logId), patch);
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון רשומת הטיפול.')
    );
  }
}

export async function deleteCareLogByAdmin(
  logId: string,
  adminUser: User
): Promise<void> {
  if (!canEditOrDeleteCareLogs(adminUser)) {
    throw new AppServiceError(
      'רק מנהל מערכת יכול למחוק רשומות מיומן הטיפולים.',
      'permission-denied'
    );
  }

  const firestore = getDbOrThrow();
  try {
    await deleteDoc(doc(firestore, CARE_LOGS_COLLECTION, logId));
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה במחיקת רשומת הטיפול.')
    );
  }
}
