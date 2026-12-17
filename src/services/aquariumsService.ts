import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, getDbOrThrow } from '../lib/firebase';
import {
  DEFAULT_ACTION_TYPE,
  MAX_DAILY_FEEDINGS,
  type Aquarium,
  type AquariumStatus,
  type CreateAquariumInput,
  type DayOfWeek,
  type FeedingPlanItem,
  type SystemSettings,
  type UpdateAquariumInput,
  type User,
} from '../types/models';
import { MAX_ALLOWED_TEMP_C, MIN_ALLOWED_TEMP_C } from '../utils/tempRange';
import { AppServiceError, translateFirestoreError } from './errors';
import { triggerInstantNewAquariumEmail } from './instantEmailService';
import { validateIssuePhotoDataUrl } from './issuesService';
import {
  collectActiveAdminAndTeacherUids,
  enqueueTargetedPushNotification,
} from './pushNotificationsService';
import {
  canCloseAquarium,
  canCreateAquarium,
  canDeleteAquarium,
  canEditAquarium,
  canEditDailyFeedingsCount,
  canEditFeedingPlan,
  canEditTempCheckSetting,
  canManageAquariumMembers,
  canRemoveAquariumMembers,
  canReopenAquarium,
  canToggleAquariumActiveStatus,
  getAquariumDailyFeedingsCount,
  isAquariumMember,
  isWeekendOrHolidayAquarium,
} from './permissions';

export const AQUARIUMS_COLLECTION = 'aquariums';
export const MAX_FEEDING_PLAN_ITEMS = 15;
export const MAX_AQUARIUM_TEACHERS = 10;

export function getQrPrintWebhookUrl(): string | null {
  const env = (
    import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  ).env;
  const raw = env?.VITE_QR_PRINT_WEBHOOK_URL;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function fireQrPrintWebhook(payload: {
  aquariumId: string;
  codeOrName: string;
  location: string;
  purpose: string;
  leadStudentId: string;
  createdByName: string;
  qrUrl: string;
  printPageUrl: string;
}): void {
  const webhookUrl = getQrPrintWebhookUrl();
  if (!webhookUrl || typeof fetch !== 'function') return;
  try {
    void fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Best-effort instant QR print webhook; never block or fail aquarium creation.
    });
  } catch {
    // Ignore invalid webhook URL or restricted environment fetch errors.
  }
}

export function normalizeTeacherIds(
  teacherIds: string[] | undefined | null
): string[] {
  if (!Array.isArray(teacherIds)) return [];
  const normalized = Array.from(
    new Set(
      teacherIds
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length > 0 && id.length <= 128)
    )
  );
  if (normalized.length > MAX_AQUARIUM_TEACHERS) {
    throw new AppServiceError(
      `ניתן לשייך עד ${MAX_AQUARIUM_TEACHERS} מורים מלווים לאקווריום.`,
      'validation-error'
    );
  }
  return normalized;
}

export function normalizeFeedingPlan(
  items: FeedingPlanItem[] | undefined | null
): FeedingPlanItem[] {
  if (!Array.isArray(items)) return [];

  const normalized: FeedingPlanItem[] = [];
  for (const raw of items) {
    const food = typeof raw?.food === 'string' ? raw.food.trim() : '';
    const amount = typeof raw?.amount === 'string' ? raw.amount.trim() : '';
    if (!food && !amount) {
      continue;
    }
    if (!food || !amount) {
      throw new AppServiceError(
        'בכל שורה בתפריט ההאכלה יש להזין גם מזון וגם כמות.',
        'validation-error'
      );
    }
    if (food.length > 120 || amount.length > 80) {
      throw new AppServiceError(
        'תיאור המזון (עד 120 תווים) או הכמות (עד 80 תווים) ארוכים מדי.',
        'validation-error'
      );
    }
    normalized.push({ food, amount });
  }

  if (normalized.length > MAX_FEEDING_PLAN_ITEMS) {
    throw new AppServiceError(
      `ניתן להוסיף עד ${MAX_FEEDING_PLAN_ITEMS} שורות בתפריט ההאכלה.`,
      'validation-error'
    );
  }

  return normalized;
}

export function normalizeScheduleDays(
  days: number[] | undefined | null
): DayOfWeek[] {
  return Array.from(
    new Set(
      (Array.isArray(days) ? days : []).filter(
        (d): d is DayOfWeek => Number.isInteger(d) && d >= 0 && d <= 6
      )
    )
  ).sort((a, b) => a - b);
}

export function normalizeMemberIds(
  leadStudentId: string,
  memberIds: string[]
): string[] {
  const list = Array.isArray(memberIds) ? memberIds : [];
  return Array.from(
    new Set(
      [leadStudentId, ...list]
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length > 0)
    )
  );
}

function normalizeOptionalTempBound(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < MIN_ALLOWED_TEMP_C ||
    value > MAX_ALLOWED_TEMP_C
  ) {
    throw new AppServiceError(
      'יש להזין טמפרטורה תקינה במעלות צלזיוס (בין 10- ל-60).',
      'validation-error'
    );
  }
  return Math.round(value * 10) / 10;
}

function validateTempBounds(
  minVal: number | null | undefined,
  maxVal: number | null | undefined
): { min: number | null; max: number | null } {
  const min = normalizeOptionalTempBound(minVal);
  const max = normalizeOptionalTempBound(maxVal);
  if (min !== null && max !== null && min > max) {
    throw new AppServiceError(
      'טמפרטורת המינימום אינה יכולה להיות גבוהה מטמפרטורת המקסימום.',
      'validation-error'
    );
  }
  return { min, max };
}

function mapAquarium(id: string, data: Record<string, unknown>): Aquarium {
  const leadId = typeof data.lead_student_id === 'string' ? data.lead_student_id : '';
  const rawMembers = Array.isArray(data.member_ids)
    ? data.member_ids.filter((m): m is string => typeof m === 'string')
    : [];
  const rawTeachers = Array.isArray(data.teacher_ids)
    ? Array.from(
        new Set(
          data.teacher_ids
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter((t) => t.length > 0)
        )
      )
    : [];
  const rawSchedule = Array.isArray(data.schedule_days)
    ? data.schedule_days.filter((d): d is number => typeof d === 'number')
    : [];
  const rawCleaningDays = Array.isArray(data.cleaning_days)
    ? data.cleaning_days.filter((d): d is number => typeof d === 'number')
    : [];
  const rawFeedingPlan: FeedingPlanItem[] = Array.isArray(data.feeding_plan)
    ? data.feeding_plan
        .filter(
          (item): item is Record<string, unknown> =>
            typeof item === 'object' && item !== null
        )
        .map((item) => ({
          food: typeof item.food === 'string' ? item.food.trim() : '',
          amount: typeof item.amount === 'string' ? item.amount.trim() : '',
        }))
        .filter((item) => item.food.length > 0 || item.amount.length > 0)
    : [];

  const photoDataUrl =
    typeof data.photo_data_url === 'string' &&
    data.photo_data_url.startsWith('data:image/')
      ? data.photo_data_url
      : null;

  const dailyFeedingsCount =
    typeof data.daily_feedings_count === 'number' &&
    Number.isInteger(data.daily_feedings_count) &&
    data.daily_feedings_count >= 1 &&
    data.daily_feedings_count <= MAX_DAILY_FEEDINGS
      ? data.daily_feedings_count
      : 1;

  const tempMinC =
    typeof data.temp_min_c === 'number' && Number.isFinite(data.temp_min_c)
      ? data.temp_min_c
      : null;
  const tempMaxC =
    typeof data.temp_max_c === 'number' && Number.isFinite(data.temp_max_c)
      ? data.temp_max_c
      : null;

  return {
    id,
    code_or_name:
      typeof data.code_or_name === 'string' ? data.code_or_name : 'אקווריום ללא שם',
    description: typeof data.description === 'string' ? data.description : '',
    purpose: typeof data.purpose === 'string' ? data.purpose : '',
    location: typeof data.location === 'string' ? data.location.trim() : '',
    contents: typeof data.contents === 'string' ? data.contents : '',
    photo_data_url: photoDataUrl,
    feeding_plan: rawFeedingPlan,
    lead_student_id: leadId,
    member_ids: normalizeMemberIds(leadId, rawMembers),
    teacher_ids: rawTeachers,
    schedule_days: normalizeScheduleDays(rawSchedule),
    cleaning_days: normalizeScheduleDays(rawCleaningDays),
    needs_holiday_care: Boolean(data.needs_holiday_care),
    requires_temp_check: Boolean(data.requires_temp_check),
    temp_min_c: tempMinC,
    temp_max_c: tempMaxC,
    daily_feedings_count: dailyFeedingsCount,
    action_type:
      typeof data.action_type === 'string' && data.action_type.trim()
        ? data.action_type
        : DEFAULT_ACTION_TYPE,
    status: data.status === 'closed' ? 'closed' : 'active',
    created_at: (data.created_at as Timestamp | null) ?? null,
    closed_at: (data.closed_at as Timestamp | null) ?? null,
  };
}

function sortAquariumsHebrew(aquariums: Aquarium[]): Aquarium[] {
  return [...aquariums].sort((a, b) =>
    a.code_or_name.localeCompare(b.code_or_name, 'he', { numeric: true })
  );
}

export interface SubscribeAquariumsOptions {
  user: User;
  settings: SystemSettings;
  status?: AquariumStatus | 'all';
}

/**
 * Real-time subscription to aquariums respecting user role and system visibility settings.
 */
export function subscribeAquariums(
  options: SubscribeAquariumsOptions,
  onData: (aquariums: Aquarium[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  const { user, settings, status = 'all' } = options;
  const colRef = collection(db, AQUARIUMS_COLLECTION);
  const canReadAllCollection =
    user.role === 'admin' ||
    user.role === 'teacher' ||
    user.role === 'duty' ||
    settings.students_view_all_aquariums;

  const q = canReadAllCollection
    ? colRef
    : query(colRef, where('member_ids', 'array-contains', user.uid));

  return onSnapshot(
    q,
    (snap) => {
      let items = snap.docs.map((d) =>
        mapAquarium(d.id, d.data() as Record<string, unknown>)
      );
      if (user.role === 'duty' && !settings.students_view_all_aquariums) {
        items = items.filter(
          (aq) => isWeekendOrHolidayAquarium(aq) || isAquariumMember(aq, user.uid)
        );
      }
      if (status !== 'all') {
        items = items.filter((aq) => aq.status === status);
      }
      onData(sortAquariumsHebrew(items));
    },
    (err) => {
      if (onError) {
        onError(
          new Error(translateFirestoreError(err, 'שגיאה בטעינת רשימת האקווריומים.'))
        );
      }
    }
  );
}

/**
 * Real-time subscription to all aquariums (for Teacher Daily Tracking & Admin Portal).
 */
export function subscribeAllAquariums(
  onData: (aquariums: Aquarium[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, AQUARIUMS_COLLECTION),
    (snap) => {
      const items = snap.docs.map((d) =>
        mapAquarium(d.id, d.data() as Record<string, unknown>)
      );
      onData(sortAquariumsHebrew(items));
    },
    (err) => {
      if (onError) {
        onError(
          new Error(translateFirestoreError(err, 'שגיאה בטעינת רשימת האקווריומים.'))
        );
      }
    }
  );
}

export function subscribeAquarium(
  aquariumId: string,
  onData: (aquarium: Aquarium | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !aquariumId) {
    onData(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, AQUARIUMS_COLLECTION, aquariumId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData(mapAquarium(snap.id, snap.data() as Record<string, unknown>));
      }
    },
    (err) => {
      if (onError) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        const msg =
          code === 'permission-denied'
            ? 'אין לך הרשאה לצפות באקווריום זה — אינך משויך לקבוצה.'
            : translateFirestoreError(err, 'שגיאה בטעינת פרטי האקווריום.');
        onError(new Error(msg));
      }
    }
  );
}

export async function getAquariumById(aquariumId: string): Promise<Aquarium | null> {
  const firestore = getDbOrThrow();
  try {
    const snap = await getDoc(doc(firestore, AQUARIUMS_COLLECTION, aquariumId));
    if (!snap.exists()) return null;
    return mapAquarium(snap.id, snap.data() as Record<string, unknown>);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'permission-denied') {
      throw new AppServiceError(
        'אין לך הרשאה לצפות באקווריום זה — אינך משויך לקבוצה.',
        'permission-denied'
      );
    }
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בטעינת פרטי האקווריום.')
    );
  }
}

export async function createAquarium(
  input: CreateAquariumInput,
  currentUser: User
): Promise<Aquarium> {
  if (!canCreateAquarium(currentUser)) {
    throw new AppServiceError('אין לך הרשאה ליצור אקווריום חדש.', 'permission-denied');
  }

  const codeOrName = input.code_or_name.trim();
  if (!codeOrName) {
    throw new AppServiceError('יש להזין שם או מזהה לאקווריום.', 'validation-error');
  }

  const actionType = (input.action_type ?? '').trim() || DEFAULT_ACTION_TYPE;

  const leadStudentId =
    currentUser.role !== 'admin' && currentUser.role !== 'teacher'
      ? currentUser.uid
      : (input.lead_student_id || currentUser.uid).trim();

  if (!leadStudentId) {
    throw new AppServiceError('יש לבחור תלמיד אחראי לאקווריום.', 'validation-error');
  }

  const cleanPhoto = validateIssuePhotoDataUrl(input.photo_data_url);
  if (!cleanPhoto) {
    throw new AppServiceError(
      'יש לצלם או להעלות תמונה של האקווריום לפני השמירה.',
      'validation-error'
    );
  }

  let dailyFeedingsCount = 1;
  if (input.daily_feedings_count !== undefined) {
    if (
      typeof input.daily_feedings_count !== 'number' ||
      !Number.isInteger(input.daily_feedings_count) ||
      input.daily_feedings_count < 1 ||
      input.daily_feedings_count > MAX_DAILY_FEEDINGS
    ) {
      throw new AppServiceError(
        `מספר ההאכלות ביום חייב להיות בין 1 ל-${MAX_DAILY_FEEDINGS}.`,
        'validation-error'
      );
    }
    if (
      input.daily_feedings_count > 1 &&
      !canEditDailyFeedingsCount(currentUser)
    ) {
      throw new AppServiceError(
        'שינוי מספר ההאכלות היומי מותר למנהל מערכת בלבד.',
        'permission-denied'
      );
    }
    dailyFeedingsCount = input.daily_feedings_count;
  }

  const memberIds = normalizeMemberIds(leadStudentId, input.member_ids);
  const teacherIds = normalizeTeacherIds(input.teacher_ids);
  if (currentUser.role === 'student' && teacherIds.length === 0) {
    throw new AppServiceError(
      'יש לבחור לפחות מורה מלווה אחד לפני שמירת האקווריום.',
      'validation-error'
    );
  }
  const scheduleDays = normalizeScheduleDays(input.schedule_days);
  const cleaningDays = normalizeScheduleDays(input.cleaning_days);
  const needsHolidayCare = Boolean(input.needs_holiday_care);
  const requiresTempCheck =
    Boolean(input.requires_temp_check) && canEditTempCheckSetting(currentUser);
  const tempBounds = validateTempBounds(input.temp_min_c, input.temp_max_c);
  if (
    (tempBounds.min !== null || tempBounds.max !== null) &&
    !canEditTempCheckSetting(currentUser)
  ) {
    throw new AppServiceError(
      'הגדרת טווח טמפרטורה תקין מותרת למורים ולמנהלי מערכת בלבד.',
      'permission-denied'
    );
  }
  const tempMinC = canEditTempCheckSetting(currentUser) ? tempBounds.min : null;
  const tempMaxC = canEditTempCheckSetting(currentUser) ? tempBounds.max : null;
  const feedingPlan = normalizeFeedingPlan(input.feeding_plan);
  const location = (input.location ?? '').trim();
  if (location.length > 100) {
    throw new AppServiceError(
      'שם המיקום ארוך מדי (עד 100 תווים).',
      'validation-error'
    );
  }

  const firestore = getDbOrThrow();
  try {
    const uidsToResolve = Array.from(
      new Set([leadStudentId, ...memberIds, ...teacherIds].filter(Boolean))
    );
    const resolvedNameByUid = new Map<string, string>();
    if (currentUser.uid && currentUser.display_name?.trim()) {
      resolvedNameByUid.set(currentUser.uid, currentUser.display_name.trim().slice(0, 120));
    }
    await Promise.all(
      uidsToResolve
        .filter((u) => !resolvedNameByUid.has(u))
        .map(async (u) => {
          try {
            const snap = await getDoc(doc(firestore, 'users', u));
            if (snap.exists()) {
              const dn = (snap.data() as { display_name?: string }).display_name;
              if (typeof dn === 'string' && dn.trim()) {
                resolvedNameByUid.set(u, dn.trim().slice(0, 120));
              }
            }
          } catch {
            // Ignore individual user doc lookup errors
          }
        })
    );

    const leadStudentName = (
      (input.lead_student_name ?? '').trim() ||
      resolvedNameByUid.get(leadStudentId) ||
      ''
    ).slice(0, 120);
    const memberNames = Array.from(
      new Set(memberIds.map((u) => resolvedNameByUid.get(u) ?? '').filter(Boolean))
    ).slice(0, 20);
    const teacherNames = Array.from(
      new Set(teacherIds.map((u) => resolvedNameByUid.get(u) ?? '').filter(Boolean))
    ).slice(0, 10);

    const newRef = doc(collection(firestore, AQUARIUMS_COLLECTION));
    const payload = {
      id: newRef.id,
      code_or_name: codeOrName,
      description: input.description.trim(),
      purpose: input.purpose.trim(),
      location,
      contents: input.contents.trim(),
      photo_data_url: cleanPhoto,
      feeding_plan: feedingPlan,
      lead_student_id: leadStudentId,
      ...(leadStudentName ? { lead_student_name: leadStudentName } : {}),
      member_ids: memberIds,
      ...(memberNames.length > 0 ? { member_names: memberNames } : {}),
      teacher_ids: teacherIds,
      ...(teacherNames.length > 0 ? { teacher_names: teacherNames } : {}),
      schedule_days: scheduleDays,
      cleaning_days: cleaningDays,
      needs_holiday_care: needsHolidayCare,
      requires_temp_check: requiresTempCheck,
      ...(tempMinC !== null ? { temp_min_c: tempMinC } : {}),
      ...(tempMaxC !== null ? { temp_max_c: tempMaxC } : {}),
      daily_feedings_count: dailyFeedingsCount,
      action_type: actionType,
      status: 'active' as const,
      created_at: serverTimestamp(),
      closed_at: null,
    };

    await setDoc(newRef, payload);

    const baseAppUrl =
      typeof window !== 'undefined' && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : '';
    fireQrPrintWebhook({
      aquariumId: newRef.id,
      codeOrName: payload.code_or_name,
      location: payload.location,
      purpose: payload.purpose,
      leadStudentId: payload.lead_student_id,
      createdByName: currentUser.display_name,
      qrUrl: baseAppUrl ? `${baseAppUrl}#/aquariums/${newRef.id}` : '',
      printPageUrl: baseAppUrl ? `${baseAppUrl}#/aquariums/${newRef.id}/qr` : '',
    });

    void triggerInstantNewAquariumEmail({
      aquariumId: newRef.id,
      codeOrName: payload.code_or_name,
      location: payload.location,
      purpose: payload.purpose,
      leadStudentId: payload.lead_student_id,
      memberIds: payload.member_ids,
      teacherIds: payload.teacher_ids,
      scheduleDays: payload.schedule_days,
      cleaningDays: payload.cleaning_days,
      needsHolidayCare: payload.needs_holiday_care,
      dailyFeedingsCount: payload.daily_feedings_count,
      feedingPlan: payload.feeding_plan,
      appUrl: baseAppUrl || 'https://lieluziahu.github.io/aquarium_app/',
    });

    // Non-blocking targeted Web Push notifications (new aquarium to admins/teachers + task assignment to students)
    void (async () => {
      const adminAndTeacherUids = await collectActiveAdminAndTeacherUids(
        payload.teacher_ids,
        false
      );
      const locationSuffix = payload.location ? ` (${payload.location})` : '';
      if (adminAndTeacherUids.length > 0) {
        await enqueueTargetedPushNotification({
          recipientUids: adminAndTeacherUids,
          title: 'אקווריום חדש נוסף למערכת',
          body: `${payload.code_or_name}${locationSuffix} — נוצר ע״י ${currentUser.display_name}`,
          url: `#/aquariums/${newRef.id}/qr`,
          type: 'new_aquarium',
          aquariumId: newRef.id,
          createdByUid: currentUser.uid,
        });
      }
      const studentAssignees = payload.member_ids.filter(
        (uid) => uid !== currentUser.uid
      );
      if (studentAssignees.length > 0) {
        await enqueueTargetedPushNotification({
          recipientUids: studentAssignees,
          title: 'שויכת לאקווריום חדש',
          body: `שויכת לטיפול באקווריום ${payload.code_or_name}${locationSuffix}`,
          url: `#/aquariums/${newRef.id}`,
          type: 'task_assigned',
          aquariumId: newRef.id,
          createdByUid: currentUser.uid,
        });
      }
    })();

    return {
      id: newRef.id,
      code_or_name: payload.code_or_name,
      description: payload.description,
      purpose: payload.purpose,
      location: payload.location,
      contents: payload.contents,
      photo_data_url: payload.photo_data_url,
      feeding_plan: payload.feeding_plan,
      lead_student_id: payload.lead_student_id,
      member_ids: payload.member_ids,
      teacher_ids: payload.teacher_ids,
      schedule_days: payload.schedule_days,
      cleaning_days: payload.cleaning_days,
      needs_holiday_care: payload.needs_holiday_care,
      requires_temp_check: payload.requires_temp_check,
      temp_min_c: tempMinC,
      temp_max_c: tempMaxC,
      daily_feedings_count: payload.daily_feedings_count,
      action_type: payload.action_type,
      status: 'active',
      created_at: null,
      closed_at: null,
    };
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה ביצירת האקווריום. נסו שוב.')
    );
  }
}

export async function updateAquarium(
  aquariumId: string,
  updates: UpdateAquariumInput,
  currentUser: User,
  settings: SystemSettings
): Promise<void> {
  const firestore = getDbOrThrow();
  const existing = await getAquariumById(aquariumId);
  if (!existing) {
    throw new AppServiceError('האקווריום המבוקש לא נמצא.', 'not-found');
  }

  if (!canEditAquarium(currentUser, existing, settings)) {
    throw new AppServiceError(
      'אין לך הרשאה לערוך את פרטי האקווריום.',
      'permission-denied'
    );
  }

  const patch: Record<string, unknown> = {};

  if (updates.code_or_name !== undefined) {
    const trimmed = updates.code_or_name.trim();
    if (!trimmed) {
      throw new AppServiceError('שם או מזהה האקווריום אינו יכול להיות ריק.', 'validation-error');
    }
    patch.code_or_name = trimmed;
  }

  if (updates.description !== undefined) {
    patch.description = updates.description.trim();
  }

  if (updates.purpose !== undefined) {
    patch.purpose = updates.purpose.trim();
  }

  if (updates.location !== undefined) {
    const trimmedLocation = updates.location.trim();
    if (trimmedLocation.length > 100) {
      throw new AppServiceError(
        'שם המיקום ארוך מדי (עד 100 תווים).',
        'validation-error'
      );
    }
    patch.location = trimmedLocation;
  }

  if (updates.contents !== undefined) {
    patch.contents = updates.contents.trim();
  }

  if (updates.photo_data_url !== undefined) {
    patch.photo_data_url = validateIssuePhotoDataUrl(updates.photo_data_url);
  }

  if (updates.daily_feedings_count !== undefined) {
    if (
      typeof updates.daily_feedings_count !== 'number' ||
      !Number.isInteger(updates.daily_feedings_count) ||
      updates.daily_feedings_count < 1 ||
      updates.daily_feedings_count > MAX_DAILY_FEEDINGS
    ) {
      throw new AppServiceError(
        `מספר ההאכלות ביום חייב להיות בין 1 ל-${MAX_DAILY_FEEDINGS}.`,
        'validation-error'
      );
    }
    const existingCount = getAquariumDailyFeedingsCount(existing);
    if (updates.daily_feedings_count !== existingCount) {
      if (!canEditDailyFeedingsCount(currentUser)) {
        throw new AppServiceError(
          'שינוי מספר ההאכלות היומי מותר למנהל מערכת בלבד.',
          'permission-denied'
        );
      }
      patch.daily_feedings_count = updates.daily_feedings_count;
    }
  }

  if (updates.feeding_plan !== undefined) {
    if (!canEditFeedingPlan(currentUser, existing)) {
      throw new AppServiceError(
        'עריכת תפריט ההאכלה מותרת למורים ולמנהלי מערכת בלבד.',
        'permission-denied'
      );
    }
    patch.feeding_plan = normalizeFeedingPlan(updates.feeding_plan);
  }

  if (updates.schedule_days !== undefined) {
    patch.schedule_days = normalizeScheduleDays(updates.schedule_days);
  }

  if (updates.cleaning_days !== undefined) {
    patch.cleaning_days = normalizeScheduleDays(updates.cleaning_days);
  }

  if (updates.needs_holiday_care !== undefined) {
    patch.needs_holiday_care = Boolean(updates.needs_holiday_care);
  }

  if (updates.requires_temp_check !== undefined) {
    const nextTempCheck = Boolean(updates.requires_temp_check);
    const existingTempCheck = Boolean(existing.requires_temp_check);
    if (nextTempCheck !== existingTempCheck) {
      if (!canEditTempCheckSetting(currentUser)) {
        throw new AppServiceError(
          'הגדרת בדיקת טמפרטורה מותרת למורים ולמנהלי מערכת בלבד.',
          'permission-denied'
        );
      }
      patch.requires_temp_check = nextTempCheck;
    }
  }

  if (updates.temp_min_c !== undefined || updates.temp_max_c !== undefined) {
    const existingMin =
      typeof existing.temp_min_c === 'number' && Number.isFinite(existing.temp_min_c)
        ? Math.round(existing.temp_min_c * 10) / 10
        : null;
    const existingMax =
      typeof existing.temp_max_c === 'number' && Number.isFinite(existing.temp_max_c)
        ? Math.round(existing.temp_max_c * 10) / 10
        : null;
    const validatedBounds = validateTempBounds(
      updates.temp_min_c !== undefined ? updates.temp_min_c : existingMin,
      updates.temp_max_c !== undefined ? updates.temp_max_c : existingMax
    );
    const minChanged = validatedBounds.min !== existingMin;
    const maxChanged = validatedBounds.max !== existingMax;
    if (minChanged || maxChanged) {
      if (!canEditTempCheckSetting(currentUser)) {
        throw new AppServiceError(
          'הגדרת טווח טמפרטורה תקין מותרת למורים ולמנהלי מערכת בלבד.',
          'permission-denied'
        );
      }
      if (minChanged) patch.temp_min_c = validatedBounds.min;
      if (maxChanged) patch.temp_max_c = validatedBounds.max;
    }
  }

  if (updates.teacher_ids !== undefined) {
    const nextTeachers = normalizeTeacherIds(updates.teacher_ids);
    const existingTeachers = normalizeTeacherIds(existing.teacher_ids);
    const teachersChanged =
      nextTeachers.length !== existingTeachers.length ||
      nextTeachers.some((id, idx) => id !== existingTeachers[idx]);
    if (teachersChanged) {
      if (!canManageAquariumMembers(currentUser, existing)) {
        throw new AppServiceError(
          'רק תלמיד אחראי, מורה או מנהל מערכת יכולים לעדכן את המורים המלווים.',
          'permission-denied'
        );
      }
      patch.teacher_ids = nextTeachers;
    }
  }

  if (updates.action_type !== undefined) {
    const trimmed = updates.action_type.trim();
    if (!trimmed) {
      throw new AppServiceError('יש לבחור סוג פעולה נדרשת.', 'validation-error');
    }
    patch.action_type = trimmed;
  }

  const wantsLeadChange =
    updates.lead_student_id !== undefined &&
    updates.lead_student_id !== existing.lead_student_id;
  const wantsMembersChange = updates.member_ids !== undefined;

  if (wantsLeadChange || wantsMembersChange) {
    if (!canManageAquariumMembers(currentUser, existing)) {
      throw new AppServiceError(
        'אין לך הרשאה לשנות את חברי הקבוצה או את התלמיד האחראי.',
        'permission-denied'
      );
    }

    if (
      wantsLeadChange &&
      currentUser.role !== 'admin' &&
      currentUser.role !== 'teacher'
    ) {
      throw new AppServiceError(
        'רק מורה או מנהל מערכת יכולים להחליף את התלמיד האחראי.',
        'permission-denied'
      );
    }

    const nextLead =
      updates.lead_student_id !== undefined
        ? updates.lead_student_id.trim()
        : existing.lead_student_id;

    if (!nextLead) {
      throw new AppServiceError('יש לבחור תלמיד אחראי תקין.', 'validation-error');
    }

    const nextMembers = normalizeMemberIds(
      nextLead,
      updates.member_ids ?? existing.member_ids
    );

    const removedMembers = existing.member_ids.filter(
      (uid) => !nextMembers.includes(uid)
    );
    if (
      removedMembers.length > 0 &&
      !canRemoveAquariumMembers(currentUser, existing, settings)
    ) {
      throw new AppServiceError(
        'הגדרות המערכת אינן מאפשרות לתלמיד אחראי להסיר חברי קבוצה.',
        'permission-denied'
      );
    }

    patch.lead_student_id = nextLead;
    patch.member_ids = nextMembers;
  }

  if (Object.keys(patch).length === 0) return;

  // Keep cached Smart TV display names in sync when lead/members/teachers change
  if (
    patch.lead_student_id !== undefined ||
    patch.member_ids !== undefined ||
    patch.teacher_ids !== undefined
  ) {
    try {
      const nextLeadId =
        typeof patch.lead_student_id === 'string'
          ? patch.lead_student_id
          : existing.lead_student_id;
      const nextMemberIds = Array.isArray(patch.member_ids)
        ? (patch.member_ids as string[])
        : existing.member_ids;
      const nextTeacherIds = Array.isArray(patch.teacher_ids)
        ? (patch.teacher_ids as string[])
        : (existing.teacher_ids ?? []);

      const uidsToLookup = Array.from(
        new Set([nextLeadId, ...nextMemberIds, ...nextTeacherIds].filter(Boolean))
      );
      const nameByUid = new Map<string, string>();
      await Promise.all(
        uidsToLookup.map(async (uid) => {
          try {
            const snap = await getDoc(doc(firestore, 'users', uid));
            if (snap.exists()) {
              const dn = (snap.data() as { display_name?: string }).display_name;
              if (typeof dn === 'string' && dn.trim()) {
                nameByUid.set(uid, dn.trim().slice(0, 120));
              }
            }
          } catch {
            // Ignore individual lookup errors
          }
        })
      );

      const leadName = nameByUid.get(nextLeadId);
      if (leadName) patch.lead_student_name = leadName;
      patch.member_names = Array.from(
        new Set(nextMemberIds.map((u) => nameByUid.get(u) ?? '').filter(Boolean))
      ).slice(0, 20);
      patch.teacher_names = Array.from(
        new Set(nextTeacherIds.map((u) => nameByUid.get(u) ?? '').filter(Boolean))
      ).slice(0, 10);
    } catch {
      // Non-blocking: proceed with aquarium update even if name cache lookup fails
    }
  }

  try {
    await updateDoc(doc(firestore, AQUARIUMS_COLLECTION, aquariumId), patch);

    // Notify newly assigned students, lead student, or supervising teachers via Web Push.
    const newlyAssignedUids = new Set<string>();
    if (Array.isArray(patch.member_ids)) {
      for (const uid of patch.member_ids as string[]) {
        if (!existing.member_ids.includes(uid)) {
          newlyAssignedUids.add(uid);
        }
      }
    }
    if (
      typeof patch.lead_student_id === 'string' &&
      patch.lead_student_id !== existing.lead_student_id
    ) {
      newlyAssignedUids.add(patch.lead_student_id);
    }
    if (Array.isArray(patch.teacher_ids)) {
      const prevTeachers = existing.teacher_ids ?? [];
      for (const uid of patch.teacher_ids as string[]) {
        if (!prevTeachers.includes(uid)) {
          newlyAssignedUids.add(uid);
        }
      }
    }
    if (newlyAssignedUids.size > 0) {
      const aquariumTitle =
        typeof patch.code_or_name === 'string'
          ? patch.code_or_name
          : existing.code_or_name;
      void enqueueTargetedPushNotification({
        recipientUids: Array.from(newlyAssignedUids),
        title: 'שויכת לאקווריום',
        body: `שויכת לטיפול באקווריום ${aquariumTitle}`,
        url: `#/aquariums/${aquariumId}`,
        type: 'task_assigned',
        aquariumId,
        createdByUid: currentUser.uid,
      });
    }
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון פרטי האקווריום. נסו שוב.')
    );
  }
}

export async function updateAquariumMembers(
  aquariumId: string,
  leadStudentId: string,
  memberIds: string[],
  currentUser: User,
  settings: SystemSettings
): Promise<void> {
  return updateAquarium(
    aquariumId,
    { lead_student_id: leadStudentId, member_ids: memberIds },
    currentUser,
    settings
  );
}

/**
 * Updates only an aquarium's feeding plan (`מזון` + `כמות` rows).
 * Strictly restricted to Teachers (active aquariums) and Admins.
 */
export async function updateAquariumFeedingPlan(
  aquariumId: string,
  feedingPlan: FeedingPlanItem[],
  currentUser: User
): Promise<void> {
  const firestore = getDbOrThrow();
  const existing = await getAquariumById(aquariumId);
  if (!existing) {
    throw new AppServiceError('האקווריום המבוקש לא נמצא.', 'not-found');
  }

  if (!canEditFeedingPlan(currentUser, existing)) {
    throw new AppServiceError(
      'עריכת תפריט ההאכלה מותרת למורים ולמנהלי מערכת בלבד.',
      'permission-denied'
    );
  }

  const normalized = normalizeFeedingPlan(feedingPlan);
  try {
    await updateDoc(doc(firestore, AQUARIUMS_COLLECTION, aquariumId), {
      feeding_plan: normalized,
    });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בעדכון תפריט ההאכלה. נסו שוב.')
    );
  }
}

export async function closeAquarium(
  aquariumId: string,
  currentUser: User
): Promise<void> {
  const firestore = getDbOrThrow();
  const existing = await getAquariumById(aquariumId);
  if (!existing) {
    throw new AppServiceError('האקווריום המבוקש לא נמצא.', 'not-found');
  }

  if (!canCloseAquarium(currentUser, existing)) {
    throw new AppServiceError(
      'אין לך הרשאה לסגור אקווריום זה. רק תלמיד אחראי, מורה או מנהל מערכת יכולים לסגור אקווריום.',
      'permission-denied'
    );
  }

  try {
    await updateDoc(doc(firestore, AQUARIUMS_COLLECTION, aquariumId), {
      status: 'closed',
      closed_at: serverTimestamp(),
    });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בסגירת האקווריום. נסו שוב.')
    );
  }
}

export async function reopenAquarium(
  aquariumId: string,
  currentUser: User
): Promise<void> {
  const firestore = getDbOrThrow();
  const existing = await getAquariumById(aquariumId);
  if (!existing) {
    throw new AppServiceError('האקווריום המבוקש לא נמצא.', 'not-found');
  }

  if (!canReopenAquarium(currentUser, existing)) {
    throw new AppServiceError(
      'רק מורה או מנהל מערכת יכולים להפעיל מחדש אקווריום לא פעיל.',
      'permission-denied'
    );
  }

  try {
    await updateDoc(doc(firestore, AQUARIUMS_COLLECTION, aquariumId), {
      status: 'active',
      closed_at: null,
    });
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בפתיחת האקווריום מחדש. נסו שוב.')
    );
  }
}

export async function deleteAquarium(
  aquariumId: string,
  currentUser: User
): Promise<void> {
  if (!canDeleteAquarium(currentUser)) {
    throw new AppServiceError(
      'רק מנהל מערכת יכול למחוק אקווריום.',
      'permission-denied'
    );
  }

  const firestore = getDbOrThrow();
  try {
    await deleteDoc(doc(firestore, AQUARIUMS_COLLECTION, aquariumId));
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה במחיקת האקווריום. נסו שוב.')
    );
  }
}

/**
 * Bulk-toggles aquariums between 'active' and 'closed' (Graduation / End-of-Year rollover).
 * Permitted for Admins and Teachers. Returns the number of updated aquariums.
 */
export async function bulkSetAquariumsStatus(
  aquariumIds: string[],
  status: 'active' | 'closed',
  currentUser: User
): Promise<number> {
  if (!canToggleAquariumActiveStatus(currentUser)) {
    throw new AppServiceError(
      'רק מורה או מנהל מערכת יכולים לעדכן סטטוס אקווריומים באופן מרוכז.',
      'permission-denied'
    );
  }

  const uniqueIds = Array.from(
    new Set(
      (Array.isArray(aquariumIds) ? aquariumIds : [])
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length > 0)
    )
  );
  if (uniqueIds.length === 0) return 0;

  const firestore = getDbOrThrow();
  const eligibleIds: string[] = [];

  try {
    for (const id of uniqueIds) {
      const snap = await getDoc(doc(firestore, AQUARIUMS_COLLECTION, id));
      if (!snap.exists()) continue;
      const existing = mapAquarium(snap.id, snap.data() as Record<string, unknown>);
      if (existing.status === status) continue;
      eligibleIds.push(id);
    }

    const BATCH_LIMIT = 400;
    let updatedCount = 0;
    for (let i = 0; i < eligibleIds.length; i += BATCH_LIMIT) {
      const chunk = eligibleIds.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(firestore);
      for (const id of chunk) {
        batch.update(
          doc(firestore, AQUARIUMS_COLLECTION, id),
          status === 'closed'
            ? { status: 'closed', closed_at: serverTimestamp() }
            : { status: 'active', closed_at: null }
        );
      }
      await batch.commit();
      updatedCount += chunk.length;
    }

    return updatedCount;
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(
        err,
        'שגיאה בעדכון מרוכז של סטטוס האקווריומים. נסו שוב.'
      )
    );
  }
}

/**
 * Bulk-reassigns Lead Student and group members across active aquariums (Admin-only rollover).
 * Preserves closed/archived experiment histories untouched. Returns the number of updated aquariums.
 */
export async function bulkReassignAquariums(
  aquariumIds: string[],
  nextLeadStudentId: string,
  nextMemberIds: string[],
  currentAdmin: User
): Promise<number> {
  if (!canDeleteAquarium(currentAdmin)) {
    throw new AppServiceError(
      'העברת בעלות מרוכזת מותרת למנהל מערכת בלבד.',
      'permission-denied'
    );
  }

  const cleanLead = (nextLeadStudentId ?? '').trim();
  if (!cleanLead) {
    throw new AppServiceError(
      'יש לבחור תלמיד אחראי חדש להעברת הבעלות.',
      'validation-error'
    );
  }

  const normalizedMembers = normalizeMemberIds(cleanLead, nextMemberIds);
  const uniqueIds = Array.from(
    new Set(
      (Array.isArray(aquariumIds) ? aquariumIds : [])
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length > 0)
    )
  );
  if (uniqueIds.length === 0) return 0;

  const firestore = getDbOrThrow();
  const eligibleIds: string[] = [];

  try {
    for (const id of uniqueIds) {
      const snap = await getDoc(doc(firestore, AQUARIUMS_COLLECTION, id));
      if (!snap.exists()) continue;
      const existing = mapAquarium(snap.id, snap.data() as Record<string, unknown>);
      if (existing.status !== 'active') continue;
      eligibleIds.push(id);
    }

    const BATCH_LIMIT = 400;
    let updatedCount = 0;
    for (let i = 0; i < eligibleIds.length; i += BATCH_LIMIT) {
      const chunk = eligibleIds.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(firestore);
      for (const id of chunk) {
        batch.update(doc(firestore, AQUARIUMS_COLLECTION, id), {
          lead_student_id: cleanLead,
          member_ids: normalizedMembers,
        });
      }
      await batch.commit();
      updatedCount += chunk.length;
    }

    if (updatedCount > 0) {
      void enqueueTargetedPushNotification({
        recipientUids: normalizedMembers,
        title: 'העברת בעלות על אקווריומים',
        body: `שויכת לטיפול ב-${updatedCount} אקווריומים פעילים במערכת`,
        url: '#/aquariums',
        type: 'task_assigned',
        aquariumId: eligibleIds.length === 1 ? eligibleIds[0] : null,
        createdByUid: currentAdmin.uid,
      });
    }

    return updatedCount;
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(
        err,
        'שגיאה בהעברת בעלות מרוכזת של האקווריומים. נסו שוב.'
      )
    );
  }
}

/**
 * Admin helper: backfills `lead_student_name` on active aquariums that do not
 * yet have it cached, so read-only Smart TV wallboards can display the student
 * in charge without exposing the private `users` collection.
 */
export async function syncAquariumLeadStudentNames(): Promise<number> {
  const firestore = getDbOrThrow();
  const [aqSnap, usersSnap] = await Promise.all([
    getDocs(query(collection(firestore, AQUARIUMS_COLLECTION), where('status', '==', 'active'))),
    getDocs(collection(firestore, 'users')),
  ]);

  const nameByUid = new Map<string, string>();
  for (const uDoc of usersSnap.docs) {
    const dn = (uDoc.data() as { display_name?: string }).display_name;
    if (typeof dn === 'string' && dn.trim()) {
      nameByUid.set(uDoc.id, dn.trim().slice(0, 120));
    }
  }

  const toUpdate: Array<{
    id: string;
    leadName: string;
    memberNames: string[];
    teacherNames: string[];
  }> = [];
  for (const aqDoc of aqSnap.docs) {
    const data = aqDoc.data() as Aquarium;
    const expectedLead = nameByUid.get(data.lead_student_id) ?? '';
    const expectedMembers = Array.from(
      new Set(
        (Array.isArray(data.member_ids) ? data.member_ids : [])
          .map((uid) => nameByUid.get(uid) ?? '')
          .filter(Boolean)
      )
    ).slice(0, 20);
    const expectedTeachers = Array.from(
      new Set(
        (Array.isArray(data.teacher_ids) ? data.teacher_ids : [])
          .map((uid) => nameByUid.get(uid) ?? '')
          .filter(Boolean)
      )
    ).slice(0, 10);

    const leadChanged =
      Boolean(expectedLead) && (data.lead_student_name ?? '').trim() !== expectedLead;
    const membersChanged =
      JSON.stringify(data.member_names ?? []) !== JSON.stringify(expectedMembers);
    const teachersChanged =
      JSON.stringify(data.teacher_names ?? []) !== JSON.stringify(expectedTeachers);

    if (leadChanged || membersChanged || teachersChanged) {
      toUpdate.push({
        id: aqDoc.id,
        leadName: expectedLead,
        memberNames: expectedMembers,
        teacherNames: expectedTeachers,
      });
    }
  }

  const BATCH_LIMIT = 400;
  for (let i = 0; i < toUpdate.length; i += BATCH_LIMIT) {
    const chunk = toUpdate.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(firestore);
    for (const item of chunk) {
      batch.update(doc(firestore, AQUARIUMS_COLLECTION, item.id), {
        ...(item.leadName ? { lead_student_name: item.leadName } : {}),
        member_names: item.memberNames,
        teacher_names: item.teacherNames,
      });
    }
    await batch.commit();
  }

  return toUpdate.length;
}

/**
 * Syncs cached `lead_student_name`, `member_names`, and `teacher_names` on all
 * active aquariums associated with a specific user whenever their display name
 * is updated, so the read-only Smart TV wallboard updates in real time.
 */
export async function syncUserDisplayNameOnAquariums(uid: string): Promise<number> {
  if (!uid) return 0;
  const firestore = getDbOrThrow();

  const [memberAqSnap, teacherAqSnap] = await Promise.all([
    getDocs(
      query(
        collection(firestore, AQUARIUMS_COLLECTION),
        where('status', '==', 'active'),
        where('member_ids', 'array-contains', uid)
      )
    ),
    getDocs(
      query(
        collection(firestore, AQUARIUMS_COLLECTION),
        where('status', '==', 'active'),
        where('teacher_ids', 'array-contains', uid)
      )
    ),
  ]);

  const aqById = new Map<string, Aquarium>();
  for (const d of [...memberAqSnap.docs, ...teacherAqSnap.docs]) {
    aqById.set(d.id, { id: d.id, ...(d.data() as Omit<Aquarium, 'id'>) });
  }
  if (aqById.size === 0) return 0;

  const allUids = new Set<string>();
  for (const aq of aqById.values()) {
    if (aq.lead_student_id) allUids.add(aq.lead_student_id);
    for (const m of aq.member_ids ?? []) allUids.add(m);
    for (const t of aq.teacher_ids ?? []) allUids.add(t);
  }

  const nameByUid = new Map<string, string>();
  await Promise.all(
    Array.from(allUids).map(async (u) => {
      try {
        const snap = await getDoc(doc(firestore, 'users', u));
        if (snap.exists()) {
          const dn = (snap.data() as { display_name?: string }).display_name;
          if (typeof dn === 'string' && dn.trim()) {
            nameByUid.set(u, dn.trim().slice(0, 120));
          }
        }
      } catch {
        // Ignore lookup error
      }
    })
  );

  const batch = writeBatch(firestore);
  let count = 0;
  for (const aq of aqById.values()) {
    const leadName = nameByUid.get(aq.lead_student_id) ?? '';
    const memberNames = Array.from(
      new Set((aq.member_ids ?? []).map((m) => nameByUid.get(m) ?? '').filter(Boolean))
    ).slice(0, 20);
    const teacherNames = Array.from(
      new Set((aq.teacher_ids ?? []).map((t) => nameByUid.get(t) ?? '').filter(Boolean))
    ).slice(0, 10);

    batch.update(doc(firestore, AQUARIUMS_COLLECTION, aq.id), {
      ...(leadName ? { lead_student_name: leadName } : {}),
      member_names: memberNames,
      teacher_names: teacherNames,
    });
    count += 1;
  }

  if (count > 0) {
    await batch.commit();
  }
  return count;
}

/**
 * Admin-only: standardizes (renames) a food item across all matching aquariums
 * in a single batch (optionally also standardizing its amount).
 */
export async function bulkStandardizeFoodAcrossAquariums(
  aquariums: readonly Aquarium[],
  sourceFoodName: string,
  targetFoodName: string,
  currentAdmin: User,
  options?: {
    sourceAmountFilter?: string;
    targetAmount?: string;
    includeClosed?: boolean;
  }
): Promise<{ updatedAquariums: number; updatedRows: number }> {
  if (!currentAdmin?.is_active || currentAdmin.role !== 'admin') {
    throw new AppServiceError(
      'תקנון מזון מרוכז מותר למנהלי מערכת בלבד.',
      'permission-denied'
    );
  }

  const fromFood = sourceFoodName.trim();
  const toFood = targetFoodName.trim();
  if (!fromFood || !toFood) {
    throw new AppServiceError(
      'יש להזין גם את שם המזון הקיים וגם את שם המזון התקני החדש.',
      'validation-error'
    );
  }
  if (toFood.length > 120) {
    throw new AppServiceError(
      'שם המזון ארוך מדי (עד 120 תווים).',
      'validation-error'
    );
  }

  const amountFilter = options?.sourceAmountFilter?.trim() ?? '';
  const nextAmount = options?.targetAmount?.trim() ?? '';
  if (nextAmount.length > 80) {
    throw new AppServiceError(
      'תיאור הכמות ארוך מדי (עד 80 תווים).',
      'validation-error'
    );
  }

  const includeClosed = Boolean(options?.includeClosed);
  const fromFoodLower = fromFood.toLocaleLowerCase('he');
  const amountFilterLower = amountFilter.toLocaleLowerCase('he');

  const updates: Array<{ id: string; feeding_plan: FeedingPlanItem[] }> = [];
  let updatedRows = 0;

  for (const aq of aquariums) {
    if (!includeClosed && aq.status !== 'active') continue;
    const plan = Array.isArray(aq.feeding_plan) ? aq.feeding_plan : [];
    if (plan.length === 0) continue;

    let touched = false;
    const nextPlan: FeedingPlanItem[] = plan.map((row) => {
      const rowFood = (row.food ?? '').trim();
      const rowAmount = (row.amount ?? '').trim();
      const foodMatches = rowFood.toLocaleLowerCase('he') === fromFoodLower;
      const amountMatches =
        !amountFilterLower || rowAmount.toLocaleLowerCase('he') === amountFilterLower;

      if (foodMatches && amountMatches) {
        const finalAmount = nextAmount || rowAmount;
        if (rowFood !== toFood || rowAmount !== finalAmount) {
          touched = true;
          updatedRows += 1;
          return { food: toFood, amount: finalAmount };
        }
      }
      return { food: rowFood, amount: rowAmount };
    });

    if (touched) {
      updates.push({
        id: aq.id,
        feeding_plan: normalizeFeedingPlan(nextPlan),
      });
    }
  }

  if (updates.length === 0) {
    return { updatedAquariums: 0, updatedRows: 0 };
  }

  const firestore = getDbOrThrow();
  try {
    const BATCH_LIMIT = 400;
    for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
      const chunk = updates.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(firestore);
      for (const item of chunk) {
        batch.update(doc(firestore, AQUARIUMS_COLLECTION, item.id), {
          feeding_plan: item.feeding_plan,
        });
      }
      await batch.commit();
    }
    return { updatedAquariums: updates.length, updatedRows };
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בתקנון המזון באקווריומים. נסו שוב.')
    );
  }
}
