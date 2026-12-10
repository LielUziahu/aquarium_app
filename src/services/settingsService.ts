import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, getDbOrThrow } from '../lib/firebase';
import {
  BOOTSTRAP_ADMIN_EMAILS,
  DEFAULT_AQUARIUM_LOCATIONS,
  DEFAULT_AQUARIUM_PURPOSES,
  DEFAULT_SYSTEM_SETTINGS,
  type SystemSettings,
} from '../types/models';
import { AppServiceError, translateFirestoreError } from './errors';
import {
  isBootstrapAdminEmail,
  normalizeEmail,
  normalizeEmailList,
} from './permissions';

export const SYSTEM_SETTINGS_COLLECTION = 'system_settings';
export const SYSTEM_SETTINGS_DOC_ID = 'default';

function normalizePresetList(values: string[] | undefined | null, fallback: string[]): string[] {
  if (!Array.isArray(values)) return [...fallback];
  const cleaned = Array.from(
    new Set(
      values
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((item) => item.length > 0)
    )
  );
  return cleaned;
}

export function mergeWithDefaultSettings(
  raw?: Partial<SystemSettings> | null
): SystemSettings {
  if (!raw) {
    return {
      ...DEFAULT_SYSTEM_SETTINGS,
      preapproved_admins: [...DEFAULT_SYSTEM_SETTINGS.preapproved_admins],
      preapproved_teachers: [...DEFAULT_SYSTEM_SETTINGS.preapproved_teachers],
      preapproved_duty: [...DEFAULT_SYSTEM_SETTINGS.preapproved_duty],
      purposes: [...DEFAULT_SYSTEM_SETTINGS.purposes],
      action_types: [...DEFAULT_SYSTEM_SETTINGS.action_types],
      malfunction_presets: [...DEFAULT_SYSTEM_SETTINGS.malfunction_presets],
      locations: [...DEFAULT_AQUARIUM_LOCATIONS],
      instant_email_webhook_url: '',
      enable_tv_display: true,
    };
  }

  const preapprovedAdmins = normalizeEmailList([
    ...BOOTSTRAP_ADMIN_EMAILS,
    ...(raw.preapproved_admins ?? DEFAULT_SYSTEM_SETTINGS.preapproved_admins),
  ]);

  const preapprovedTeachers = normalizeEmailList(
    raw.preapproved_teachers ?? DEFAULT_SYSTEM_SETTINGS.preapproved_teachers
  ).filter((email) => !preapprovedAdmins.includes(email));

  const preapprovedDuty = normalizeEmailList(
    raw.preapproved_duty ?? DEFAULT_SYSTEM_SETTINGS.preapproved_duty
  ).filter(
    (email) =>
      !preapprovedAdmins.includes(email) && !preapprovedTeachers.includes(email)
  );

  return {
    students_view_all_aquariums:
      typeof raw.students_view_all_aquariums === 'boolean'
        ? raw.students_view_all_aquariums
        : DEFAULT_SYSTEM_SETTINGS.students_view_all_aquariums,
    group_members_can_edit_aquarium:
      typeof raw.group_members_can_edit_aquarium === 'boolean'
        ? raw.group_members_can_edit_aquarium
        : DEFAULT_SYSTEM_SETTINGS.group_members_can_edit_aquarium,
    lead_student_can_remove_members:
      typeof raw.lead_student_can_remove_members === 'boolean'
        ? raw.lead_student_can_remove_members
        : DEFAULT_SYSTEM_SETTINGS.lead_student_can_remove_members,
    enable_daily_reminder_1300:
      typeof raw.enable_daily_reminder_1300 === 'boolean'
        ? raw.enable_daily_reminder_1300
        : DEFAULT_SYSTEM_SETTINGS.enable_daily_reminder_1300,
    preapproved_admins: preapprovedAdmins,
    preapproved_teachers: preapprovedTeachers,
    preapproved_duty: preapprovedDuty,
    purposes: normalizePresetList(raw.purposes, DEFAULT_SYSTEM_SETTINGS.purposes),
    action_types: normalizePresetList(raw.action_types, DEFAULT_SYSTEM_SETTINGS.action_types),
    malfunction_presets: normalizePresetList(
      raw.malfunction_presets,
      DEFAULT_SYSTEM_SETTINGS.malfunction_presets
    ),
    locations: normalizePresetList(raw.locations, [...DEFAULT_AQUARIUM_LOCATIONS]),
    instant_email_webhook_url:
      typeof raw.instant_email_webhook_url === 'string'
        ? raw.instant_email_webhook_url.trim()
        : '',
    enable_tv_display:
      typeof raw.enable_tv_display === 'boolean'
        ? raw.enable_tv_display
        : true,
  };
}

export async function getSystemSettings(): Promise<SystemSettings> {
  if (!db) return mergeWithDefaultSettings(null);
  try {
    const snap = await getDoc(
      doc(db, SYSTEM_SETTINGS_COLLECTION, SYSTEM_SETTINGS_DOC_ID)
    );
    if (!snap.exists()) {
      return mergeWithDefaultSettings(null);
    }
    return mergeWithDefaultSettings(snap.data() as Partial<SystemSettings>);
  } catch {
    return mergeWithDefaultSettings(null);
  }
}

export function subscribeSystemSettings(
  onData: (settings: SystemSettings) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData(mergeWithDefaultSettings(null));
    return () => {};
  }

  const ref = doc(db, SYSTEM_SETTINGS_COLLECTION, SYSTEM_SETTINGS_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(mergeWithDefaultSettings(null));
      } else {
        onData(mergeWithDefaultSettings(snap.data() as Partial<SystemSettings>));
      }
    },
    (err) => {
      onData(mergeWithDefaultSettings(null));
      if (onError) {
        onError(new Error(translateFirestoreError(err, 'שגיאה בטעינת הגדרות המערכת.')));
      }
    }
  );
}

const REQUIRED_NEW_ROOMS = ['מעבדה', 'חדר אצות'] as const;
const MAX_LOCATIONS_COUNT = 20;
const MAX_PURPOSES_COUNT = 15;

export async function ensureDefaultSystemSettings(): Promise<void> {
  if (!db) return;
  const ref = doc(db, SYSTEM_SETTINGS_COLLECTION, SYSTEM_SETTINGS_DOC_ID);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, mergeWithDefaultSettings(null));
    return;
  }

  const data = snap.data() as Partial<SystemSettings>;
  const existingAdmins = normalizeEmailList(data.preapproved_admins);
  const missingBootstrapAdmin = BOOTSTRAP_ADMIN_EMAILS.some(
    (email) => !existingAdmins.includes(email)
  );
  const hasLocationsArray = Array.isArray(data.locations);
  const existingLocations = hasLocationsArray
    ? normalizePresetList(data.locations, [])
    : [];
  const missingNewRooms = hasLocationsArray
    ? REQUIRED_NEW_ROOMS.filter((room) => !existingLocations.includes(room))
    : [];
  const canAppendMissingRooms =
    missingNewRooms.length > 0 && existingLocations.length < MAX_LOCATIONS_COUNT;

  const hasPurposesArray = Array.isArray(data.purposes);
  const existingPurposes = hasPurposesArray
    ? normalizePresetList(data.purposes, [])
    : [];
  const missingDefaultPurposes = hasPurposesArray
    ? DEFAULT_AQUARIUM_PURPOSES.filter(
        (purpose) => !existingPurposes.includes(purpose)
      )
    : [];
  const canAppendMissingPurposes =
    missingDefaultPurposes.length > 0 &&
    existingPurposes.length < MAX_PURPOSES_COUNT;

  const missingDuty = !Array.isArray(data.preapproved_duty);

  if (
    missingBootstrapAdmin ||
    !hasLocationsArray ||
    canAppendMissingRooms ||
    !hasPurposesArray ||
    canAppendMissingPurposes ||
    missingDuty
  ) {
    const nextLocations = !hasLocationsArray
      ? [...DEFAULT_AQUARIUM_LOCATIONS]
      : [...existingLocations, ...missingNewRooms].slice(0, MAX_LOCATIONS_COUNT);

    const nextPurposes = !hasPurposesArray
      ? [...DEFAULT_AQUARIUM_PURPOSES]
      : [...existingPurposes, ...missingDefaultPurposes].slice(
          0,
          MAX_PURPOSES_COUNT
        );

    await setDoc(
      ref,
      mergeWithDefaultSettings({
        ...data,
        locations: nextLocations,
        purposes: nextPurposes,
      }),
      { merge: true }
    );
  }
}

export async function updateSystemSettings(
  updates: Partial<SystemSettings>
): Promise<SystemSettings> {
  const firestore = getDbOrThrow();
  try {
    const current = await getSystemSettings();
    const merged = mergeWithDefaultSettings({
      ...current,
      ...updates,
    });

    if (merged.purposes.length === 0) {
      throw new AppServiceError('יש להשאיר לפחות ייעוד אקווריום אחד ברשימה.', 'validation-error');
    }
    if (merged.action_types.length === 0) {
      throw new AppServiceError('יש להשאיר לפחות סוג פעולה אחד ברשימה.', 'validation-error');
    }
    const webhookUrl = (merged.instant_email_webhook_url ?? '').trim();
    if (
      webhookUrl !== '' &&
      (!webhookUrl.startsWith('https://script.google.com/macros/') ||
        webhookUrl.length < 36 ||
        webhookUrl.length > 500)
    ) {
      throw new AppServiceError(
        'כתובת השליחה המיידית חייבת להיות כתובת Google Apps Script Web App תקינה (https://script.google.com/macros/...).',
        'validation-error'
      );
    }

    await setDoc(
      doc(firestore, SYSTEM_SETTINGS_COLLECTION, SYSTEM_SETTINGS_DOC_ID),
      merged,
      { merge: true }
    );
    return merged;
  } catch (err) {
    throw new AppServiceError(
      translateFirestoreError(err, 'שגיאה בשמירת הגדרות המערכת.')
    );
  }
}

export type PreapprovedEmailListKey =
  | 'preapproved_admins'
  | 'preapproved_teachers'
  | 'preapproved_duty';

export async function addPreapprovedEmail(
  list: PreapprovedEmailListKey,
  email: string
): Promise<SystemSettings> {
  const normalized = normalizeEmail(email);
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new AppServiceError('יש להזין כתובת דוא״ל תקינה.', 'validation-error');
  }

  const current = await getSystemSettings();
  if (list === 'preapproved_admins') {
    const preapproved_admins = normalizeEmailList([
      ...current.preapproved_admins,
      normalized,
    ]);
    const preapproved_teachers = current.preapproved_teachers.filter(
      (e) => e !== normalized
    );
    const preapproved_duty = current.preapproved_duty.filter(
      (e) => e !== normalized
    );
    return updateSystemSettings({
      preapproved_admins,
      preapproved_teachers,
      preapproved_duty,
    });
  }

  if (isBootstrapAdminEmail(normalized)) {
    throw new AppServiceError(
      `כתובת המנהל הראשי (${normalized}) קבועה ברשימת מנהלי המערכת ולא ניתן להעביר אותה לרשימה אחרת.`,
      'validation-error'
    );
  }

  if (list === 'preapproved_teachers') {
    const preapproved_teachers = normalizeEmailList([
      ...current.preapproved_teachers,
      normalized,
    ]);
    const preapproved_admins = current.preapproved_admins.filter(
      (e) => e !== normalized
    );
    const preapproved_duty = current.preapproved_duty.filter(
      (e) => e !== normalized
    );
    return updateSystemSettings({
      preapproved_admins,
      preapproved_teachers,
      preapproved_duty,
    });
  }

  const preapproved_duty = normalizeEmailList([
    ...current.preapproved_duty,
    normalized,
  ]);
  const preapproved_admins = current.preapproved_admins.filter(
    (e) => e !== normalized
  );
  const preapproved_teachers = current.preapproved_teachers.filter(
    (e) => e !== normalized
  );
  return updateSystemSettings({
    preapproved_admins,
    preapproved_teachers,
    preapproved_duty,
  });
}

export async function removePreapprovedEmail(
  list: PreapprovedEmailListKey,
  email: string
): Promise<SystemSettings> {
  const normalized = normalizeEmail(email);
  if (list === 'preapproved_admins' && isBootstrapAdminEmail(normalized)) {
    throw new AppServiceError(
      `לא ניתן להסיר מנהל מערכת ראשי קבוע (${normalized}).`,
      'validation-error'
    );
  }

  const current = await getSystemSettings();
  const nextList = current[list].filter((e) => e !== normalized);
  return updateSystemSettings({ [list]: nextList });
}
