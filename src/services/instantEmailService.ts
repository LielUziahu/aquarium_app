import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { Aquarium, DayOfWeek, FeedingPlanItem, User } from '../types/models';
import { formatTempRangeLabel, type TempRangeStatus } from '../utils/tempRange';
import { getSystemSettings } from './settingsService';
import { getAllUsers } from './usersService';

const HEBREW_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export const GOOGLE_APPS_SCRIPT_WEBHOOK_PREFIX = 'https://script.google.com/macros/';

export function isValidInstantEmailWebhookUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return (
    trimmed.length >= 36 &&
    trimmed.length <= 500 &&
    trimmed.startsWith(GOOGLE_APPS_SCRIPT_WEBHOOK_PREFIX)
  );
}

function formatDaysHe(days: DayOfWeek[] | number[] | undefined): string {
  if (!Array.isArray(days) || days.length === 0) return 'ללא ימים קבועים';
  const valid = Array.from(
    new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  ).sort((a, b) => a - b);
  if (valid.length === 0) return 'ללא ימים קבועים';
  return valid.map((d) => HEBREW_DAYS[d]).join(', ');
}

function collectRecipients(
  users: User[],
  teacherIds: string[] | undefined
): string[] {
  const emails = new Set<string>();
  const teacherIdSet = new Set(
    (teacherIds ?? []).map((id) => id.trim()).filter(Boolean)
  );

  for (const user of users) {
    if (!user.is_active || !user.email?.trim()) continue;
    const email = user.email.trim().toLowerCase();
    if (user.role === 'admin') {
      emails.add(email);
    } else if (user.role === 'teacher' && teacherIdSet.has(user.uid)) {
      emails.add(email);
    }
  }

  return Array.from(emails).sort();
}

function resolveNames(uids: string[], usersById: Map<string, User>): string[] {
  const names = new Set<string>();
  for (const uid of uids) {
    const user = usersById.get(uid);
    if (user?.display_name?.trim()) {
      names.add(user.display_name.trim());
    }
  }
  return Array.from(names);
}

async function postToAppsScript(
  webhookUrl: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  if (typeof fetch !== 'function') {
    return { ok: false, error: 'fetch_unavailable' };
  }

  const idToken = auth?.currentUser ? await auth.currentUser.getIdToken() : '';
  if (!idToken) {
    return { ok: false, error: 'not_authenticated' };
  }

  // Use text/plain + credentials: 'omit' to keep this a CORS simple request (no preflight, no multi-account cookie issues).
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, idToken }),
    });

    if (!res.ok) {
      return { ok: false, error: `שגיאת שרת (${res.status}) מ-Google Apps Script.` };
    }

    try {
      const parsed = (await res.json()) as { ok?: boolean; error?: string };
      return { ok: Boolean(parsed?.ok), error: parsed?.error };
    } catch {
      return {
        ok: false,
        error:
          'התקבלה תשובה לא תקינה מ-Google Apps Script. ודאו שהפריסה מוגדרת כ-Web app עם Who has access: Anyone.',
      };
    }
  } catch {
    return {
      ok: false,
      error:
        'לא ניתן להתחבר ל-Google Apps Script. ודאו ש: (1) הכתובת מסתיימת ב-/exec (לא /dev), (2) ב-Deploy מוגדר Who has access: Anyone (ולא Anyone with Google account), ו-(3) אושרו ההרשאות.',
    };
  }
}

export interface InstantNewAquariumEmailParams {
  aquariumId: string;
  codeOrName: string;
  location: string;
  purpose: string;
  leadStudentId: string;
  memberIds: string[];
  teacherIds: string[];
  scheduleDays: DayOfWeek[];
  cleaningDays: DayOfWeek[];
  needsHolidayCare: boolean;
  dailyFeedingsCount: number;
  feedingPlan: FeedingPlanItem[];
  appUrl: string;
}

/**
 * Non-blocking instant email trigger for a newly created aquarium.
 * If Google Apps Script confirms delivery (`ok: true`), stamps `qr_email_sent_at`
 * on the aquarium document so the backup GitHub Actions cron will not send a duplicate.
 */
export async function triggerInstantNewAquariumEmail(
  params: InstantNewAquariumEmailParams
): Promise<boolean> {
  try {
    const settings = await getSystemSettings();
    const webhookUrl = (settings.instant_email_webhook_url ?? '').trim();
    if (!isValidInstantEmailWebhookUrl(webhookUrl)) {
      return false;
    }

    const users = await getAllUsers();
    const recipients = collectRecipients(users, params.teacherIds);
    if (recipients.length === 0) {
      return false;
    }

    const usersById = new Map(users.map((u) => [u.uid, u]));
    const leadStudentName =
      usersById.get(params.leadStudentId)?.display_name?.trim() || 'לא שויך';
    const memberNames = resolveNames(params.memberIds, usersById);
    const teacherNames = resolveNames(params.teacherIds, usersById);

    const scheduleBase = formatDaysHe(params.scheduleDays);
    const scheduleLabel = params.needsHolidayCare
      ? `${scheduleBase} (כולל שבתות וחגים)`
      : scheduleBase;
    const cleaningLabel =
      params.cleaningDays.length > 0 ? formatDaysHe(params.cleaningDays) : '';

    const result = await postToAppsScript(webhookUrl, {
      type: 'new_aquarium',
      recipients,
      payload: {
        aquariumId: params.aquariumId,
        codeOrName: params.codeOrName,
        location: params.location,
        purpose: params.purpose,
        leadStudentName,
        memberNames,
        teacherNames,
        scheduleLabel,
        cleaningLabel,
        dailyFeedingsCount: params.dailyFeedingsCount,
        feedingPlan: params.feedingPlan,
        appUrl: params.appUrl,
      },
    });

    if (result.ok && db) {
      try {
        await updateDoc(doc(db, 'aquariums', params.aquariumId), {
          qr_email_sent_at: serverTimestamp(),
        });
      } catch {
        // Non-fatal: email was already delivered immediately.
      }
      return true;
    }
    return false;
  } catch {
    // Non-fatal: GitHub Actions remains active as an automatic backup.
    return false;
  }
}

export interface InstantIssueAlertEmailParams {
  issueId: string;
  aquarium: Aquarium;
  reportedByName: string;
  description: string;
  appUrl: string;
}

/**
 * Non-blocking instant email trigger for a newly reported malfunction issue.
 * Stamps `email_notified_at` on the issue document upon confirmation to prevent duplicates.
 */
export async function triggerInstantIssueAlertEmail(
  params: InstantIssueAlertEmailParams
): Promise<boolean> {
  try {
    const settings = await getSystemSettings();
    const webhookUrl = (settings.instant_email_webhook_url ?? '').trim();
    if (!isValidInstantEmailWebhookUrl(webhookUrl)) {
      return false;
    }

    const users = await getAllUsers();
    const recipients = collectRecipients(users, params.aquarium.teacher_ids);
    if (recipients.length === 0) {
      return false;
    }

    const result = await postToAppsScript(webhookUrl, {
      type: 'issue_report',
      recipients,
      payload: {
        issueId: params.issueId,
        aquariumId: params.aquarium.id,
        aquariumName: params.aquarium.code_or_name,
        location: params.aquarium.location?.trim() ?? '',
        reportedByName: params.reportedByName,
        description: params.description,
        appUrl: params.appUrl,
      },
    });

    if (result.ok && db) {
      try {
        await updateDoc(doc(db, 'issue_reports', params.issueId), {
          email_notified_at: serverTimestamp(),
        });
      } catch {
        // Non-fatal.
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface InstantTempAlertEmailParams {
  aquarium: Aquarium;
  temperatureC: number;
  rangeStatus: TempRangeStatus;
  recordedByName: string;
  appUrl: string;
}

/**
 * Non-blocking instant email alert when a recorded water temperature is out of
 * the aquarium's configured safe range. Uses the existing `issue_report` webhook
 * type so already-deployed Google Apps Script URLs deliver it immediately without redeploy.
 */
export async function triggerInstantTempAlertEmail(
  params: InstantTempAlertEmailParams
): Promise<boolean> {
  try {
    const settings = await getSystemSettings();
    const webhookUrl = (settings.instant_email_webhook_url ?? '').trim();
    if (!isValidInstantEmailWebhookUrl(webhookUrl)) {
      return false;
    }

    const users = await getAllUsers();
    const recipients = collectRecipients(users, params.aquarium.teacher_ids);
    if (recipients.length === 0) {
      return false;
    }

    const directionLabel =
      params.rangeStatus.direction === 'low'
        ? 'נמוכה מהטווח התקין'
        : params.rangeStatus.direction === 'high'
          ? 'גבוהה מהטווח התקין'
          : 'חריגה מהטווח התקין';
    const rangeLabel = formatTempRangeLabel(
      params.rangeStatus.min,
      params.rangeStatus.max
    );
    const description = rangeLabel
      ? `התראת חריגת טמפרטורה! נמדדו ${params.temperatureC}°C (${directionLabel} — טווח תקין: ${rangeLabel}).`
      : `התראת חריגת טמפרטורה! נמדדו ${params.temperatureC}°C (${directionLabel}).`;

    const result = await postToAppsScript(webhookUrl, {
      type: 'issue_report',
      recipients,
      payload: {
        issueId: `temp-alert-${params.aquarium.id}-${Date.now()}`,
        aquariumId: params.aquarium.id,
        aquariumName: params.aquarium.code_or_name,
        location: params.aquarium.location?.trim() ?? '',
        reportedByName: params.recordedByName,
        description,
        appUrl: params.appUrl,
      },
    });

    return Boolean(result.ok);
  } catch {
    return false;
  }
}

/**
 * Sends a test email from the Admin Settings tab to verify the Google Apps Script Web App URL.
 */
export async function sendInstantTestEmail(
  webhookUrl: string,
  recipientEmail: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanUrl = webhookUrl.trim();
  if (!isValidInstantEmailWebhookUrl(cleanUrl)) {
    return {
      ok: false,
      error: 'כתובת ה-Web App חייבת להתחיל ב-https://script.google.com/macros/',
    };
  }
  if (!cleanUrl.endsWith('/exec')) {
    return {
      ok: false,
      error: 'הכתובת חייבת להסתיים ב-/exec (לא /dev). העתיקו את הכתובת ממסך Deploy -> New deployment.',
    };
  }
  const cleanEmail = recipientEmail.trim().toLowerCase();
  if (!cleanEmail) {
    return { ok: false, error: 'לא נמצאה כתובת דוא״ל למשלוח בדיקה.' };
  }
  return postToAppsScript(cleanUrl, {
    type: 'test',
    recipients: [cleanEmail],
    payload: {},
  });
}
