/**
 * המגמה לחקלאות ימית, מבואות ים — שליחת מיילים מיידית (חינמי, ללא Firebase Blaze)
 *
 * הוראות התקנה חד-פעמיות (כ-2 דקות):
 * 1. היכנסו ל-https://script.google.com עם החשבון mevohaki@gmail.com
 * 2. לחצו על "New project" (פרויקט חדש), מחקו את הקוד הקיים והדביקו את כל הקובץ הזה.
 * 3. לחצו למעלה על "Deploy" -> "New deployment" -> בחרו סוג "Web app":
 *    - Execute as: Me (mevohaki@gmail.com)
 *    - Who has access: Anyone
 * 4. לחצו "Deploy", אשרו הרשאות גישה ל-Gmail, והעתיקו את כתובת ה-Web app URL (מתחילה ב-https://script.google.com/macros/s/...).
 * 5. הדביקו את הכתובת באפליקציה תחת: ניהול מערכת -> הגדרות מערכת -> שליחת מיילים מיידית -> שמירת הגדרות.
 */

var FIREBASE_WEB_API_KEY = 'AIzaSyAB5FgtdvaHZ9GlPlPSwtweLbCSrCNKPH4';
var DEFAULT_APP_URL = 'https://lieluziahu.github.io/aquarium_app/';

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * מאמת שהבקשה הגיעה ממשתמש מחובר במערכת האקווריומים (Firebase Auth).
 */
function verifyFirebaseIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length < 40) {
    return null;
  }
  var url =
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' +
    encodeURIComponent(FIREBASE_WEB_API_KEY);
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ idToken: idToken }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) {
    return null;
  }
  var parsed = JSON.parse(res.getContentText() || '{}');
  if (!parsed.users || !parsed.users.length) {
    return null;
  }
  return parsed.users[0];
}

function sanitizeRecipients(list) {
  if (!Array.isArray(list)) return [];
  var seen = {};
  var result = [];
  for (var i = 0; i < list.length; i++) {
    var email = String(list[i] || '')
      .trim()
      .toLowerCase();
    if (
      email &&
      email.length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      !seen[email]
    ) {
      seen[email] = true;
      result.push(email);
    }
    if (result.length >= 25) break;
  }
  return result;
}

function formatIsraelNow() {
  return Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'dd/MM/yyyy HH:mm');
}

function buildNewAquariumEmail(data) {
  var appUrl = data.appUrl || DEFAULT_APP_URL;
  var baseUrl = appUrl.charAt(appUrl.length - 1) === '/' ? appUrl : appUrl + '/';
  var aqId = String(data.aquariumId || '').trim();
  var codeOrName = String(data.codeOrName || aqId || 'אקווריום חדש').trim();
  var location = String(data.location || '').trim();
  var purpose = String(data.purpose || '').trim();
  var leadName = String(data.leadStudentName || 'לא שויך').trim();
  var memberNames = Array.isArray(data.memberNames) ? data.memberNames : [];
  var teacherNames = Array.isArray(data.teacherNames) ? data.teacherNames : [];
  var scheduleLabel = String(data.scheduleLabel || 'ללא ימים קבועים').trim();
  var cleaningLabel = String(data.cleaningLabel || '').trim();
  var dailyFeedings = Number(data.dailyFeedingsCount) > 1 ? Number(data.dailyFeedingsCount) : 1;
  var feedingPlan = Array.isArray(data.feedingPlan) ? data.feedingPlan : [];
  var createdTimeHe = formatIsraelNow();
  var tankUrl = baseUrl + '#/aquariums/' + encodeURIComponent(aqId);
  var printPageUrl = tankUrl + '/qr';

  var locationSuffix = location ? ' (' + location + ')' : '';
  var subject =
    'קוד QR חדש להדפסה — ' + codeOrName + locationSuffix + ' | המגמה לחקלאות ימית';

  var feedingPlanHtml = '';
  if (feedingPlan.length > 0) {
    var rows = feedingPlan
      .map(function (row) {
        return (
          '<tr>' +
          '<td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;text-align:right;">' +
          escapeHtml(row.food) +
          '</td>' +
          '<td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">' +
          escapeHtml(row.amount) +
          '</td>' +
          '</tr>'
        );
      })
      .join('');
    feedingPlanHtml =
      '<div style="margin-top:18px;text-align:right;">' +
      '<div style="font-size:13px;font-weight:700;color:#0f766e;margin-bottom:8px;">תפריט האכלה (מזון וכמות):</div>' +
      '<table dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #cbd5e1;font-size:13px;">' +
      '<thead><tr style="background:#f1f5f9;color:#334155;">' +
      '<th style="padding:8px 12px;text-align:right;border-bottom:1px solid #cbd5e1;">מזון</th>' +
      '<th style="padding:8px 12px;text-align:right;border-bottom:1px solid #cbd5e1;">כמות</th>' +
      '</tr></thead><tbody>' +
      rows +
      '</tbody></table></div>';
  }

  var cleaningRowHtml = cleaningLabel
    ? '<tr>' +
      '<td style="padding:10px 14px;color:#64748b;font-weight:700;text-align:right;">ימי ניקוי:</td>' +
      '<td style="padding:10px 14px;color:#334155;text-align:right;">' +
      escapeHtml(cleaningLabel) +
      '</td></tr>'
    : '';

  var html =
    '<!doctype html><html lang="he" dir="rtl"><head><meta charset="UTF-8"/></head>' +
    '<body dir="rtl" style="margin:0;padding:20px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;direction:rtl;text-align:right;">' +
    '<div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #cbd5e1;overflow:hidden;">' +
    '<div style="background:#0f766e;color:#ffffff;padding:20px 24px;text-align:right;">' +
    '<div style="font-size:12px;opacity:0.92;">המגמה לחקלאות ימית • מבואות ים</div>' +
    '<h1 style="margin:6px 0 4px;font-size:21px;">נוצר אקווריום חדש — קוד QR להדפסה</h1>' +
    '<div style="font-size:13px;opacity:0.95;">' +
    escapeHtml(createdTimeHe) +
    ' (שעון ישראל)</div></div>' +
    '<div style="padding:20px 24px;text-align:right;">' +
    '<table dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;font-size:14px;">' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:150px;font-weight:700;text-align:right;">אקווריום:</td>' +
    '<td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:700;text-align:right;">' +
    escapeHtml(codeOrName) +
    '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">מיקום / חממה:</td>' +
    '<td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">' +
    escapeHtml(location || 'לא צוין') +
    '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">ייעוד:</td>' +
    '<td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">' +
    escapeHtml(purpose || 'לא צוין') +
    '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">תלמיד אחראי:</td>' +
    '<td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:600;text-align:right;">' +
    escapeHtml(leadName) +
    '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">חברי קבוצה:</td>' +
    '<td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">' +
    escapeHtml(memberNames.length > 0 ? memberNames.join(', ') : leadName) +
    '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">מורים מלווים:</td>' +
    '<td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">' +
    escapeHtml(teacherNames.length > 0 ? teacherNames.join(', ') : 'לא שויכו') +
    '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:700;text-align:right;">תאריך פתיחה:</td>' +
    '<td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">' +
    escapeHtml(createdTimeHe) +
    '</td></tr>' +
    '<tr><td style="padding:10px 14px;' +
    (cleaningLabel ? 'border-bottom:1px solid #e2e8f0;' : '') +
    'color:#64748b;font-weight:700;text-align:right;">ימי האכלה:</td>' +
    '<td style="padding:10px 14px;' +
    (cleaningLabel ? 'border-bottom:1px solid #e2e8f0;' : '') +
    'color:#334155;text-align:right;">' +
    escapeHtml(scheduleLabel) +
    (dailyFeedings > 1 ? ' • ' + dailyFeedings + ' האכלות ביום' : '') +
    '</td></tr>' +
    cleaningRowHtml +
    '</table>' +
    feedingPlanHtml +
    '<div style="margin-top:24px;text-align:center;">' +
    '<a href="' +
    escapeHtml(printPageUrl) +
    '" style="display:inline-block;padding:12px 26px;border-radius:12px;background:#0f766e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;">פתיחת דף הדפסת QR לאקווריום</a>' +
    '</div>' +
    '<div style="margin-top:10px;text-align:center;font-size:12px;">' +
    '<a href="' +
    escapeHtml(tankUrl) +
    '" style="color:#0f766e;text-decoration:underline;">מעבר למסך האקווריום במערכת</a>' +
    '</div></div>' +
    '<div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:right;">הודעה זו נשלחה אוטומטית ומיידית למנהלי המערכת ולמורים המלווים ממערכת ניהול האקווריומים של המגמה לחקלאות ימית, מבואות ים.</div>' +
    '</div></body></html>';

  var text =
    'קוד QR חדש להדפסה — ' +
    codeOrName +
    locationSuffix +
    '\nהמגמה לחקלאות ימית • מבואות ים' +
    '\nמיקום / חממה: ' +
    (location || 'לא צוין') +
    '\nייעוד: ' +
    (purpose || 'לא צוין') +
    '\nתלמיד אחראי: ' +
    leadName +
    '\nחברי קבוצה: ' +
    (memberNames.length > 0 ? memberNames.join(', ') : leadName) +
    '\nמורים מלווים: ' +
    (teacherNames.length > 0 ? teacherNames.join(', ') : 'לא שויכו') +
    '\nתאריך פתיחה: ' +
    createdTimeHe +
    '\nימי האכלה: ' +
    scheduleLabel +
    (cleaningLabel ? '\nימי ניקוי: ' + cleaningLabel : '') +
    '\n\nדף הדפסת QR: ' +
    printPageUrl +
    '\nמסך האקווריום: ' +
    tankUrl;

  return { subject: subject, html: html, text: text };
}

function buildIssueAlertEmail(data) {
  var appUrl = data.appUrl || DEFAULT_APP_URL;
  var baseUrl = appUrl.charAt(appUrl.length - 1) === '/' ? appUrl : appUrl + '/';
  var aqId = String(data.aquariumId || '').trim();
  var aquariumName = String(data.aquariumName || aqId || 'אקווריום').trim();
  var location = String(data.location || '').trim();
  var reportedByName = String(data.reportedByName || 'משתמש במערכת').trim();
  var description = String(data.description || '').trim();
  var reportedTimeHe = formatIsraelNow();
  var tankUrl = baseUrl + '#/aquariums/' + encodeURIComponent(aqId);
  var locationSuffix = location ? ' (' + location + ')' : '';

  var subject =
    'דיווח תקלה חדש — ' + aquariumName + locationSuffix + ' | המגמה לחקלאות ימית';

  var html =
    '<!doctype html><html lang="he" dir="rtl"><head><meta charset="UTF-8"/></head>' +
    '<body dir="rtl" style="margin:0;padding:20px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;direction:rtl;text-align:right;">' +
    '<div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #fecdd3;overflow:hidden;">' +
    '<div style="background:#be123c;color:#ffffff;padding:18px 24px;text-align:right;">' +
    '<div style="font-size:12px;opacity:0.92;">המגמה לחקלאות ימית • מבואות ים</div>' +
    '<h1 style="margin:6px 0 4px;font-size:20px;">התקבל דיווח תקלה חדש</h1>' +
    '<div style="font-size:13px;opacity:0.95;">' +
    escapeHtml(reportedTimeHe) +
    ' (שעון ישראל)</div></div>' +
    '<div style="padding:20px 24px;text-align:right;">' +
    '<p style="margin:0 0 10px;"><strong>אקווריום:</strong> ' +
    escapeHtml(aquariumName) +
    (location ? ' (' + escapeHtml(location) + ')' : '') +
    '</p>' +
    '<p style="margin:0 0 10px;"><strong>מדווח:</strong> ' +
    escapeHtml(reportedByName) +
    '</p>' +
    '<div style="margin:14px 0;padding:14px;border-radius:12px;background:#fff1f2;border:1px solid #fecdd3;font-size:14px;">' +
    '<strong>תיאור התקלה:</strong><br/>' +
    escapeHtml(description) +
    '</div>' +
    '<div style="margin-top:20px;text-align:center;">' +
    '<a href="' +
    escapeHtml(tankUrl) +
    '" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#be123c;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">מעבר לטיפול בתקלה במערכת</a>' +
    '</div></div></div></body></html>';

  var text =
    'דיווח תקלה חדש — ' +
    aquariumName +
    locationSuffix +
    '\nמדווח: ' +
    reportedByName +
    '\nשעה: ' +
    reportedTimeHe +
    '\nתיאור התקלה: ' +
    description +
    '\nקישור למערכת: ' +
    tankUrl;

  return { subject: subject, html: html, text: text };
}

function buildTempAlertEmail(data) {
  var appUrl = data.appUrl || DEFAULT_APP_URL;
  var baseUrl = appUrl.charAt(appUrl.length - 1) === '/' ? appUrl : appUrl + '/';
  var aqId = String(data.aquariumId || '').trim();
  var aquariumName = String(data.aquariumName || aqId || 'אקווריום').trim();
  var location = String(data.location || '').trim();
  var recordedByName = String(
    data.recordedByName || data.reportedByName || 'משתמש במערכת'
  ).trim();
  var tempVal =
    data.temperatureC !== undefined && data.temperatureC !== null
      ? String(data.temperatureC) + '°C'
      : '';
  var rangeLabel = String(data.rangeLabel || '').trim();
  var description = String(data.description || '').trim();
  var recordedTimeHe = formatIsraelNow();
  var tankUrl = baseUrl + '#/aquariums/' + encodeURIComponent(aqId);
  var locationSuffix = location ? ' (' + location + ')' : '';

  var subject =
    'התראת חריגת טמפרטורה — ' +
    aquariumName +
    locationSuffix +
    (tempVal ? ' (' + tempVal + ')' : '') +
    ' | המגמה לחקלאות ימית';

  var detailsLine =
    description ||
    'נמדדה טמפרטורה חריגה במיכל' +
      (tempVal ? ': ' + tempVal : '') +
      (rangeLabel ? ' (טווח תקין: ' + rangeLabel + ')' : '') +
      '.';

  var html =
    '<!doctype html><html lang="he" dir="rtl"><head><meta charset="UTF-8"/></head>' +
    '<body dir="rtl" style="margin:0;padding:20px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;direction:rtl;text-align:right;">' +
    '<div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #fecdd3;overflow:hidden;">' +
    '<div style="background:#dc2626;color:#ffffff;padding:18px 24px;text-align:right;">' +
    '<div style="font-size:12px;opacity:0.92;">המגמה לחקלאות ימית • מבואות ים</div>' +
    '<h1 style="margin:6px 0 4px;font-size:20px;">התראת חריגת טמפרטורה במיכל</h1>' +
    '<div style="font-size:13px;opacity:0.95;">' +
    escapeHtml(recordedTimeHe) +
    ' (שעון ישראל)</div></div>' +
    '<div style="padding:20px 24px;text-align:right;">' +
    '<p style="margin:0 0 10px;"><strong>אקווריום:</strong> ' +
    escapeHtml(aquariumName) +
    (location ? ' (' + escapeHtml(location) + ')' : '') +
    '</p>' +
    '<p style="margin:0 0 10px;"><strong>תועד על ידי:</strong> ' +
    escapeHtml(recordedByName) +
    '</p>' +
    (tempVal
      ? '<p style="margin:0 0 10px;"><strong>טמפרטורה שנמדדה:</strong> <span style="color:#dc2626;font-weight:700;">' +
        escapeHtml(tempVal) +
        '</span>' +
        (rangeLabel ? ' (טווח תקין: ' + escapeHtml(rangeLabel) + ')' : '') +
        '</p>'
      : '') +
    '<div style="margin:14px 0;padding:14px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;font-size:14px;">' +
    '<strong>פירוט ההתראה:</strong><br/>' +
    escapeHtml(detailsLine) +
    '</div>' +
    '<div style="margin-top:20px;text-align:center;">' +
    '<a href="' +
    escapeHtml(tankUrl) +
    '" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#dc2626;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">מעבר לדף האקווריום במערכת</a>' +
    '</div></div></div></body></html>';

  var text =
    'התראת חריגת טמפרטורה — ' +
    aquariumName +
    locationSuffix +
    '\nתועד על ידי: ' +
    recordedByName +
    '\nשעה: ' +
    recordedTimeHe +
    (tempVal ? '\nטמפרטורה שנמדדה: ' + tempVal : '') +
    (rangeLabel ? '\nטווח תקין: ' + rangeLabel : '') +
    '\nפירוט: ' +
    detailsLine +
    '\nקישור למערכת: ' +
    tankUrl;

  return { subject: subject, html: html, text: text };
}

function doPost(e) {
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);

    var authUser = verifyFirebaseIdToken(body.idToken);
    if (!authUser) {
      return jsonResponse({ ok: false, error: 'unauthorized' });
    }

    var recipients = sanitizeRecipients(body.recipients);
    if (recipients.length === 0) {
      return jsonResponse({ ok: false, error: 'no_recipients' });
    }

    var mail = null;
    if (body.type === 'new_aquarium') {
      mail = buildNewAquariumEmail(body.payload || {});
    } else if (body.type === 'issue_report') {
      mail = buildIssueAlertEmail(body.payload || {});
    } else if (body.type === 'temp_alert') {
      mail = buildTempAlertEmail(body.payload || {});
    } else if (body.type === 'test') {
      mail = {
        subject: 'בדיקת שליחת מיילים מיידית — המגמה לחקלאות ימית',
        html:
          '<div dir="rtl" style="font-family:Arial,sans-serif;text-align:right;padding:16px;">' +
          '<h2 style="color:#0f766e;">החיבור עובד בהצלחה!</h2>' +
          '<p>מייל בדיקה זה נשלח באופן מיידי דרך Google Apps Script ממערכת ניהול האקווריומים של המגמה לחקלאות ימית, מבואות ים.</p>' +
          '<p style="color:#64748b;font-size:12px;">זמן שליחה: ' +
          escapeHtml(formatIsraelNow()) +
          ' (שעון ישראל)</p></div>',
        text:
          'החיבור עובד בהצלחה! מייל בדיקה זה נשלח באופן מיידי ממערכת ניהול האקווריומים (המגמה לחקלאות ימית, מבואות ים).',
      };
    } else {
      return jsonResponse({ ok: false, error: 'unknown_type' });
    }

    MailApp.sendEmail({
      to: recipients.join(','),
      subject: mail.subject,
      body: mail.text,
      htmlBody: mail.html,
      name: 'המגמה לחקלאות ימית — מבואות ים',
    });

    return jsonResponse({ ok: true, sentToCount: recipients.length });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? String(err.message) : 'internal_error',
    });
  }
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'mevoot-yam-aquarium-instant-mailer',
  });
}
