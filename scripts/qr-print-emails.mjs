import { pathToFileURL } from 'node:url';
import { sendPushToUsers } from './fcm-push.mjs';

export const ISRAEL_TZ = 'Asia/Jerusalem';

const HEBREW_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toJsDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'object' && typeof value.toDate === 'function') {
    const d = value.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Formats a timestamp strictly in Israel Time (Asia/Jerusalem) as DD/MM/YYYY HH:mm.
 */
export function formatIsraelDateTime(value) {
  const date = toJsDate(value);
  if (!date) return 'לא צוין';

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: ISRAEL_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const rawHour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

/**
 * Formats a timestamp strictly in Israel Time (Asia/Jerusalem) as DD/MM/YYYY.
 */
export function formatIsraelShortDate(value) {
  const date = toJsDate(value);
  if (!date) return 'לא צוין';

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: ISRAEL_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);

  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  return `${day}/${month}/${year}`;
}

export function formatScheduleDaysHe(days) {
  if (!Array.isArray(days) || days.length === 0) return 'ללא ימים קבועים';
  const valid = Array.from(
    new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  ).sort((a, b) => a - b);
  if (valid.length === 0) return 'ללא ימים קבועים';
  return valid.map((d) => HEBREW_DAYS[d]).join(', ');
}

/**
 * Filters active aquariums that have NOT had their QR print email sent yet
 * (`qr_email_sent_at == null`), sorted oldest-first by `created_at`.
 */
export function filterAquariumsPendingQrEmail(aquariums = []) {
  return aquariums
    .filter(
      (aq) =>
        aq &&
        aq.id &&
        aq.status === 'active' &&
        aq.qr_email_sent_at == null
    )
    .sort((a, b) => {
      const aTime = toJsDate(a.created_at)?.getTime() ?? 0;
      const bTime = toJsDate(b.created_at)?.getTime() ?? 0;
      return aTime - bTime;
    });
}

/**
 * Collects unique, lowercased email addresses for all active System Admins (`role === 'admin'`).
 */
export function collectActiveAdminEmails(users = []) {
  const emails = new Set();
  for (const user of users) {
    if (
      user &&
      user.is_active === true &&
      user.role === 'admin' &&
      typeof user.email === 'string' &&
      user.email.trim()
    ) {
      emails.add(user.email.trim().toLowerCase());
    }
  }
  return Array.from(emails).sort();
}

/**
 * Collects deduplicated recipient emails for a new aquarium's QR print email:
 * ALL active System Admins (`role === 'admin'`) PLUS ALL active assigned
 * supervising teachers listed in `aquarium.teacher_ids`.
 */
export function collectQrPrintRecipients(aquarium, usersById, allUsers = []) {
  const recipients = new Set(collectActiveAdminEmails(allUsers));

  const rawTeacherIds = Array.isArray(aquarium?.teacher_ids)
    ? aquarium.teacher_ids
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter(Boolean)
    : [];

  const lookupUser = (uid) => {
    if (usersById instanceof Map) return usersById.get(uid);
    if (usersById && typeof usersById === 'object') return usersById[uid];
    return allUsers.find((u) => u && u.uid === uid);
  };

  for (const uid of rawTeacherIds) {
    const teacher = lookupUser(uid);
    if (
      teacher &&
      teacher.is_active === true &&
      (teacher.role === 'teacher' || teacher.role === 'admin') &&
      typeof teacher.email === 'string' &&
      teacher.email.trim()
    ) {
      recipients.add(teacher.email.trim().toLowerCase());
    }
  }

  return Array.from(recipients).sort();
}

/**
 * Collects deduplicated active recipient UIDs for a new aquarium's QR print push:
 * ALL active System Admins (`role === 'admin'`) PLUS ALL active assigned
 * supervising teachers listed in `aquarium.teacher_ids`.
 */
export function collectQrPrintRecipientUids(aquarium, usersById, allUsers = []) {
  const uids = new Set();
  for (const user of allUsers) {
    if (
      user &&
      user.is_active === true &&
      user.role === 'admin' &&
      typeof user.uid === 'string' &&
      user.uid.trim()
    ) {
      uids.add(user.uid.trim());
    }
  }

  const rawTeacherIds = Array.isArray(aquarium?.teacher_ids)
    ? aquarium.teacher_ids
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter(Boolean)
    : [];

  const lookupUser = (uid) => {
    if (usersById instanceof Map) return usersById.get(uid);
    if (usersById && typeof usersById === 'object') return usersById[uid];
    return allUsers.find((u) => u && u.uid === uid);
  };

  for (const uid of rawTeacherIds) {
    const teacher = lookupUser(uid);
    if (
      teacher &&
      teacher.is_active === true &&
      (teacher.role === 'teacher' || teacher.role === 'admin') &&
      typeof teacher.uid === 'string' &&
      teacher.uid.trim()
    ) {
      uids.add(teacher.uid.trim());
    }
  }

  return Array.from(uids).sort();
}

/**
 * Builds a clean, filesystem-safe downloadable PNG filename (`QR-<safeName>.png`).
 */
export function buildQrPrintFileName(codeOrName, aquariumId = 'aquarium') {
  const raw =
    typeof codeOrName === 'string' && codeOrName.trim()
      ? codeOrName.trim()
      : String(aquariumId || 'aquarium').trim();

  const cleaned = raw
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 56);

  const fallbackId = String(aquariumId || 'aquarium')
    .replace(/[^A-Za-z0-9_-]+/g, '')
    .slice(0, 32);

  return `QR-${cleaned || fallbackId || 'aquarium'}.png`;
}

function resolveUserDisplayName(uid, usersById) {
  if (!uid) return '';
  let user = null;
  if (usersById instanceof Map) {
    user = usersById.get(uid);
  } else if (usersById && typeof usersById === 'object') {
    user = usersById[uid];
  }
  if (user && typeof user.display_name === 'string' && user.display_name.trim()) {
    return user.display_name.trim();
  }
  return uid;
}

/**
 * Renders an XSS-safe RTL Hebrew HTML email, plain-text fallback, and subject
 * for a newly created aquarium, with a direct link button to the printable QR page
 * (no PNG attachment).
 */
export function renderQrPrintEmail({
  aquarium,
  usersById,
  appUrl = 'https://lieluziahu.github.io/aquarium_app/',
}) {
  const baseUrl = appUrl.endsWith('/') ? appUrl : `${appUrl}/`;
  const aquariumId = aquarium?.id || '';
  const codeOrName =
    typeof aquarium?.code_or_name === 'string' && aquarium.code_or_name.trim()
      ? aquarium.code_or_name.trim()
      : aquariumId || 'אקווריום חדש';
  const location =
    typeof aquarium?.location === 'string' ? aquarium.location.trim() : '';
  const purpose =
    typeof aquarium?.purpose === 'string' ? aquarium.purpose.trim() : '';

  const leadName =
    resolveUserDisplayName(aquarium?.lead_student_id, usersById) || 'לא שויך';
  const memberIds = Array.isArray(aquarium?.member_ids) ? aquarium.member_ids : [];
  const memberNames = Array.from(
    new Set(
      memberIds
        .map((uid) => resolveUserDisplayName(uid, usersById))
        .filter(Boolean)
    )
  );
  const teacherIds = Array.isArray(aquarium?.teacher_ids) ? aquarium.teacher_ids : [];
  const teacherNames = Array.from(
    new Set(
      teacherIds
        .map((uid) => resolveUserDisplayName(uid, usersById))
        .filter(Boolean)
    )
  );

  const scheduleBase = formatScheduleDaysHe(aquarium?.schedule_days);
  const scheduleLabel = aquarium?.needs_holiday_care
    ? `${scheduleBase} (כולל שבתות וחגים)`
    : scheduleBase;

  const validCleaningDays = Array.isArray(aquarium?.cleaning_days)
    ? Array.from(
        new Set(
          aquarium.cleaning_days.filter(
            (d) => Number.isInteger(d) && d >= 0 && d <= 6
          )
        )
      ).sort((a, b) => a - b)
    : [];
  const cleaningLabel =
    validCleaningDays.length > 0 ? formatScheduleDaysHe(validCleaningDays) : '';

  const dailyFeedings =
    typeof aquarium?.daily_feedings_count === 'number' &&
    Number.isInteger(aquarium.daily_feedings_count) &&
    aquarium.daily_feedings_count >= 1 &&
    aquarium.daily_feedings_count <= 5
      ? aquarium.daily_feedings_count
      : 1;

  const feedingPlan = Array.isArray(aquarium?.feeding_plan)
    ? aquarium.feeding_plan.filter(
        (row) =>
          row &&
          typeof row.food === 'string' &&
          row.food.trim() &&
          typeof row.amount === 'string' &&
          row.amount.trim()
      )
    : [];

  const createdTimeHe = formatIsraelDateTime(aquarium?.created_at);
  const startDateHe = formatIsraelShortDate(aquarium?.created_at);
  const tankUrl = `${baseUrl}#/aquariums/${encodeURIComponent(aquariumId)}`;
  const printPageUrl = `${tankUrl}/qr`;
  const attachments = [];

  const locationSuffix = location ? ` (${location})` : '';
  const subject = `קוד QR חדש להדפסה — ${codeOrName}${locationSuffix} | המגמה לחקלאות ימית`;

  const feedingPlanHtml =
    feedingPlan.length > 0
      ? `
        <div style="margin-top:18px;text-align:right;">
          <div style="font-size:13px;font-weight:700;color:#0f766e;margin-bottom:8px;">תפריט האכלה (מזון וכמות):</div>
          <table dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #cbd5e1;border-radius:10px;font-size:13px;">
            <thead>
              <tr style="background:#f1f5f9;color:#334155;">
                <th style="padding:8px 12px;text-align:right;border-bottom:1px solid #cbd5e1;">מזון</th>
                <th style="padding:8px 12px;text-align:right;border-bottom:1px solid #cbd5e1;">כמות</th>
              </tr>
            </thead>
            <tbody>
              ${feedingPlan
                .map(
                  (row) => `
                <tr>
                  <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;text-align:right;">${escapeHtml(row.food.trim())}</td>
                  <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(row.amount.trim())}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
      : '';

  const html = `<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  </head>
  <body dir="rtl" style="margin:0;padding:20px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;direction:rtl;text-align:right;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #cbd5e1;overflow:hidden;">
      <div style="background:#0f766e;color:#ffffff;padding:20px 24px;text-align:right;">
        <div style="font-size:12px;opacity:0.92;">המגמה לחקלאות ימית • מבואות ים</div>
        <h1 style="margin:6px 0 4px;font-size:21px;">נוצר אקווריום חדש — קוד QR להדפסה</h1>
        <div style="font-size:13px;opacity:0.95;">${escapeHtml(createdTimeHe)} (שעון ישראל)</div>
      </div>

      <div style="padding:20px 24px;text-align:right;">
        <table dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;font-size:14px;">
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:150px;font-weight:700;text-align:right;">אקווריום:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:700;text-align:right;">${escapeHtml(codeOrName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">מיקום / חממה:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(location || 'לא צוין')}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">ייעוד:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(purpose || 'לא צוין')}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">תלמיד אחראי:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:600;text-align:right;">${escapeHtml(leadName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">חברי קבוצה:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(memberNames.length > 0 ? memberNames.join(', ') : leadName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">מורים מלווים:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(teacherNames.length > 0 ? teacherNames.join(', ') : 'לא שויכו')}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">תאריך פתיחה:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(startDateHe)} (${escapeHtml(createdTimeHe)})</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;${cleaningLabel ? 'border-bottom:1px solid #e2e8f0;' : ''}color:#64748b;font-weight:700;text-align:right;">ימי האכלה:</td>
            <td style="padding:10px 14px;${cleaningLabel ? 'border-bottom:1px solid #e2e8f0;' : ''}color:#334155;text-align:right;">${escapeHtml(scheduleLabel)}${dailyFeedings > 1 ? ` • ${dailyFeedings} האכלות ביום` : ''}</td>
          </tr>${
            cleaningLabel
              ? `
          <tr>
            <td style="padding:10px 14px;color:#64748b;font-weight:700;text-align:right;">ימי ניקוי:</td>
            <td style="padding:10px 14px;color:#334155;text-align:right;">${escapeHtml(cleaningLabel)}</td>
          </tr>`
              : ''
          }
        </table>

        ${feedingPlanHtml}

        <div style="margin-top:24px;text-align:center;">
          <a href="${escapeHtml(printPageUrl)}" style="display:inline-block;padding:12px 26px;border-radius:12px;background:#0f766e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;">
            פתיחת דף הדפסת QR לאקווריום
          </a>
        </div>
        <div style="margin-top:10px;text-align:center;font-size:12px;">
          <a href="${escapeHtml(tankUrl)}" style="color:#0f766e;text-decoration:underline;">מעבר למסך האקווריום במערכת</a>
        </div>
      </div>

      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:right;">
        הודעה זו נשלחה אוטומטית למנהלי המערכת ולמורים המלווים ממערכת ניהול האקווריומים של המגמה לחקלאות ימית, מבואות ים.
      </div>
    </div>
  </body>
</html>`;

  const textLines = [
    `קוד QR חדש להדפסה — ${codeOrName}${locationSuffix}`,
    'המגמה לחקלאות ימית • מבואות ים',
    `מיקום / חממה: ${location || 'לא צוין'}`,
    `ייעוד: ${purpose || 'לא צוין'}`,
    `תלמיד אחראי: ${leadName}`,
    `חברי קבוצה: ${memberNames.length > 0 ? memberNames.join(', ') : leadName}`,
    `מורים מלווים: ${teacherNames.length > 0 ? teacherNames.join(', ') : 'לא שויכו'}`,
    `תאריך פתיחה: ${startDateHe} (${createdTimeHe})`,
    `ימי האכלה: ${scheduleLabel}${dailyFeedings > 1 ? ` (${dailyFeedings} האכלות ביום)` : ''}`,
    ...(cleaningLabel ? [`ימי ניקוי: ${cleaningLabel}`] : []),
  ];

  if (feedingPlan.length > 0) {
    textLines.push('', 'תפריט האכלה:');
    for (const row of feedingPlan) {
      textLines.push(`- ${row.food.trim()}: ${row.amount.trim()}`);
    }
  }

  textLines.push(
    '',
    `דף הדפסת QR: ${printPageUrl}`,
    `מסך האקווריום: ${tankUrl}`
  );

  return {
    subject,
    html,
    text: textLines.join('\n'),
    attachments,
    qrUrl: tankUrl,
    printPageUrl,
  };
}

export async function runQrPrintEmails() {
  const appUrl = process.env.APP_URL || 'https://lieluziahu.github.io/aquarium_app/';
  const serviceAccountRaw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpPort = Number(process.env.SMTP_PORT || '587');
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const smtpFrom = (process.env.SMTP_FROM || smtpUser).trim();

  if (!serviceAccountRaw || !smtpHost || !smtpUser || !smtpPass) {
    const missing = [];
    if (!serviceAccountRaw) missing.push('FIREBASE_SERVICE_ACCOUNT_JSON');
    if (!smtpHost) missing.push('SMTP_HOST');
    if (!smtpUser) missing.push('SMTP_USER');
    if (!smtpPass) missing.push('SMTP_PASS');
    console.warn(
      `[qr-print-emails] Missing required GitHub Secrets: ${missing.join(', ')}. Configure them in Settings -> Secrets and variables -> Actions. Skipping cleanly.`
    );
    return;
  }

  const [
    { cert, getApps, initializeApp },
    { FieldValue, getFirestore },
    { getMessaging },
    nodemailerMod,
  ] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/firestore'),
    import('firebase-admin/messaging'),
    import('nodemailer'),
  ]);
  const nodemailer = nodemailerMod.default ?? nodemailerMod;

  const serviceAccount = JSON.parse(serviceAccountRaw);
  const adminApp =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({ credential: cert(serviceAccount) });
  const db = getFirestore(adminApp);
  const messaging = getMessaging(adminApp);

  const aquariumsSnap = await db
    .collection('aquariums')
    .where('status', '==', 'active')
    .get();

  const rawAquariums = aquariumsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const pendingAquariums = filterAquariumsPendingQrEmail(rawAquariums);

  if (pendingAquariums.length === 0) {
    console.log('[qr-print-emails] No newly created aquariums pending QR print email.');
    return;
  }

  const usersSnap = await db.collection('users').get();
  const users = usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const usersById = new Map(users.map((u) => [u.uid, u]));

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: { user: smtpUser, pass: smtpPass },
  });

  let sentCount = 0;

  for (const aquarium of pendingAquariums) {
    const recipientEmails = collectQrPrintRecipients(aquarium, usersById, users);
    if (recipientEmails.length === 0) {
      console.warn(
        `[qr-print-emails] No active admin or assigned teacher recipients found for aquarium ${aquarium.id}. Skipping.`
      );
      continue;
    }

    const emailPayload = renderQrPrintEmail({
      aquarium,
      usersById,
      appUrl,
    });

    const info = await transporter.sendMail({
      from: smtpFrom,
      to: recipientEmails.join(', '),
      subject: emailPayload.subject,
      text: emailPayload.text,
      html: emailPayload.html,
    });

    await db.collection('aquariums').doc(aquarium.id).update({
      qr_email_sent_at: FieldValue.serverTimestamp(),
    });

    // Also send targeted Web Push notification to active Admins + assigned Teachers
    try {
      const recipientUids = collectQrPrintRecipientUids(aquarium, usersById, users);
      if (recipientUids.length > 0) {
        const aqName = aquarium.code_or_name || aquarium.id || 'אקווריום חדש';
        const loc = typeof aquarium.location === 'string' && aquarium.location.trim()
          ? ` (${aquarium.location.trim()})`
          : '';
        const pushRes = await sendPushToUsers({
          db,
          messaging,
          users,
          targetUids: recipientUids,
          title: `קוד QR חדש להדפסה — ${aqName}`,
          body: `נוצר אקווריום חדש${loc}. לחצו לפתיחת דף הדפסת תווית ה-QR.`,
          url: `#/aquariums/${encodeURIComponent(aquarium.id)}/qr`,
          type: 'new_aquarium',
          aquariumId: aquarium.id,
          appUrl,
        });
        if (pushRes.targetedTokens > 0) {
          console.log(
            `[qr-print-emails] Push sent for aquarium ${aquarium.id}: ${pushRes.successCount}/${pushRes.targetedTokens} delivered.`
          );
        }
      }
    } catch (pushErr) {
      console.warn(
        `[qr-print-emails] Non-fatal push error for aquarium ${aquarium.id}:`,
        pushErr instanceof Error ? pushErr.message : pushErr
      );
    }

    sentCount += 1;
    console.log(
      `[qr-print-emails] Sent QR print email (${info.messageId || 'ok'}) for aquarium ${aquarium.id} (${aquarium.code_or_name || aquarium.id}) to ${recipientEmails.length} recipient(s).`
    );
  }

  console.log(`[qr-print-emails] Completed: emailed ${sentCount} new aquarium QR label(s).`);
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runQrPrintEmails().catch((err) => {
    console.error('[qr-print-emails] Fatal error:', err);
    process.exit(1);
  });
}
