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
 * Maps the current Israel hour to a reminder slot ('1300' or '1500'),
 * allowing up to 59 minutes of GitHub Actions cron jitter per slot.
 * Per-day Firestore deduplication prevents double-sending across IDT/IST crons.
 */
export function getReminderSlotForHour(hour, forceSend = false) {
  if (forceSend) return 'force';
  if (hour === 13 || hour === 14) return '1300';
  if (hour === 15 || hour === 16) return '1500';
  return null;
}

/**
 * Guards against running outside the 13:00 and 15:00 Israel Time windows.
 */
export function shouldRunAtCurrentHour(hour, forceSend = false) {
  return Boolean(getReminderSlotForHour(hour, forceSend));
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
  const adminEmailSet = new Set();
  const adminUidSet = new Set();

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
      if (user.role === 'admin') {
        adminUidSet.add(user.uid);
        if (typeof user.email === 'string' && user.email.trim()) {
          adminEmailSet.add(user.email.trim().toLowerCase());
        }
      }
    }
  }

  const activeAquariums = aquariums.filter((aq) => aq && aq.status === 'active');
  const activeById = new Map(activeAquariums.map((aq) => [aq.id, aq]));

  const todayLogsCountByAqId = new Map();
  const todayCleaningDoneAqIds = new Set();
  for (const log of careLogs) {
    if (!log || log.date_key !== dateKey || !log.aquarium_id) continue;
    // Cleaning logs are tracked separately and never count toward daily feeding completion
    if (log.action_type === 'ניקוי' || String(log.id || '').endsWith('__clean')) {
      todayCleaningDoneAqIds.add(log.aquarium_id);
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

  const uncleanedScheduled = activeAquariums
    .filter(
      (aq) =>
        Array.isArray(aq.cleaning_days) &&
        aq.cleaning_days.includes(dayOfWeek) &&
        !todayCleaningDoneAqIds.has(aq.id)
    )
    .map((aq) => ({
      id: aq.id,
      code_or_name: aq.code_or_name || aq.id,
      location: typeof aq.location === 'string' ? aq.location.trim() : '',
      leadName: usersById.get(aq.lead_student_id)?.display_name || 'לא שויך',
    }))
    .sort((a, b) => a.code_or_name.localeCompare(b.code_or_name, 'he', { numeric: true }));

  const scheduledCount = scheduledToday.length;
  const completedCount = scheduledCount - untreatedScheduled.length;

  return {
    dateKey,
    scheduledCount,
    completedCount,
    untreatedScheduled,
    uncleanedScheduled,
    openIssues,
    recipientEmails: Array.from(recipientSet).sort(),
    staffRecipientUids: Array.from(staffUidSet).sort(),
    adminEmails: Array.from(adminEmailSet).sort(),
    adminUids: Array.from(adminUidSet).sort(),
    hasAlerts: untreatedScheduled.length > 0 || openIssues.length > 0,
    hasStudentPendingTasks:
      untreatedScheduled.length > 0 || uncleanedScheduled.length > 0,
  };
}

/**
 * Builds per-teacher reminder summaries scoped strictly to aquariums assigned
 * to each active teacher (`aq.teacher_ids` includes `teacher.uid`).
 */
export function buildTeacherAssignedSummaries({
  aquariums = [],
  careLogs = [],
  issues = [],
  users = [],
  dateKey,
  dayOfWeek,
}) {
  const results = [];
  for (const user of users) {
    if (!user || !user.uid || user.is_active !== true || user.role !== 'teacher') {
      continue;
    }
    const assignedAquariums = aquariums.filter(
      (aq) =>
        aq &&
        aq.status === 'active' &&
        Array.isArray(aq.teacher_ids) &&
        aq.teacher_ids.includes(user.uid)
    );
    if (assignedAquariums.length === 0) continue;

    const summary = buildReminderSummary({
      aquariums: assignedAquariums,
      careLogs,
      issues,
      users,
      dateKey,
      dayOfWeek,
    });
    if (!summary.hasAlerts) continue;

    results.push({
      teacherUid: user.uid,
      teacherName: user.display_name || 'מורה',
      teacherEmail:
        typeof user.email === 'string' ? user.email.trim().toLowerCase() : '',
      summary,
    });
  }
  return results;
}

/**
 * Builds personalized per-student Hebrew Web Push notifications for students
 * who haven't completed today's scheduled feeding and/or cleaning tasks yet.
 */
export function buildStudentPendingPushNotifications({
  aquariums = [],
  untreatedScheduled = [],
  uncleanedScheduled = [],
  hour = 13,
}) {
  const aquariumsById = new Map(aquariums.map((aq) => [aq.id, aq]));
  // studentUid -> Map<aquariumId, { id, code_or_name, needsFeeding, needsCleaning }>
  const pendingByStudent = new Map();

  const addTask = (aqSummary, kind) => {
    const aqDoc = aquariumsById.get(aqSummary.id);
    const memberIds = Array.from(
      new Set(
        [
          aqDoc?.lead_student_id,
          ...(Array.isArray(aqDoc?.member_ids) ? aqDoc.member_ids : []),
        ].filter((uid) => typeof uid === 'string' && uid.trim())
      )
    );
    for (const uid of memberIds) {
      let tankMap = pendingByStudent.get(uid);
      if (!tankMap) {
        tankMap = new Map();
        pendingByStudent.set(uid, tankMap);
      }
      const existing = tankMap.get(aqSummary.id) ?? {
        id: aqSummary.id,
        code_or_name: aqSummary.code_or_name,
        needsFeeding: false,
        needsCleaning: false,
      };
      if (kind === 'feeding') existing.needsFeeding = true;
      if (kind === 'cleaning') existing.needsCleaning = true;
      tankMap.set(aqSummary.id, existing);
    }
  };

  for (const tank of untreatedScheduled) addTask(tank, 'feeding');
  for (const tank of uncleanedScheduled) addTask(tank, 'cleaning');

  const hourLabel = hour === 16 ? '16:00' : '13:00';
  const notifications = [];

  for (const [studentUid, tankMap] of pendingByStudent.entries()) {
    const tanks = Array.from(tankMap.values());
    const url =
      tanks.length === 1
        ? `#/aquariums/${encodeURIComponent(tanks[0].id)}`
        : '#/aquariums';

    let body;
    if (tanks.length === 1) {
      const t = tanks[0];
      if (t.needsFeeding && t.needsCleaning) {
        body = `האקווריום ${t.code_or_name} עדיין ממתין להאכלה ולניקוי היום.`;
      } else if (t.needsCleaning) {
        body = `האקווריום ${t.code_or_name} עדיין ממתין לניקוי היום.`;
      } else {
        body = `האקווריום ${t.code_or_name} עדיין ממתין להאכלה היום.`;
      }
    } else {
      const feedingNames = tanks
        .filter((t) => t.needsFeeding)
        .map((t) => t.code_or_name);
      const cleaningNames = tanks
        .filter((t) => t.needsCleaning)
        .map((t) => t.code_or_name);
      const parts = [];
      if (feedingNames.length > 0) parts.push(`האכלה: ${feedingNames.join(', ')}`);
      if (cleaningNames.length > 0) parts.push(`ניקוי: ${cleaningNames.join(', ')}`);
      body = `משימות ממתינות להיום — ${parts.join(' • ')}.`;
    }

    notifications.push({
      studentUid,
      title: `תזכורת ${hourLabel} — משימות ממתינות באקווריום`,
      body,
      url,
      aquariumId: tanks.length === 1 ? tanks[0].id : '',
    });
  }

  return notifications;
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

  const slot = getReminderSlotForHour(hour, forceSend);
  if (!slot) {
    console.log(`[daily-reminder] Current Israel hour is ${hour} (outside 13:00/15:00 windows). Exiting cleanly.`);
    return;
  }

  const slotHour = slot === '1500' ? 15 : 13;
  const slotLabel = slot === '1500' ? '15:00' : '13:00';
  const serviceAccountRaw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpPort = Number(process.env.SMTP_PORT || '587');
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const smtpFrom = (process.env.SMTP_FROM || smtpUser).trim();

  if (!serviceAccountRaw) {
    const msg =
      '[daily-reminder] Missing required GitHub Secret: FIREBASE_SERVICE_ACCOUNT_JSON. Configure it in Settings -> Secrets and variables -> Actions.';
    if (forceSend) {
      throw new Error(msg);
    }
    console.warn(`${msg} Skipping scheduled run cleanly.`);
    return;
  }
  const hasSmtpConfig = Boolean(smtpHost && smtpUser && smtpPass);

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

  // Per-day per-slot deduplication (prevents double-sending across IDT/IST crons)
  const dedupRef = db.doc(`system_reminder_runs/${dateKey}_${slot}`);
  if (!forceSend) {
    const dedupSnap = await dedupRef.get();
    if (dedupSnap.exists) {
      console.log(`[daily-reminder] Slot ${slotLabel} for ${dateKey} already sent. Exiting cleanly.`);
      return;
    }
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

  const teacherSummaries = buildTeacherAssignedSummaries({
    aquariums,
    careLogs,
    issues,
    users,
    dateKey,
    dayOfWeek,
  });

  const transporter = hasSmtpConfig
    ? nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      })
    : null;

  // 1A. System Managers (admin): email for ALL untreated tanks & open issues (at both 13:00 and 15:00)
  if (summary.hasAlerts || forceSend) {
    if (!transporter) {
      console.warn('[daily-reminder] SMTP secrets missing; skipping admin & teacher emails.');
    } else if (summary.adminEmails.length > 0) {
      const subject = renderReminderSubject(summary, formattedDateHe);
      const html = renderReminderHtmlEmail(summary, { formattedDateHe, appUrl });
      const text = renderReminderTextFallback(summary, { formattedDateHe, appUrl });

      const info = await transporter.sendMail({
        from: smtpFrom,
        to: summary.adminEmails.join(', '),
        subject,
        text,
        html,
      });

      console.log(
        `[daily-reminder] Sent admin email (${slotLabel}, ${info.messageId || 'ok'}) to ${summary.adminEmails.length} admin(s): ${summary.untreatedScheduled.length} untreated, ${summary.openIssues.length} open issues.`
      );
    }
  } else {
    console.log(`[daily-reminder] (${slotLabel}) All scheduled aquariums are completed and no open malfunctions exist.`);
  }

  // 1B. Teachers: personalized email ONLY for their assigned tanks (at both 13:00 and 15:00)
  if (transporter && teacherSummaries.length > 0) {
    let teacherEmailsSent = 0;
    for (const item of teacherSummaries) {
      if (!item.teacherEmail) continue;
      const subject = renderReminderSubject(item.summary, formattedDateHe);
      const html = renderReminderHtmlEmail(item.summary, { formattedDateHe, appUrl });
      const text = renderReminderTextFallback(item.summary, { formattedDateHe, appUrl });
      await transporter.sendMail({
        from: smtpFrom,
        to: item.teacherEmail,
        subject,
        text,
        html,
      });
      teacherEmailsSent += 1;
    }
    console.log(`[daily-reminder] Sent personalized assigned-tank emails (${slotLabel}) to ${teacherEmailsSent} teacher(s).`);
  }

  // 2. Push Notifications at BOTH 13:00 and 15:00:
  //    - Students: assigned tanks with pending feeding/cleaning
  //    - Teachers: assigned tanks with untreated feedings/open issues
  //    - System Managers (admin): ALL untreated tanks & open issues
  try {
    const studentNotifications = buildStudentPendingPushNotifications({
      aquariums,
      untreatedScheduled: summary.untreatedScheduled,
      uncleanedScheduled: summary.uncleanedScheduled,
      hour: slotHour,
    });

    let studentPushSent = 0;
    for (const item of studentNotifications) {
      const pushRes = await sendPushToUsers({
        db,
        messaging,
        users,
        targetUids: [item.studentUid],
        title: item.title,
        body: item.body,
        url: item.url,
        type: 'daily_reminder',
        aquariumId: item.aquariumId,
        appUrl,
      });
      studentPushSent += pushRes.successCount;
    }

    let teacherPushSent = 0;
    for (const item of teacherSummaries) {
      const parts = [];
      if (item.summary.untreatedScheduled.length > 0) {
        parts.push(`${item.summary.untreatedScheduled.length} אקווריומים ממתינים לטיפול`);
      }
      if (item.summary.openIssues.length > 0) {
        parts.push(`${item.summary.openIssues.length} תקלות פתוחות`);
      }
      const res = await sendPushToUsers({
        db,
        messaging,
        users,
        targetUids: [item.teacherUid],
        title: `תזכורת ${slotLabel} — האקווריומים שלך`,
        body: `${parts.join(' • ')}. לחצו לפתיחת טבלת המעקב היומי.`,
        url: '#/daily',
        type: 'daily_reminder',
        appUrl,
      });
      teacherPushSent += res.successCount;
    }

    let adminPushSent = 0;
    if (summary.adminUids.length > 0 && summary.hasAlerts) {
      const parts = [];
      if (summary.untreatedScheduled.length > 0) {
        parts.push(`${summary.untreatedScheduled.length} אקווריומים ממתינים לטיפול`);
      }
      if (summary.openIssues.length > 0) {
        parts.push(`${summary.openIssues.length} תקלות פתוחות`);
      }
      const adminRes = await sendPushToUsers({
        db,
        messaging,
        users,
        targetUids: summary.adminUids,
        title: `תזכורת ${slotLabel} — מעקב אקווריומים`,
        body: `${parts.join(' • ')}. לחצו לפתיחת טבלת המעקב היומי.`,
        url: '#/daily',
        type: 'daily_reminder',
        appUrl,
      });
      adminPushSent = adminRes.successCount;
    }

    console.log(
      `[daily-reminder] Push reminders (${slotLabel}) delivered: ${studentPushSent} student, ${teacherPushSent} teacher, ${adminPushSent} admin device(s).`
    );
  } catch (pushErr) {
    console.warn(
      '[daily-reminder] Non-fatal push error:',
      pushErr instanceof Error ? pushErr.message : pushErr
    );
  }

  if (!forceSend) {
    await dedupRef.set({
      date_key: dateKey,
      slot,
      sent_at: new Date().toISOString(),
    });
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
