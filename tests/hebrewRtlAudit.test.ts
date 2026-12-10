import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');
const SRC_DIR = resolve(ROOT, 'src');

function walkFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = resolve(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      results.push(...walkFiles(fullPath, exts));
    } else if (exts.includes(extname(fullPath))) {
      results.push(fullPath);
    }
  }
  return results;
}

const ALLOWED_TECH_TOKENS = new Set([
  'qr',
  'csv',
  'google',
  'firebase',
  'github',
  'pages',
  'excel',
  'sheets',
  'utf',
  'bom',
  'rtl',
  'id',
  'url',
  'email',
  'mevohaki',
  'gmail',
  'com',
  'org',
  'il',
  'example',
  'src',
  'firebaseconfig',
  'ts',
  'js',
  'http',
  'https',
  'kpi',
  'ok',
  'whatsapp',
  'vapid',
  'android',
  'ios',
  'fcm',
]);

// Common English UI words that must NEVER appear as visible labels/buttons/placeholders/headers
const FORBIDDEN_ENGLISH_UI_WORDS = new Set([
  'submit',
  'cancel',
  'save',
  'delete',
  'edit',
  'close',
  'login',
  'logout',
  'signin',
  'signout',
  'loading',
  'error',
  'success',
  'warning',
  'dashboard',
  'settings',
  'users',
  'aquariums',
  'aquarium',
  'history',
  'export',
  'search',
  'filter',
  'status',
  'notes',
  'confirm',
  'retry',
  'pending',
  'completed',
  'resolved',
  'open',
  'admin',
  'teacher',
  'student',
  'students',
  'print',
  'back',
  'next',
  'previous',
  'create',
  'update',
  'remove',
  'name',
  'description',
  'purpose',
  'contents',
  'schedule',
  'action',
  'actions',
  'role',
  'roles',
  'active',
  'inactive',
  'closed',
  'report',
  'malfunction',
  'issue',
  'issues',
  'feeding',
  'treatment',
  'daily',
  'tracking',
  'password',
  'welcome',
  'unauthorized',
  'forbidden',
  'select',
  'choose',
  'enter',
  'click',
  'please',
  'today',
  'date',
  'time',
]);

function findForbiddenEnglishWords(text: string): string[] {
  // Ignore URLs, email addresses, file paths, and placeholders like name@example.com
  const cleaned = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, ' ')
    .replace(/src\/[a-z0-9_./-]+/gi, ' ')
    .replace(/\/#\/[a-z0-9_/:.-]+/gi, ' ');

  const words = cleaned.match(/[A-Za-z]{2,}/g) ?? [];
  const offenders: string[] = [];
  for (const w of words) {
    const lower = w.toLowerCase();
    if (ALLOWED_TECH_TOKENS.has(lower)) continue;
    if (FORBIDDEN_ENGLISH_UI_WORDS.has(lower)) {
      offenders.push(w);
    }
  }
  return offenders;
}

describe('Hebrew 100%, RTL, HashRouter & GitHub Pages Static Audit (Spec §§2, 3, 6.4, 7)', () => {
  it('configures index.html with lang="he", dir="rtl", and Hebrew page title', () => {
    const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
    expect(html).toMatch(/<html[^>]*lang=["']he["'][^>]*>/i);
    expect(html).toMatch(/<html[^>]*dir=["']rtl["'][^>]*>/i);
    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    expect(titleMatch, 'Missing <title> in index.html').toBeTruthy();
    expect(titleMatch![1]).toMatch(/[\u0590-\u05FF]/);
    expect(titleMatch![1]).not.toMatch(/Vite|React/i);
  });

  it('configures vite.config.ts with base: "./" for GitHub Pages static assets', () => {
    const viteConfig = readFileSync(resolve(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteConfig).toMatch(/base:\s*['"]\.\/['"]/);
  });

  it('configures src/index.css with RTL direction, @media print rules, dashed scissors crop borders, and 8cm × 5cm A4 portrait QR label grid (10 per sheet)', () => {
    const css = readFileSync(resolve(SRC_DIR, 'index.css'), 'utf8');
    expect(css).toMatch(/direction:\s*rtl/);
    expect(css).toContain('@media print');
    expect(css).toContain('size: A4 portrait');
    expect(css).toContain('margin: 5mm');
    expect(css).toContain('.qr-label-8x5');
    expect(css).not.toContain('.qr-label-8x6');
    expect(css).toContain('width: 8cm');
    expect(css).toContain('height: 5cm');
    expect(css).toContain('dashed');
    expect(css).toContain('.qr-label-8x5::after');
    expect(css).toContain("content: '✂'");
    expect(css).toContain('.qr-bulk-grid-a4');
    expect(css).toContain('repeat(2, 8cm)');
    expect(css).toContain('row-gap: 4mm');
    expect(css).toContain('column-gap: 4mm');
  });

  it('uses HashRouter (never BrowserRouter) and defines all 8 required Spec §7 routes', () => {
    const appSource = readFileSync(resolve(SRC_DIR, 'App.tsx'), 'utf8');
    expect(appSource).toContain('HashRouter');
    expect(appSource).not.toContain('BrowserRouter');

    const requiredRoutes = [
      '/login',
      '/aquariums',
      '/aquariums/new',
      '/aquariums/:id/edit',
      '/aquariums/:id/qr',
      '/aquariums/:id/history',
      '/aquariums/:id',
      '/daily',
      '/duty',
      '/board',
      '/guide',
      '/compliance',
      '/admin',
    ];
    for (const route of requiredRoutes) {
      expect(appSource, `Missing route ${route} in src/App.tsx`).toContain(route);
    }
  });

  it('includes all 7 required RTL table columns, pending badge, and unscheduled malfunction banner in DailyTrackingPage', () => {
    const dailySource = readFileSync(
      resolve(SRC_DIR, 'pages/DailyTrackingPage.tsx'),
      'utf8'
    );
    const badgesSource = readFileSync(
      resolve(SRC_DIR, 'components/common/Badges.tsx'),
      'utf8'
    );

    const requiredHeaders = [
      'זיהוי אקווריום',
      'תיאור קצר',
      'אחראי / קבוצה',
      'פעולה נדרשת',
      'מצב ביצוע',
      'מבצע ושעה',
      'תקלות והערות',
    ];
    for (const header of requiredHeaders) {
      expect(dailySource, `Missing column header "${header}"`).toContain(header);
    }

    // Confirm exact RTL header order in DOM (1..7)
    let prevIdx = -1;
    for (const header of requiredHeaders) {
      const idx = dailySource.indexOf(header);
      expect(idx).toBeGreaterThan(prevIdx);
      prevIdx = idx;
    }

    expect(dailySource).toContain('אקווריומים לא מתוכננים להיום עם תקלה פתוחה');
    expect(dailySource).toContain('CareStatusBadge');
    expect(badgesSource).toContain('ממתין לטיפול');
    expect(badgesSource).toContain('בוצע');
    expect(badgesSource).toContain('תקלה:');
  });

  it('implements Spec §§5, 6.2, 6.3, 6.5 UI requirements in AquariumDetailPage, PrintableQrPage, and AdminPortalPage', () => {
    const detailSource = readFileSync(
      resolve(SRC_DIR, 'pages/AquariumDetailPage.tsx'),
      'utf8'
    );
    expect(detailSource).toContain('כבר בוצעה');
    expect(detailSource).toContain('האקווריום סגור');
    expect(detailSource).toContain('נסה שוב');
    expect(detailSource).toContain('דיווח על תקלה');
    expect(detailSource).toContain('סגירת אקווריום');

    const qrSource = readFileSync(
      resolve(SRC_DIR, 'pages/PrintableQrPage.tsx'),
      'utf8'
    );
    expect(qrSource).toContain('QRCodeSVG');
    expect(qrSource).toContain('window.print()');

    const adminSource = readFileSync(
      resolve(SRC_DIR, 'pages/admin/AdminPortalPage.tsx'),
      'utf8'
    );
    expect(adminSource).toContain("role === 'admin'");
    for (const tabLabel of [
      'לוח בקרה למנהל',
      'ניהול משתמשים והרשאות',
      'ניהול אקווריומים וקבוצות',
      'יומן פעילות, תקלות ותיקונים',
      'הגדרות מערכת',
      'ייצוא נתונים',
    ]) {
      expect(adminSource, `Missing Admin tab "${tabLabel}"`).toContain(tabLabel);
    }

    const bulkQrSource = readFileSync(
      resolve(SRC_DIR, 'pages/admin/BulkQrPrintView.tsx'),
      'utf8'
    );
    expect(bulkQrSource).toContain('QRCodeSVG');
    expect(bulkQrSource).toContain('window.print()');

    // First & last name registration, Microsoft 365 primary login, profile completion, and name update flows
    const loginSource = readFileSync(resolve(SRC_DIR, 'pages/LoginPage.tsx'), 'utf8');
    expect(loginSource).toContain('התחברות באמצעות מיקרוסופט 365');
    expect(loginSource).toContain('אפשרויות התחברות נוספות');
    expect(loginSource).toContain('התחברות באמצעות גוגל');
    expect(loginSource).toContain('שם פרטי');
    expect(loginSource).toContain('שם משפחה');
    expect(loginSource).toContain('נרשמים לראשונה? הזנת שם פרטי ושם משפחה');
    expect(loginSource).toContain('במיקרוסופט או בגוגל');
    const iosHint =
      'יש ללחוץ בחלונית התחתונה ליד כתובת האתר על שיתוף, ואז הוספה למסך הבית';
    expect(loginSource).toContain(iosHint);
    const installPromptSource = readFileSync(
      resolve(SRC_DIR, 'components/common/InstallAppPrompt.tsx'),
      'utf8'
    );
    expect(installPromptSource).toContain(iosHint);

    const appSource = readFileSync(resolve(SRC_DIR, 'App.tsx'), 'utf8');
    expect(appSource).toContain('השלמת פרטים להרשמה');
    expect(appSource).toContain('needsProfileCompletion');
    expect(appSource).toMatch(/במיקרוסופט\s+או בגוגל/);

    const layoutSource = readFileSync(
      resolve(SRC_DIR, 'components/layout/AppLayout.tsx'),
      'utf8'
    );
    expect(layoutSource).toContain('עדכון שם');
    expect(layoutSource).toContain('שם פרטי');
    expect(layoutSource).toContain('שם משפחה');
    expect(layoutSource).toContain('סריקת QR');
    expect(layoutSource).toContain('דוח עמידה');
    expect(layoutSource).toContain('OfflineBanner');
    expect(layoutSource).toContain('QrScannerModal');

    // New feature components & pages (QR scanner, Offline banner, Compliance report, Issue photos, Admin name edit & locations)
    const qrModalSource = readFileSync(
      resolve(SRC_DIR, 'components/common/QrScannerModal.tsx'),
      'utf8'
    );
    expect(qrModalSource).toContain("from 'jsqr'");
    expect(qrModalSource).toContain('סריקת QR לאקווריום');
    expect(qrModalSource).toContain('הזנת מזהה ידנית');

    const offlineSource = readFileSync(
      resolve(SRC_DIR, 'components/common/OfflineBanner.tsx'),
      'utf8'
    );
    expect(offlineSource).toContain('אין קליטה');

    const complianceSource = readFileSync(
      resolve(SRC_DIR, 'pages/ComplianceReportPage.tsx'),
      'utf8'
    );
    expect(complianceSource).toContain('דוח עמידה בטיפולים');
    expect(complianceSource).toContain('7 ימים אחרונים');
    expect(complianceSource).toContain('30 ימים אחרונים');
    expect(complianceSource).toContain('ייצוא דוח CSV');

    expect(detailSource).toContain('צילום תקלה');
    expect(detailSource).toContain('PhotoLightboxModal');

    const adminUsersSource = readFileSync(
      resolve(SRC_DIR, 'pages/admin/AdminUsersTab.tsx'),
      'utf8'
    );
    expect(adminUsersSource).toContain('עריכת שם');
    expect(adminUsersSource).toContain('updateUserFullName');

    // Hebrew-only name enforcement across all 4 registration/editing UI surfaces
    for (const [label, src] of [
      ['src/App.tsx', appSource],
      ['src/pages/LoginPage.tsx', loginSource],
      ['src/components/layout/AppLayout.tsx', layoutSource],
      ['src/pages/admin/AdminUsersTab.tsx', adminUsersSource],
    ] as const) {
      expect(src, `${label} must enforce isValidHebrewNamePart`).toContain(
        'isValidHebrewNamePart'
      );
      expect(src, `${label} must show Hebrew-only guidance`).toContain(
        'יש להזין באותיות עברית בלבד'
      );
    }

    const adminSettingsSource = readFileSync(
      resolve(SRC_DIR, 'pages/admin/AdminSettingsTab.tsx'),
      'utf8'
    );
    expect(adminSettingsSource).toContain('מיקומים / חדרים וחממות');

    // Per-aquarium feeding plan (מזון וכמות) across Student/Teacher & Admin UI
    const formSource = readFileSync(
      resolve(SRC_DIR, 'pages/AquariumFormPage.tsx'),
      'utf8'
    );
    expect(formSource).toContain('תפריט האכלה (מזון וכמות)');
    expect(formSource).toContain('canEditFeedingPlan');
    expect(formSource).toContain('עריכת תפריט ההאכלה זמינה למורים ולמנהלי מערכת בלבד');

    expect(detailSource).toContain('מה האקווריום אוכל (תפריט האכלה)');
    expect(detailSource).toContain('עריכת תפריט');
    expect(detailSource).toContain('canEditFeedingPlan');
    expect(detailSource).toContain('updateAquariumFeedingPlan');

    const adminAquariumsSource = readFileSync(
      resolve(SRC_DIR, 'pages/admin/AdminAquariumsTab.tsx'),
      'utf8'
    );
    expect(adminAquariumsSource).toContain('תפריט האכלה (מזון וכמות)');
    expect(adminAquariumsSource).toContain('כולל שבתות וחגים');

    // Duty role (תורן — weekend & holiday feeding) across UI & Admin
    const dutySource = readFileSync(
      resolve(SRC_DIR, 'pages/DutyTrackingPage.tsx'),
      'utf8'
    );
    expect(dutySource).toContain('תורנות סופ״ש וחגים');
    expect(dutySource).toContain('מה האקווריום אוכל');
    expect(dutySource).toContain('isWeekendOrHolidayAquarium');
    expect(layoutSource).toContain('תורנות סופ״ש וחגים');
    expect(formSource).toContain('כולל שבתות וחגים');
    expect(adminUsersSource).toContain('תורנים מאושרים מראש');
    expect(adminUsersSource).toContain('תורן');

    // Graduation year (בחר שנת סיום לימודים 2027-2032) & Admin cohort management
    for (const [label, src] of [
      ['src/pages/LoginPage.tsx', loginSource],
      ['src/App.tsx', appSource],
      ['src/components/layout/AppLayout.tsx', layoutSource],
      ['src/pages/admin/AdminUsersTab.tsx', adminUsersSource],
    ] as const) {
      expect(src, `${label} must include graduation year selector`).toContain(
        'בחר שנת סיום לימודים'
      );
      expect(src, `${label} must use GRADUATION_YEARS`).toContain('GRADUATION_YEARS');
    }
    expect(adminUsersSource).toContain('תלמידים לפי שנת סיום לימודים');
    expect(adminUsersSource).toContain('השבתת כל מחזור');
    expect(adminUsersSource).toContain('bulkSetUsersActiveStatus');

    // Mandatory square aquarium photo, 1-tap quick care confirmation without QR, and multi-daily feedings
    expect(formSource).toContain('צילום האקווריום');
    expect(formSource).toContain('compressAquariumSquarePhoto');
    expect(formSource).toContain('canEditDailyFeedingsCount');
    expect(formSource).toContain('מספר האכלות ביום');
    expect(adminAquariumsSource).toContain('מספר האכלות ביום');
    expect(adminAquariumsSource).toContain('compressAquariumSquarePhoto');
    expect(dutySource).toContain('canQuickLogCareWithoutQr');
    expect(dutySource).toContain('AquariumThumbnail');
    expect(detailSource).toContain('AquariumThumbnail');
    expect(detailSource).toContain('getAquariumDailyFeedingsCount');

    // Reusable ReportIssueModal + prominent "דיווח תקלה" + removal of "סוג פעולה נדרשת" from forms
    const reportModalSource = readFileSync(
      resolve(SRC_DIR, 'components/common/ReportIssueModal.tsx'),
      'utf8'
    );
    expect(reportModalSource).toContain('דיווח תקלה');
    expect(reportModalSource).toContain('פירוט התקלה');
    expect(reportModalSource).toContain('שליחת דיווח תקלה');
    expect(reportModalSource).toContain('createIssueReport');

    const aquariumsListSource = readFileSync(
      resolve(SRC_DIR, 'pages/AquariumsListPage.tsx'),
      'utf8'
    );
    expect(detailSource).toContain('ReportIssueModal');
    expect(aquariumsListSource).toContain('ReportIssueModal');
    expect(dutySource).toContain('ReportIssueModal');
    expect(aquariumsListSource).toContain('דיווח תקלה');
    expect(dutySource).toContain('דיווח תקלה');

    expect(formSource).not.toContain('סוג פעולה נדרשת');
    expect(adminAquariumsSource).not.toContain('סוג פעולה נדרשת');
    expect(adminSettingsSource).not.toContain('סוגי פעולות');

    // Supervising teachers (מורים מלווים) across forms, detail, list, daily tracking, and admin
    expect(formSource).toContain('מורים מלווים');
    expect(detailSource).toContain('מורים מלווים');
    expect(aquariumsListSource).toContain('מורים מלווים');
    expect(adminAquariumsSource).toContain('מורים מלווים');
    const dailyTrackingSource = readFileSync(
      resolve(SRC_DIR, 'pages/DailyTrackingPage.tsx'),
      'utf8'
    );
    expect(dailyTrackingSource).toContain('האקווריומים שלי בלבד');

    // Standalone 'duty' (תורן) & 'admin' (מנהל מערכת) separation from student working groups,
    // graduation cohorts, and teacher-only 'מורים מלווים' pickers
    expect(formSource).toContain("u.role === 'duty' || u.role === 'admin'");
    expect(formSource).toContain("const isStudent = u.role === 'student'");
    expect(formSource).toContain("activeUsers.filter((u) => u.role === 'teacher')");
    expect(formSource).not.toContain("u.role === 'teacher' || u.role === 'admin'");
    expect(adminUsersSource).toContain(
      "const cohortEligible = users.filter((u) => u.role === 'student')"
    );
    expect(adminAquariumsSource).toContain('availableLeadStudentsForEdit');
    expect(adminAquariumsSource).toContain("u.role !== 'admin'");
    expect(adminAquariumsSource).toContain("u.role !== 'duty'");
    expect(adminAquariumsSource).toContain("u.role === 'teacher' &&");
    expect(adminAquariumsSource).not.toContain("u.role === 'teacher' || u.role === 'admin'");
    expect(appSource).toContain(
      "const requiresGraduationYear = userProfile?.role === 'student'"
    );

    // Student add-aquarium CTA prominence & automated Admin QR print email confirmation copy
    const qrEmailNotice =
      'האקווריום נוצר בהצלחה! קוד ה-QR הופק ונשלח אוטומטית בדוא״ל למנהל המערכת להדפסה.';
    expect(aquariumsListSource).toContain('הוספת אקווריום חדש');
    expect(layoutSource).toContain('אקווריום חדש');
    expect(formSource).toContain(qrEmailNotice);
    expect(qrSource).toContain(qrEmailNotice);

    // Separate cleaning days (ימי ניקוי / cleaning_days) & updated "כולל שבתות וחגים" wording across forms, views & labels
    for (const [label, src] of [
      ['src/pages/AquariumFormPage.tsx', formSource],
      ['src/pages/admin/AdminAquariumsTab.tsx', adminAquariumsSource],
      ['src/pages/PrintableQrPage.tsx', qrSource],
      ['src/pages/admin/BulkQrPrintView.tsx', bulkQrSource],
    ] as const) {
      expect(src, `${label} must include ימי ניקוי`).toContain('ימי ניקוי');
      expect(src, `${label} must wire cleaning_days`).toContain('cleaning_days');
      expect(src, `${label} must use "כולל שבתות וחגים"`).toContain('כולל שבתות וחגים');
      expect(src, `${label} must not contain stale "כולל חגים"`).not.toContain('כולל חגים');
    }
    expect(detailSource).toContain('ימי ניקוי');
    expect(detailSource).toContain('cleaning_days');
    expect(detailSource).toContain('כולל שבתות וחגים');
    expect(detailSource).toContain('נא למלא את הטמפרטורה במיכל');
    expect(detailSource).toContain('מיכל שדורש בדיקת טמפרטורה');
    expect(detailSource).toContain('הפוך לפעיל');
    expect(aquariumsListSource).toContain('ימי ניקוי');
    expect(aquariumsListSource).toContain('cleaning_days');
    expect(aquariumsListSource).toContain('כולל שבתות וחגים');
    expect(dutySource).toContain('כולל שבתות וחגים');

    // Exact 8cm × 5cm landscape A4 portrait printable QR labels (2×5 = 10 per sheet with cutting margins & dashed scissors border) + enlarged center logo & Admin bulk print
    const scanInstructionHe = 'סרקו במצלמת הטלפון לתיעוד האכלה או דיווח על תקלה';
    for (const [label, src] of [
      ['src/pages/PrintableQrPage.tsx', qrSource],
      ['src/pages/admin/BulkQrPrintView.tsx', bulkQrSource],
    ] as const) {
      expect(src, `${label} must use .qr-label-8x5`).toContain('qr-label-8x5');
      expect(src, `${label} must not use stale .qr-label-8x6`).not.toContain('qr-label-8x6');
      expect(src, `${label} must import logo_white.jpg`).toContain('logo_white.jpg');
      expect(src, `${label} must use QR size={116}`).toContain('size={116}');
      expect(src, `${label} must use QR error correction level="H"`).toContain('level="H"');
      expect(src, `${label} must configure imageSettings`).toContain('imageSettings');
      expect(src, `${label} must use enlarged center logo width: 36`).toContain('width: 36');
      expect(src, `${label} must use enlarged center logo height: 36`).toContain('height: 36');
      expect(src, `${label} must excavate center logo`).toContain('excavate: true');
      expect(src, `${label} must indicate 8×5 ס״מ size`).toContain('8×5 ס״מ');
      expect(src, `${label} must mention dashed crop lines`).toContain('קווי גזירה מקווקווים');
      expect(src, `${label} must not contain stale 8×6 ס״מ`).not.toContain('8×6 ס״מ');
      expect(src, `${label} must not contain stale 9 תוויות`).not.toContain('9 תוויות');
      for (const field of [
        'תלמידים:',
        'מורים:',
        'ימי האכלה:',
        'ימי ניקוי:',
        'כולל שבתות וחגים',
        'מיכל שדורש בדיקת טמפרטורה',
        scanInstructionHe,
      ]) {
        expect(src, `${label} missing QR label detail "${field}"`).toContain(field);
      }
    }
    expect(qrSource).toContain('10 תוויות');
    expect(bulkQrSource).toContain('qr-bulk-grid-a4');
    expect(bulkQrSource).toContain('10 תוויות');
    expect(bulkQrSource).toContain('Math.ceil(aquariums.length / 10)');
    expect(adminAquariumsSource).toContain('8×5 ס״מ');
    expect(adminAquariumsSource).not.toContain('8×6 ס״מ');
    expect(adminAquariumsSource).not.toContain('9 תוויות');
    expect(adminAquariumsSource).toContain('10 תוויות');
    expect(adminAquariumsSource).toContain('בחר הכל פעילים');
    expect(adminAquariumsSource).toContain('נקה בחירה');
    expect(adminAquariumsSource).toContain('תוויות QR בדף אחד');
    expect(adminAquariumsSource).toContain('הדפסת QR');
    expect(adminAquariumsSource).toContain('שמירה והדפסת QR');

    // 7-Feature Wave Audit:
    // 1. Temp range config & live out-of-range alerts
    for (const [label, src] of [
      ['src/pages/AquariumFormPage.tsx', formSource],
      ['src/pages/admin/AdminAquariumsTab.tsx', adminAquariumsSource],
    ] as const) {
      expect(src, `${label} must include temp_min_c`).toContain('temp_min_c');
      expect(src, `${label} must include temp_max_c`).toContain('temp_max_c');
      expect(src, `${label} must include טמפרטורה מינימלית`).toContain('טמפרטורה מינימלית');
      expect(src, `${label} must include טמפרטורה מקסימלית`).toContain('טמפרטורה מקסימלית');
    }
    expect(detailSource).toContain('evaluateTemperatureRange');
    expect(detailSource).toContain('formatTempRangeLabel');
    expect(detailSource).toContain('חריגת טמפרטורה');
    expect(qrSource).toContain('formatTempRangeLabel');
    expect(bulkQrSource).toContain('formatTempRangeLabel');

    // 2. Interactive 7/30-day SVG TemperatureChart in AquariumHistoryPage
    const tempChartSource = readFileSync(
      resolve(SRC_DIR, 'components/common/TemperatureChart.tsx'),
      'utf8'
    );
    expect(tempChartSource).toContain('7 ימים');
    expect(tempChartSource).toContain('30 ימים');
    expect(tempChartSource).toContain('מינימום');
    expect(tempChartSource).toContain('מקסימום');
    expect(tempChartSource).toContain('ממוצע');
    expect(tempChartSource).toContain('חריגות');
    expect(tempChartSource).toContain('<svg');
    expect(tempChartSource).toContain('<polyline');
    const historySource = readFileSync(
      resolve(SRC_DIR, 'pages/AquariumHistoryPage.tsx'),
      'utf8'
    );
    expect(historySource).toContain('TemperatureChart');
    expect(historySource).toContain('evaluateTemperatureRange');

    // 3. 1-tap cleaning confirmation (אישור ניקוי) & cleaning/feeding separation
    expect(detailSource).toContain('אישור ניקוי');
    expect(detailSource).toContain('logCleaningAction');
    expect(detailSource).toContain('isCleaningCareLog');
    expect(dailyTrackingSource).toContain('אישור ניקוי');
    expect(dailyTrackingSource).toContain('ממתין לניקוי');
    expect(dailyTrackingSource).toContain('ניקוי בוצע');
    expect(dailyTrackingSource).toContain('isCleaningCareLog');
    const adminLogsSource = readFileSync(
      resolve(SRC_DIR, 'pages/admin/AdminLogsTab.tsx'),
      'utf8'
    );
    expect(adminLogsSource).toContain('isCleaningCareLog');
    expect(adminLogsSource).toContain('evaluateTemperatureRange');

    // 4. Visual Lab / Room Floor Status Board (/board)
    const labBoardSource = readFileSync(
      resolve(SRC_DIR, 'pages/LabBoardPage.tsx'),
      'utf8'
    );
    expect(labBoardSource).toContain('לוח חדרים בזמן אמת');
    expect(labBoardSource).toContain('מסך מלא');
    expect(labBoardSource).toContain('כל החדרים');
    expect(labBoardSource).toContain('requestFullscreen');
    expect(layoutSource).toContain('לוח חדרים');

    // 5. Graduation / End-of-Year Cohort Rollover Helpers
    expect(adminAquariumsSource).toContain('bulkSetAquariumsStatus');
    expect(adminAquariumsSource).toContain('bulkReassignAquariums');
    expect(adminAquariumsSource).toContain('הפוך נבחרים ללא פעיל');
    expect(adminAquariumsSource).toContain('הפוך נבחרים לפעיל');
    expect(adminAquariumsSource).toContain('העברת בעלות מרוכזת');

    // 6. Quick Duplicate Tank (?duplicateFrom=)
    expect(formSource).toContain('duplicateFrom');
    expect(formSource).toContain('getAquariumById');
    expect(detailSource).toContain('duplicateFrom');
    expect(detailSource).toContain('שכפול אקווריום');
    expect(adminAquariumsSource).toContain('duplicateFrom');
    expect(adminAquariumsSource).toContain('שכפול');

    // 7. WhatsApp Quick-Share (שיתוף ב-WhatsApp)
    for (const [label, src] of [
      ['src/components/common/ReportIssueModal.tsx', reportModalSource],
      ['src/pages/AquariumDetailPage.tsx', detailSource],
      ['src/pages/DailyTrackingPage.tsx', dailyTrackingSource],
      ['src/pages/admin/AdminLogsTab.tsx', adminLogsSource],
    ] as const) {
      expect(src, `${label} must wire buildIssueWhatsAppUrl`).toContain(
        'buildIssueWhatsAppUrl'
      );
      expect(src, `${label} must show שיתוף ב-WhatsApp`).toContain('שיתוף ב-WhatsApp');
    }

    // Apps Script instant mailer supports temp_alert in addition to issue_report
    const appsScriptSource = readFileSync(
      resolve(ROOT, 'scripts/google-apps-script-mailer.gs'),
      'utf8'
    );
    expect(appsScriptSource).toContain("body.type === 'temp_alert'");
    expect(appsScriptSource).toContain('buildTempAlertEmail');

    // End-to-End Web Push (FCM) UI prompt, profile controls, foreground toasts & Admin settings card
    const pushPromptSource = readFileSync(
      resolve(SRC_DIR, 'components/common/PushNotificationPrompt.tsx'),
      'utf8'
    );
    expect(pushPromptSource).toMatch(
      /כדי לקבל עדכונים בזמן אמת על משימות והתראות במתקן,\s*יש לאשר קבלת\s+התראות/
    );
    expect(pushPromptSource).toContain('אפשר התראות');
    expect(pushPromptSource).toContain('window.Notification.requestPermission()');
    expect(pushPromptSource).toContain('enablePushNotificationsForUser');
    expect(pushPromptSource).toContain('syncPushTokenIfGranted');
    expect(pushPromptSource).toContain('הוספה למסך הבית');
    expect(appSource).toContain('PushNotificationPrompt');

    expect(layoutSource).toContain('התראות דחיפה למכשיר');
    expect(layoutSource).toContain('הפעל התראות');
    expect(layoutSource).toContain('subscribeForegroundPushMessages');

    expect(adminSettingsSource).toContain('התראות דחיפה לטלפונים');
    expect(adminSettingsSource).toContain('isWebPushConfigured');

    // In-app Hebrew User Guide (/guide) for all 4 roles & printable docs/guides/* Markdown files
    const userGuideSource = readFileSync(
      resolve(SRC_DIR, 'pages/UserGuidePage.tsx'),
      'utf8'
    );
    for (const token of [
      'תלמיד',
      'תורן',
      'מורה',
      'מנהל מערכת',
      'הדפסת מדריך',
      'window.print()',
      'המגמה לחקלאות ימית',
    ]) {
      expect(
        userGuideSource,
        `src/pages/UserGuidePage.tsx missing "${token}"`
      ).toContain(token);
    }
    expect(appSource).toContain('UserGuidePage');
    expect(layoutSource).toContain('מדריך שימוש');
    expect(layoutSource).toContain('/guide');

    const guideDocs = [
      'docs/guides/README.md',
      'docs/guides/student_guide_he.md',
      'docs/guides/duty_guide_he.md',
      'docs/guides/teacher_guide_he.md',
      'docs/guides/admin_guide_he.md',
    ];
    for (const relDoc of guideDocs) {
      const fullPath = resolve(ROOT, relDoc);
      expect(existsSync(fullPath), `Missing user guide doc ${relDoc}`).toBe(true);
      const docText = readFileSync(fullPath, 'utf8');
      expect(docText, `${relDoc} must include "המגמה לחקלאות ימית"`).toContain(
        'המגמה לחקלאות ימית'
      );
    }
  });

  it('uses consistent "המגמה לחקלאות ימית" branding with ZERO stale "מגמת חקלאות ימית" strings', () => {
    const filesToAudit = [
      resolve(ROOT, 'index.html'),
      resolve(ROOT, 'public/manifest.webmanifest'),
      resolve(ROOT, 'public/manifest.json'),
      resolve(ROOT, 'docs/guides/README.md'),
      resolve(ROOT, 'docs/guides/student_guide_he.md'),
      resolve(ROOT, 'docs/guides/duty_guide_he.md'),
      resolve(ROOT, 'docs/guides/teacher_guide_he.md'),
      resolve(ROOT, 'docs/guides/admin_guide_he.md'),
      resolve(ROOT, 'scripts/daily-reminder.mjs'),
      resolve(ROOT, 'scripts/issue-alerts.mjs'),
      resolve(ROOT, 'scripts/qr-print-emails.mjs'),
      resolve(ROOT, 'scripts/fcm-push.mjs'),
      resolve(ROOT, 'scripts/push-dispatch.mjs'),
      resolve(ROOT, 'scripts/google-apps-script-mailer.gs'),
      ...walkFiles(SRC_DIR, ['.ts', '.tsx']),
    ];

    const stalePatterns: Array<{ label: string; regex: RegExp }> = [
      { label: 'מגמת חקלאות ימית', regex: /מגמת חקלאות ימית/ },
      { label: 'מערכת חקלאות ימית', regex: /מערכת חקלאות ימית/ },
      { label: 'bare מגמה לחקלאות ימית', regex: /(?<![הבלשמ])מגמה לחקלאות ימית/ },
    ];

    const staleFindings: string[] = [];
    for (const file of filesToAudit) {
      const rel = relative(ROOT, file).replace(/\\/g, '/');
      const content = readFileSync(file, 'utf8');
      for (const { label, regex } of stalePatterns) {
        if (regex.test(content)) {
          staleFindings.push(`${rel}: contains stale branding "${label}"`);
        }
      }
    }

    expect(
      staleFindings,
      `Found stale branding strings:\n${staleFindings.join('\n')}`
    ).toEqual([]);

    // Confirm updated branding appears in primary shell files
    for (const relPath of [
      'index.html',
      'public/manifest.webmanifest',
      'src/pages/LoginPage.tsx',
      'src/components/layout/AppLayout.tsx',
      'scripts/daily-reminder.mjs',
      'scripts/issue-alerts.mjs',
      'scripts/qr-print-emails.mjs',
    ]) {
      const text = readFileSync(resolve(ROOT, relPath), 'utf8');
      expect(text, `Expected "המגמה לחקלאות ימית" in ${relPath}`).toContain(
        'המגמה לחקלאות ימית'
      );
    }
  });

  it('has ZERO hardcoded English UI labels, buttons, placeholders, aria-labels, or headers across all TSX files', () => {
    const tsxFiles = walkFiles(SRC_DIR, ['.tsx']);
    expect(tsxFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const file of tsxFiles) {
      const rel = relative(ROOT, file).replace(/\\/g, '/');
      const content = readFileSync(file, 'utf8');

      // Every page file must contain Hebrew UI text
      if (rel.startsWith('src/pages/')) {
        expect(content, `Page ${rel} must contain Hebrew text`).toMatch(/[\u0590-\u05FF]/);
      }

      // 1. Check UI string attributes: placeholder, aria-label, title, alt
      const attrRegex = /\b(?:placeholder|aria-label|title|alt)=["']([^"']+)["']/g;
      let match: RegExpExecArray | null;
      while ((match = attrRegex.exec(content)) !== null) {
        const value = match[1];
        const offenders = findForbiddenEnglishWords(value);
        if (offenders.length > 0) {
          violations.push(`${rel}: attribute "${value}" contains English UI words: ${offenders.join(', ')}`);
        }
      }

      // 2. Check literal JSX text segments between > and < (ignoring JSX expressions {...} and comments)
      const stripped = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      const jsxTextRegex = />([^<>{}]+)</g;
      while ((match = jsxTextRegex.exec(stripped)) !== null) {
        const segment = match[1].trim();
        if (!segment) continue;
        // Skip TypeScript generic arrows/comparisons (e.g. `> 0 && x <`) that look like code expressions
        if (/[=;&|()?:]/.test(segment)) continue;
        const offenders = findForbiddenEnglishWords(segment);
        if (offenders.length > 0) {
          violations.push(`${rel}: JSX text "${segment}" contains English UI words: ${offenders.join(', ')}`);
        }
      }
    }

    expect(violations, `Found English UI strings:\n${violations.join('\n')}`).toEqual([]);
  });
});
