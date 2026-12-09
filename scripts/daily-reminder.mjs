import { pathToFileURL } from 'node:url';
import { sendPushToUsers } from './fcm-push.mjs';

export const ISRAEL_TZ = 'Asia/Jerusalem';

const HEBREW_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

/**
 * Returns the current hour (0..23), YYYY-MM-DD dateKey, dayOfWeek (0=Sun..6=Sat),
 * and Hebrew formatted date strictly in Israel Time (Asia/Jerusalem).
 */
export function getIsraelHourAndDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ISRAEL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const dateKey = `${year}-${month}-${day}`;

  const noonUtc = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 12, 0, 0));
  const dayOfWeek = noonUtc.getUTCDay();
  const dateHe = new Intl.DateTimeFormat('he-IL', {
    timeZone: ISRAEL_TZ,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(noonUtc);
  const formattedDateHe = `יום ${HEBREW_DAYS[dayOfWeek]}, ${dateHe}`;

  return { hour, dateKey, dayOfWeek, formattedDateHe };
}

/**
 * Guards against double-sending across the 10:00 UTC (IDT) and 11:00 UTC (IST) cron schedules.
 */
export function shouldRunAtCurrentHour(hour, forceSend = false) {
  return Boolean(forceSend) || hour === 13;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Aggregates untreated scheduled aquariums, open/in-progress malfunctions
 * (including on unscheduled tanks), and active teacher/admin recipients.
 */
export function buildReminderSummary({
  aquariums = [],
  careLogs = [],
  issues = [],
  users = [],
  dateKey,
  dayOfWeek,
}) {
  const usersById = new Map();
  const recipientSet = new Set();
  const staffUidSet = new Set();

  for (const user of users) {
    if (!user || !user.uid) continue;
    usersById.set(user.uid, user);
    if (
      user.is_active === true &&
      (user.role === 'admin' || user.role === 'teacher')
    ) {
      staffUidSet.add(user.uid);
      if (typeof user.email === 'string' && user.email.trim()) {
        recipientSet.add(user.email.trim().toLowerCase());
      }
    }
  }

  const activeAquariums = aquariums.filter((aq) => aq && aq.status === 'active');
  const activeById = new Map(activeAquariums.map((aq) => [aq.id, aq]));

  const todayLogsCountByAqId = new Map();
  for (const log of careLogs) {
    if (!log || log.date_key !== dateKey || !log.aquarium_id) continue;
    // Cleaning logs never count toward daily feeding completion
    if (log.action_type === 'ניקוי' || String(log.id || '').endsWith('__clean')) {
      continue;
    }
    todayLogsCountByAqId.set(
      log.aquarium_id,
      (todayLogsCountByAqId.get(log.aquarium_id) || 0) + 1
    );
  }

  const getDailyTarget = (aq) => {
    const raw = aq?.daily_feedings_count;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 5) {
      return raw;
    }
    return 1;
  };

  const scheduledToday = activeAquariums.filter(
    (aq) => Array.isArray(aq.schedule_days) && aq.schedule_days.includes(dayOfWeek)
  );
  const scheduledIdSet = new Set(scheduledToday.map((aq) => aq.id));

  const untreatedScheduled = scheduledToday
    .filter((aq) => (todayLogsCountByAqId.get(aq.id) || 0) < getDailyTarget(aq))
    .map((aq) => {
      const completedTodayCount = todayLogsCountByAqId.get(aq.id) || 0;
      const dailyTarget = getDailyTarget(aq);
      return {
        id: aq.id,
        code_or_name: aq.code_or_name || aq.id,
        location: typeof aq.location === 'string' ? aq.location.trim() : '',
        action_type: aq.action_type || 'טיפול',
        leadName: usersById.get(aq.lead_student_id)?.display_name || 'לא שויך',
        completedTodayCount,
        dailyTarget,
      };
    })
    .sort((a, b) => a.code_or_name.localeCompare(b.code_or_name, 'he', { numeric: true }));

  const openIssues = issues
    .filter(
      (issue) =>
        issue &&
        (issue.status === 'open' || issue.status === 'in_progress') &&
        activeById.has(issue.aquarium_id)
    )
    .map((issue) => {
      const aq = activeById.get(issue.aquarium_id);
      return {
        id: issue.id,
        aquarium_id: issue.aquarium_id,
        aquariumName: aq?.code_or_name || issue.aquarium_id,
        location: typeof aq?.location === 'string' ? aq.location.trim() : '',
        description: issue.description || '',
        status: issue.status,
        statusLabelHe: issue.status === 'in_progress' ? 'בטיפול' : 'פתוחה',
        reportedBy: issue.reported_by_name || 'משתמש',
        isScheduledToday: scheduledIdSet.has(issue.aquarium_id),
      };
    })
    .sort((a, b) => a.aquariumName.localeCompare(b.aquariumName, 'he', { numeric: true }));

  const scheduledCount = scheduledToday.length;
  const completedCount = scheduledCount - untreatedScheduled.length;

  return {
    dateKey,
    scheduledCount,
    completedCount,
    untreatedScheduled,
    openIssues,
    recipientEmails: Array.from(recipientSet).sort(),
    staffRecipientUids: Array.from(staffUidSet).sort(),
    hasAlerts: untreatedScheduled.length > 0 || openIssues.length > 0,
  };
}

export function renderReminderSubject(summary, formattedDateHe) {
  const parts = [];
  if (summary.untreatedScheduled.length > 0) {
    parts.push(`${summary.untreatedScheduled.length} ממתינים לטיפול`);
  }
  if (summary.openIssues.length > 0) {
    parts.push(`${summary.openIssues.length} תקלות פתוחות`);
  }
  const detail = parts.length > 0 ? parts.join(' • ') : 'הכל טופל בהצלחה';
  return `תזכורת 13:00 — אקווריומים מבואות ים (${detail}) | ${formattedDateHe}`;
}

export function renderReminderHtmlEmail(
  summary,
  { formattedDateHe, appUrl = 'https://lieluziahu.github.io/aquarium_app/' }
) {
  const baseUrl = appUrl.endsWith('/') ? appUrl : `${appUrl}/`;
  const dailyUrl = `${baseUrl}#/daily`;

  const untreatedRows = summary.untreatedScheduled
    .map((tank) => {
      const tankUrl = `${baseUrl}#/aquariums/${encodeURIComponent(tank.id)}`;
      const progressBadge =
        tank.dailyTarget > 1
          ? ` <span style="display:inline-block;margin-right:6px;padding:2px 7px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:11px;font-weight:700;">בוצעו ${tank.completedTodayCount}/${tank.dailyTarget}</span>`
          : '';
      return `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:700;text-align:right;">
            <a href="${escapeHtml(tankUrl)}" style="color:#0f766e;text-decoration:none;">${escapeHtml(tank.code_or_name)}</a>
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;text-align:right;">${escapeHtml(tank.location || '—')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(tank.leadName)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:600;text-align:right;">${escapeHtml(tank.action_type)}${progressBadge}</td>
        </tr>`;
    })
    .join('');

  const issueItems = summary.openIssues
    .map((issue) => {
      const tankUrl = `${baseUrl}#/aquariums/${encodeURIComponent(issue.aquarium_id)}`;
      const unschedBadge = issue.isScheduledToday
        ? ''
        : '<span style="display:inline-block;margin-right:6px;padding:2px 8px;border-radius:999px;background:#fee2e2;color:#991b1b;font-size:11px;font-weight:700;">לא מתוכנן להיום</span>';
      const locBadge = issue.location
        ? `<span style="color:#64748b;font-size:12px;"> (${escapeHtml(issue.location)})</span>`
        : '';
      return `
        <li style="margin-bottom:10px;padding:12px;border-radius:12px;border:1px solid #fecdd3;background:#fff1f2;text-align:right;">
          <div style="font-weight:700;color:#0f172a;">
            <a href="${escapeHtml(tankUrl)}" style="color:#9f1239;text-decoration:none;">${escapeHtml(issue.aquariumName)}</a>${locBadge}
            <span style="display:inline-block;margin-right:6px;padding:2px 8px;border-radius:999px;background:#ffe4e6;color:#9f1239;font-size:11px;font-weight:700;">${escapeHtml(issue.statusLabelHe)}</span>
            ${unschedBadge}
          </div>
          <div style="margin-top:4px;color:#1e293b;font-size:14px;">${escapeHtml(issue.description)}</div>
          <div style="margin-top:4px;color:#64748b;font-size:12px;">דווח על ידי: ${escapeHtml(issue.reportedBy)}</div>
        </li>`;
    })
    .join('');

  const untreatedSection =
    summary.untreatedScheduled.length > 0
      ? `
        <h2 style="margin:24px 0 10px;font-size:17px;color:#92400e;text-align:right;">
          אקווריומים מתוכננים להיום שטרם טופלו (${summary.untreatedScheduled.length})
        </h2>
        <table dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #fde68a;border-radius:12px;overflow:hidden;font-size:14px;">
          <thead>
            <tr style="background:#fffbeb;color:#78350f;">
              <th style="padding:10px 12px;text-align:right;border-bottom:1px solid #fde68a;">אקווריום</th>
              <th style="padding:10px 12px;text-align:right;border-bottom:1px solid #fde68a;">מיקום / חממה</th>
              <th style="padding:10px 12px;text-align:right;border-bottom:1px solid #fde68a;">תלמיד אחראי</th>
              <th style="padding:10px 12px;text-align:right;border-bottom:1px solid #fde68a;">פעולה נדרשת</th>
            </tr>
          </thead>
          <tbody>${untreatedRows}</tbody>
        </table>`
      : `
        <p style="margin:20px 0;padding:12px 16px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-weight:600;text-align:right;">
          כל האקווריומים המתוכננים להיום כבר טופלו (${summary.completedCount}/${summary.scheduledCount}).
        </p>`;

  const issuesSection =
    summary.openIssues.length > 0
      ? `
        <h2 style="margin:24px 0 10px;font-size:17px;color:#9f1239;text-align:right;">
          תקלות פתוחות / בטיפול (${summary.openIssues.length})
        </h2>
        <ul style="list-style:none;padding:0;margin:0;">${issueItems}</ul>`
      : '';

  return `<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  </head>
  <body dir="rtl" style="margin:0;padding:20px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;direction:rtl;text-align:right;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
      <div style="background:#0f766e;color:#ffffff;padding:20px 24px;text-align:right;">
        <div style="font-size:12px;opacity:0.9;">המגמה לחקלאות ימית • מבואות ים</div>
        <h1 style="margin:6px 0 4px;font-size:21px;">תזכורת יומית (13:00) — מעקב אקווריומים</h1>
        <div style="font-size:13px;opacity:0.95;">${escapeHtml(formattedDateHe)}</div>
      </div>

      <div style="padding:20px 24px;text-align:right;">
        <div style="padding:12px 16px;border-radius:12px;background:#f1f5f9;font-size:13px;color:#334155;">
          מתוכננים להיום: <strong>${summary.scheduledCount}</strong> •
          בוצעו: <strong style="color:#047857;">${summary.completedCount}</strong> •
          ממתינים: <strong style="color:#b45309;">${summary.untreatedScheduled.length}</strong> •
          תקלות פתוחות: <strong style="color:#be123c;">${summary.openIssues.length}</strong>
        </div>

        ${untreatedSection}
        ${issuesSection}

        <div style="margin-top:26px;text-align:center;">
          <a href="${escapeHtml(dailyUrl)}" style="display:inline-block;padding:12px 26px;border-radius:12px;background:#0f766e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;">
            פתיחת טבלת המעקב היומי
          </a>
        </div>
      </div>

      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:right;">
        הודעה זו נשלחה אוטומטית ממערכת ניהול האקווריומים של המגמה לחקלאות ימית, מבואות ים. ניתן לכבות או להפעיל את התזכורת בלשונית "הגדרות מערכת" בלוח המנהל.
      </div>
    </div>
  </body>
</html>`;
}

export function renderReminderTextFallback(
  summary,
  { formattedDateHe, appUrl = 'https://lieluziahu.github.io/aquarium_app/' }
) {
  const baseUrl = appUrl.endsWith('/') ? appUrl : `${appUrl}/`;
  const lines = [
    `תזכורת יומית (13:00) — אקווריומים מבואות ים (${formattedDateHe})`,
    `מתוכננים להיום: ${summary.scheduledCount} | בוצעו: ${summary.completedCount} | ממתינים: ${summary.untreatedScheduled.length} | תקלות פתוחות: ${summary.openIssues.length}`,
    '',
  ];

  if (summary.untreatedScheduled.length > 0) {
    lines.push('אקווריומים מתוכננים להיום שטרם טופלו:');
    for (const tank of summary.untreatedScheduled) {
      const loc = tank.location ? ` [${tank.location}]` : '';
      const progress =
        tank.dailyTarget > 1
          ? ` (בוצעו ${tank.completedTodayCount}/${tank.dailyTarget})`
          : '';
      lines.push(`- ${tank.code_or_name}${loc} | אחראי: ${tank.leadName} | פעולה: ${tank.action_type}${progress}`);
    }
    lines.push('');
  }

  if (summary.openIssues.length > 0) {
    lines.push('תקלות פתוחות / בטיפול:');
    for (const issue of summary.openIssues) {
      const tag = issue.isScheduledToday ? '' : ' (לא מתוכנן להיום)';
      lines.push(`- ${issue.aquariumName}${tag} [${issue.statusLabelHe}]: ${issue.description} (דווח ע"י ${issue.reportedBy})`);
    }
    lines.push('');
  }

  lines.push(`טבלת מעקב יומי: ${baseUrl}#/daily`);
  return lines.join('\n');
}

export async function runDailyReminder() {
  const forceSend = String(process.env.FORCE_SEND || '').toLowerCase() === 'true';
  const appUrl = process.env.APP_URL || 'https://lieluziahu.github.io/aquarium_app/';
  const { hour, dateKey, dayOfWeek, formattedDateHe } = getIsraelHourAndDateKey(new Date());

  console.log(`[daily-reminder] Asia/Jerusalem time: ${formattedDateHe} (${dateKey}), hour=${hour}, forceSend=${forceSend}`);

  if (!shouldRunAtCurrentHour(hour, forceSend)) {
    console.log(`[daily-reminder] Current Israel hour is ${hour} (not 13). Exiting cleanly to avoid DST duplicate send.`);
    return;
  }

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
    const msg = `[daily-reminder] Missing required GitHub Secrets: ${missing.join(', ')}. Configure them in Settings -> Secrets and variables -> Actions.`;
    if (forceSend) {
      throw new Error(msg);
    }
    console.warn(`${msg} Skipping scheduled run cleanly.`);
    return;
  }

  const [
    { cert, getApps, initializeApp },
    { getFirestore },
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

  const settingsSnap = await db.doc('system_settings/default').get();
  const settingsData = settingsSnap.exists ? settingsSnap.data() : {};
  const reminderEnabled = Boolean(settingsData?.enable_daily_reminder_1300);

  if (!reminderEnabled && !forceSend) {
    console.log('[daily-reminder] enable_daily_reminder_1300 is disabled in system_settings/default. Exiting cleanly.');
    return;
  }

  const [aquariumsSnap, careLogsSnap, issuesSnap, usersSnap] = await Promise.all([
    db.collection('aquariums').where('status', '==', 'active').get(),
    db.collection('care_logs').where('date_key', '==', dateKey).get(),
    db.collection('issue_reports').where('status', 'in', ['open', 'in_progress']).get(),
    db.collection('users').where('is_active', '==', true).get(),
  ]);

  const aquariums = aquariumsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const careLogs = careLogsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const issues = issuesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const users = usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));

  const summary = buildReminderSummary({
    aquariums,
    careLogs,
    issues,
    users,
    dateKey,
    dayOfWeek,
  });

  if (!summary.hasAlerts && !forceSend) {
    console.log('[daily-reminder] All scheduled aquariums are completed and no open malfunctions exist. No email sent.');
    return;
  }

  if (summary.recipientEmails.length === 0) {
    console.warn('[daily-reminder] No active teacher/admin email recipients found. Skipping email.');
    return;
  }

  const subject = renderReminderSubject(summary, formattedDateHe);
  const html = renderReminderHtmlEmail(summary, { formattedDateHe, appUrl });
  const text = renderReminderTextFallback(summary, { formattedDateHe, appUrl });

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: { user: smtpUser, pass: smtpPass },
  });

  const info = await transporter.sendMail({
    from: smtpFrom,
    to: summary.recipientEmails.join(', '),
    subject,
    text,
    html,
  });

  console.log(
    `[daily-reminder] Sent reminder email (${info.messageId || 'ok'}) to ${summary.recipientEmails.length} recipient(s): ${summary.untreatedScheduled.length} untreated, ${summary.openIssues.length} open issues.`
  );

  // Also send targeted 13:00 Web Push reminders to assigned students of overdue tanks
  // and to active Teachers/Admins summarizing overdue tanks + open malfunctions.
  try {
    const aquariumsById = new Map(aquariums.map((aq) => [aq.id, aq]));
    const overdueByStudent = new Map();
    for (const tank of summary.untreatedScheduled) {
      const aqDoc = aquariumsById.get(tank.id);
      const memberIds = Array.from(
        new Set(
          [
            aqDoc?.lead_student_id,
            ...(Array.isArray(aqDoc?.member_ids) ? aqDoc.member_ids : []),
          ].filter((uid) => typeof uid === 'string' && uid.trim())
        )
      );
      for (const uid of memberIds) {
        const list = overdueByStudent.get(uid) ?? [];
        list.push(tank);
        overdueByStudent.set(uid, list);
      }
    }

    let studentPushSent = 0;
    for (const [studentUid, tanks] of overdueByStudent.entries()) {
      const names = tanks.map((t) => t.code_or_name).join(', ');
      const url =
        tanks.length === 1
          ? `#/aquariums/${encodeURIComponent(tanks[0].id)}`
          : '#/aquariums';
      const pushRes = await sendPushToUsers({
        db,
        messaging,
        users,
        targetUids: [studentUid],
        title: 'תזכורת 13:00 — ממתין לטיפול היום',
        body:
          tanks.length === 1
            ? `האקווריום ${names} עדיין ממתין להאכלה/טיפול היום.`
            : `${tanks.length} אקווריומים שלך עדיין ממתינים לטיפול היום: ${names}.`,
        url,
        type: 'daily_reminder',
        aquariumId: tanks.length === 1 ? tanks[0].id : '',
        appUrl,
      });
      studentPushSent += pushRes.successCount;
    }

    let staffPushSent = 0;
    if (summary.staffRecipientUids.length > 0 && summary.hasAlerts) {
      const parts = [];
      if (summary.untreatedScheduled.length > 0) {
        parts.push(`${summary.untreatedScheduled.length} אקווריומים ממתינים לטיפול`);
      }
      if (summary.openIssues.length > 0) {
        parts.push(`${summary.openIssues.length} תקלות פתוחות`);
      }
      const staffRes = await sendPushToUsers({
        db,
        messaging,
        users,
        targetUids: summary.staffRecipientUids,
        title: 'תזכורת 13:00 — מעקב אקווריומים',
        body: `${parts.join(' • ')}. לחצו לפתיחת טבלת המעקב היומי.`,
        url: '#/daily',
        type: 'daily_reminder',
        appUrl,
      });
      staffPushSent = staffRes.successCount;
    }

    console.log(
      `[daily-reminder] Push reminders delivered: ${studentPushSent} student device(s), ${staffPushSent} staff device(s).`
    );
  } catch (pushErr) {
    console.warn(
      '[daily-reminder] Non-fatal push error:',
      pushErr instanceof Error ? pushErr.message : pushErr
    );
  }
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runDailyReminder().catch((err) => {
    console.error('[daily-reminder] Fatal error:', err);
    process.exit(1);
  });
}
