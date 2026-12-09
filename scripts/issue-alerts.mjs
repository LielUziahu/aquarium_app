import { pathToFileURL } from 'node:url';
import { sendPushToUsers } from './fcm-push.mjs';

export const ISRAEL_TZ = 'Asia/Jerusalem';

const DATA_URL_IMAGE_PATTERN =
  /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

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
 * Parses a validated base64 image data URL into a nodemailer CID attachment payload.
 */
export function parseDataUrlPhoto(photoDataUrl) {
  if (typeof photoDataUrl !== 'string') return null;
  const trimmed = photoDataUrl.trim();
  const match = DATA_URL_IMAGE_PATTERN.exec(trimmed);
  if (!match) return null;

  const subtype = match[1].toLowerCase();
  const base64 = match[2];
  const ext = subtype === 'jpeg' ? 'jpg' : subtype;
  const mimeType = `image/${subtype === 'jpg' ? 'jpeg' : subtype}`;

  return {
    cid: 'issue-photo@mevootyam',
    filename: `issue-photo.${ext}`,
    contentType: mimeType,
    content: Buffer.from(base64, 'base64'),
  };
}

/**
 * Filters open / in-progress malfunction reports that have NOT been emailed yet
 * (`email_notified_at == null`), sorted oldest-first so alerts go out in order.
 */
export function filterUnnotifiedIssues(issues = []) {
  return issues
    .filter(
      (issue) =>
        issue &&
        issue.id &&
        (issue.status === 'open' || issue.status === 'in_progress') &&
        issue.email_notified_at == null
    )
    .sort((a, b) => {
      const aTime = toJsDate(a.reported_at)?.getTime() ?? 0;
      const bTime = toJsDate(b.reported_at)?.getTime() ?? 0;
      return aTime - bTime;
    });
}

/**
 * Collects unique, normalized email addresses for all active Teachers and Admins.
 */
export function collectTeacherAndAdminEmails(users = []) {
  const emails = new Set();
  for (const user of users) {
    if (
      user &&
      user.is_active === true &&
      (user.role === 'admin' || user.role === 'teacher') &&
      typeof user.email === 'string' &&
      user.email.trim()
    ) {
      emails.add(user.email.trim().toLowerCase());
    }
  }
  return Array.from(emails).sort();
}

/**
 * Resolves alert email recipients for a specific aquarium:
 * - When `aquarium.teacher_ids` is non-empty: emails active assigned teachers
 *   (with a valid email) PLUS all active System Admins.
 * - When `aquarium.teacher_ids` is empty/unset (legacy tanks): falls back to
 *   all active Teachers and System Admins so no malfunction alert is ever missed.
 */
export function collectRelevantRecipientsForAquarium(
  aquarium,
  usersById,
  allUsers = []
) {
  const rawTeacherIds = Array.isArray(aquarium?.teacher_ids)
    ? aquarium.teacher_ids
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter(Boolean)
    : [];

  if (rawTeacherIds.length === 0) {
    return collectTeacherAndAdminEmails(allUsers);
  }

  const lookupUser = (uid) => {
    if (usersById instanceof Map) return usersById.get(uid);
    if (usersById && typeof usersById === 'object') return usersById[uid];
    return allUsers.find((u) => u && u.uid === uid);
  };

  const recipients = new Set();

  for (const uid of rawTeacherIds) {
    const teacher = lookupUser(uid);
    if (
      teacher &&
      teacher.is_active === true &&
      typeof teacher.email === 'string' &&
      teacher.email.trim()
    ) {
      recipients.add(teacher.email.trim().toLowerCase());
    }
  }

  for (const user of allUsers) {
    if (
      user &&
      user.is_active === true &&
      user.role === 'admin' &&
      typeof user.email === 'string' &&
      user.email.trim()
    ) {
      recipients.add(user.email.trim().toLowerCase());
    }
  }

  if (recipients.size === 0) {
    return collectTeacherAndAdminEmails(allUsers);
  }

  return Array.from(recipients).sort();
}

/**
 * Resolves targeted active recipient UIDs for a malfunction push notification:
 * - Active assigned teachers (`aquarium.teacher_ids`) PLUS all active System Admins.
 * - Falls back to all active Teachers and Admins if no assigned teachers exist.
 */
export function collectRelevantRecipientUidsForAquarium(
  aquarium,
  usersById,
  allUsers = []
) {
  const rawTeacherIds = Array.isArray(aquarium?.teacher_ids)
    ? aquarium.teacher_ids
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter(Boolean)
    : [];

  const allStaffUids = () => {
    const uids = new Set();
    for (const user of allUsers) {
      if (
        user &&
        user.is_active === true &&
        (user.role === 'admin' || user.role === 'teacher') &&
        typeof user.uid === 'string' &&
        user.uid.trim()
      ) {
        uids.add(user.uid.trim());
      }
    }
    return Array.from(uids).sort();
  };

  if (rawTeacherIds.length === 0) {
    return allStaffUids();
  }

  const lookupUser = (uid) => {
    if (usersById instanceof Map) return usersById.get(uid);
    if (usersById && typeof usersById === 'object') return usersById[uid];
    return allUsers.find((u) => u && u.uid === uid);
  };

  const uids = new Set();
  for (const uid of rawTeacherIds) {
    const teacher = lookupUser(uid);
    if (teacher && teacher.is_active === true && typeof teacher.uid === 'string' && teacher.uid.trim()) {
      uids.add(teacher.uid.trim());
    }
  }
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

  if (uids.size === 0) {
    return allStaffUids();
  }
  return Array.from(uids).sort();
}

/**
 * Renders a complete Hebrew RTL HTML email, plain-text fallback, subject, and
 * optional CID photo attachment for a single malfunction report.
 */
export function renderIssueAlertEmail({
  issue,
  aquarium,
  appUrl = 'https://lieluziahu.github.io/aquarium_app/',
}) {
  const baseUrl = appUrl.endsWith('/') ? appUrl : `${appUrl}/`;
  const aquariumId = issue.aquarium_id || aquarium?.id || '';
  const aquariumName = aquarium?.code_or_name || aquariumId || 'אקווריום';
  const location =
    typeof aquarium?.location === 'string' ? aquarium.location.trim() : '';
  const reporterName =
    typeof issue.reported_by_name === 'string' && issue.reported_by_name.trim()
      ? issue.reported_by_name.trim()
      : 'משתמש';
  const description =
    typeof issue.description === 'string' ? issue.description.trim() : '';
  const reportedTimeHe = formatIsraelDateTime(issue.reported_at);
  const tankUrl = `${baseUrl}#/aquariums/${encodeURIComponent(aquariumId)}`;

  const parsedPhoto = parseDataUrlPhoto(issue.photo_data_url);
  const attachments = parsedPhoto
    ? [
        {
          filename: parsedPhoto.filename,
          content: parsedPhoto.content,
          contentType: parsedPhoto.contentType,
          cid: parsedPhoto.cid,
        },
      ]
    : [];

  const locationSuffix = location ? ` (${location})` : '';
  const subject = `דיווח תקלה חדש — ${aquariumName}${locationSuffix} | המגמה לחקלאות ימית`;

  const photoHtml = parsedPhoto
    ? `
      <div style="margin-top:18px;text-align:right;">
        <div style="font-size:13px;font-weight:700;color:#334155;margin-bottom:8px;">צילום שצורף לדיווח:</div>
        <img src="cid:${escapeHtml(parsedPhoto.cid)}" alt="צילום תקלה באקווריום" style="max-width:100%;max-height:360px;border-radius:12px;border:1px solid #e2e8f0;display:block;" />
      </div>`
    : '';

  const html = `<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  </head>
  <body dir="rtl" style="margin:0;padding:20px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;direction:rtl;text-align:right;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #fecdd3;overflow:hidden;">
      <div style="background:#be123c;color:#ffffff;padding:20px 24px;text-align:right;">
        <div style="font-size:12px;opacity:0.92;">המגמה לחקלאות ימית • מבואות ים</div>
        <h1 style="margin:6px 0 4px;font-size:21px;">דיווח תקלה חדש באקווריום</h1>
        <div style="font-size:13px;opacity:0.95;">${escapeHtml(reportedTimeHe)} (שעון ישראל)</div>
      </div>

      <div style="padding:20px 24px;text-align:right;">
        <table dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;font-size:14px;">
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:140px;font-weight:700;text-align:right;">אקווריום:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:700;text-align:right;">${escapeHtml(aquariumName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">מיקום / חממה:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(location || 'לא צוין')}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">דווח על ידי:</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(reporterName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;color:#64748b;font-weight:700;text-align:right;">מועד הדיווח:</td>
            <td style="padding:10px 14px;color:#334155;text-align:right;">${escapeHtml(reportedTimeHe)}</td>
          </tr>
        </table>

        <div style="margin-top:18px;padding:14px 16px;border-radius:12px;border:1px solid #fecdd3;background:#fff1f2;text-align:right;">
          <div style="font-size:12px;font-weight:700;color:#9f1239;margin-bottom:6px;">תיאור התקלה:</div>
          <div style="font-size:15px;line-height:1.6;color:#0f172a;white-space:pre-wrap;">${escapeHtml(description)}</div>
        </div>

        ${photoHtml}

        <div style="margin-top:26px;text-align:center;">
          <a href="${escapeHtml(tankUrl)}" style="display:inline-block;padding:12px 26px;border-radius:12px;background:#0f766e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;">
            פתיחת מסך האקווריום וטיפול בתקלה
          </a>
        </div>
      </div>

      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:right;">
        התראה זו נשלחה אוטומטית ממערכת ניהול האקווריומים של המגמה לחקלאות ימית, מבואות ים.
      </div>
    </div>
  </body>
</html>`;

  const textLines = [
    `דיווח תקלה חדש — ${aquariumName}${locationSuffix}`,
    `המגמה לחקלאות ימית • מבואות ים`,
    `מיקום / חממה: ${location || 'לא צוין'}`,
    `דווח על ידי: ${reporterName}`,
    `מועד הדיווח (שעון ישראל): ${reportedTimeHe}`,
    '',
    'תיאור התקלה:',
    description,
    '',
    parsedPhoto ? 'צילום תקלה מצורף להודעה זו.' : '',
    `קישור ישיר לאקווריום: ${tankUrl}`,
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

  return {
    subject,
    html,
    text: textLines.join('\n'),
    attachments,
  };
}

export async function runIssueAlerts() {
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
      `[issue-alerts] Missing required GitHub Secrets: ${missing.join(', ')}. Configure them in Settings -> Secrets and variables -> Actions. Skipping cleanly.`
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

  const issuesSnap = await db
    .collection('issue_reports')
    .where('status', 'in', ['open', 'in_progress'])
    .get();

  const rawIssues = issuesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const pendingIssues = filterUnnotifiedIssues(rawIssues);

  if (pendingIssues.length === 0) {
    console.log('[issue-alerts] No unnotified open/in-progress malfunctions found.');
    return;
  }

  const usersSnap = await db.collection('users').where('is_active', '==', true).get();
  const users = usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const usersById = new Map(users.map((u) => [u.uid, u]));
  const fallbackRecipients = collectTeacherAndAdminEmails(users);

  if (fallbackRecipients.length === 0) {
    console.warn('[issue-alerts] No active teacher/admin email recipients found. Skipping.');
    return;
  }

  const aquariumIds = Array.from(
    new Set(pendingIssues.map((i) => i.aquarium_id).filter(Boolean))
  );
  const aquariumDocs = await Promise.all(
    aquariumIds.map((id) => db.collection('aquariums').doc(id).get())
  );
  const aquariumsById = new Map();
  for (const snap of aquariumDocs) {
    if (snap.exists) {
      aquariumsById.set(snap.id, { id: snap.id, ...snap.data() });
    }
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: { user: smtpUser, pass: smtpPass },
  });

  let sentCount = 0;
  for (const issue of pendingIssues) {
    const aquarium = aquariumsById.get(issue.aquarium_id) || null;
    const recipientEmails = collectRelevantRecipientsForAquarium(
      aquarium,
      usersById,
      users
    );
    if (recipientEmails.length === 0) {
      console.warn(
        `[issue-alerts] No active recipients resolved for issue ${issue.id}. Skipping.`
      );
      continue;
    }

    const emailPayload = renderIssueAlertEmail({ issue, aquarium, appUrl });

    const info = await transporter.sendMail({
      from: smtpFrom,
      to: recipientEmails.join(', '),
      subject: emailPayload.subject,
      text: emailPayload.text,
      html: emailPayload.html,
      attachments: emailPayload.attachments,
    });

    await db.collection('issue_reports').doc(issue.id).update({
      email_notified_at: FieldValue.serverTimestamp(),
    });

    // Also deliver targeted Web Push notification to those exact recipient UIDs
    try {
      const recipientUids = collectRelevantRecipientUidsForAquarium(
        aquarium,
        usersById,
        users
      );
      if (recipientUids.length > 0) {
        const aqName = aquarium?.code_or_name || issue.aquarium_id || 'אקווריום';
        const pushRes = await sendPushToUsers({
          db,
          messaging,
          users,
          targetUids: recipientUids,
          title: `דיווח תקלה חדש — ${aqName}`,
          body: String(issue.description || 'דווחה תקלה חדשה במתקן').slice(0, 180),
          url: `#/aquariums/${encodeURIComponent(issue.aquarium_id || '')}`,
          type: 'issue_alert',
          aquariumId: issue.aquarium_id || '',
          appUrl,
        });
        if (pushRes.targetedTokens > 0) {
          console.log(
            `[issue-alerts] Push sent for issue ${issue.id}: ${pushRes.successCount}/${pushRes.targetedTokens} delivered.`
          );
        }
      }
    } catch (pushErr) {
      console.warn(
        `[issue-alerts] Non-fatal push error for issue ${issue.id}:`,
        pushErr instanceof Error ? pushErr.message : pushErr
      );
    }

    sentCount += 1;
    console.log(
      `[issue-alerts] Sent alert (${info.messageId || 'ok'}) for issue ${issue.id} (${aquarium?.code_or_name || issue.aquarium_id}) to ${recipientEmails.length} recipient(s).`
    );
  }

  console.log(`[issue-alerts] Completed: notified ${sentCount} malfunction report(s).`);
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runIssueAlerts().catch((err) => {
    console.error('[issue-alerts] Fatal error:', err);
    process.exit(1);
  });
}
