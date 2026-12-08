import { describe, expect, it } from 'vitest';
import {
  CLEANING_ACTION_TYPE,
  DAILY_FEEDINGS_OPTIONS,
  DEFAULT_ACTION_TYPE,
  DEFAULT_AQUARIUM_LOCATIONS,
  DEFAULT_AQUARIUM_PURPOSES,
  DEFAULT_SYSTEM_SETTINGS,
  GRADUATION_YEARS,
  MAX_DAILY_FEEDINGS,
  type Aquarium,
  type CareLog,
  type IssueReport,
  type User,
} from '../src/types/models';
import { extractAquariumIdFromQr } from '../src/utils/qrParse';
import { buildComplianceReport } from '../src/utils/complianceReport';
import {
  computeScaledDimensions,
  computeSquareCropRect,
} from '../src/utils/imageCompress';
import {
  evaluateTemperatureRange,
  formatTempRangeLabel,
} from '../src/utils/tempRange';
import { buildIssueWhatsAppUrl } from '../src/utils/whatsappShare';
import {
  buildDailyCareLogSlotDocId,
  buildDailyCleaningLogDocId,
  isCleaningCareLog,
} from '../src/services/careLogsService';
import {
  MAX_ISSUE_PHOTO_DATA_URL_LENGTH,
  validateIssuePhotoDataUrl,
} from '../src/services/issuesService';
import { mergeWithDefaultSettings } from '../src/services/settingsService';
import {
  GRADUATION_YEAR_ERROR_HE,
  HEBREW_NAME_ERROR_HE,
  hasInvalidHebrewNameChars,
  isValidGraduationYear,
  isValidHebrewNamePart,
  normalizeGraduationYear,
  validateHebrewFullName,
} from '../src/services/usersService';
import {
  MAX_AQUARIUM_TEACHERS,
  MAX_FEEDING_PLAN_ITEMS,
  normalizeFeedingPlan,
  normalizeTeacherIds,
} from '../src/services/aquariumsService';
import {
  WEEKEND_DAYS,
  canAccessAdminPortal,
  canAccessDailyTracking,
  canAccessDutyView,
  canCloseAquarium,
  canEditAquarium,
  canEditDailyFeedingsCount,
  canEditFeedingPlan,
  canLogCare,
  canManageIssues,
  canQuickLogCareWithoutQr,
  canReportIssue,
  canViewAquarium,
  getAquariumDailyFeedingsCount,
  isWeekendOrHolidayAquarium,
  resolveEffectiveUpgradeRole,
  resolveInitialUserRole,
} from '../src/services/permissions';

describe('Feature #1: qrParse (extractAquariumIdFromQr)', () => {
  it('extracts aquarium IDs from GitHub Pages hash URLs, subpaths, paths, and raw IDs', () => {
    expect(
      extractAquariumIdFromQr(
        'https://lieluziahu.github.io/aquarium_app/#/aquariums/tank101ABC'
      )
    ).toBe('tank101ABC');
    expect(
      extractAquariumIdFromQr(
        'https://lieluziahu.github.io/aquarium_app/#/aquariums/tank-42/qr?created=1'
      )
    ).toBe('tank-42');
    expect(extractAquariumIdFromQr('#/aquariums/aq_99/history')).toBe('aq_99');
    expect(extractAquariumIdFromQr('/aquariums/aq-55/edit')).toBe('aq-55');
    expect(extractAquariumIdFromQr('abc123XYZ789')).toBe('abc123XYZ789');
  });

  it('rejects reserved routes, double-underscore IDs, invalid URLs, and empty values', () => {
    expect(extractAquariumIdFromQr('')).toBeNull();
    expect(extractAquariumIdFromQr('   ')).toBeNull();
    expect(extractAquariumIdFromQr('#/aquariums/new')).toBeNull();
    expect(extractAquariumIdFromQr('https://lieluziahu.github.io/aquarium_app/#/aquariums/new')).toBeNull();
    expect(extractAquariumIdFromQr('https://example.com/other/path')).toBeNull();
    expect(extractAquariumIdFromQr('aq__bad')).toBeNull();
    expect(extractAquariumIdFromQr('ab')).toBeNull();
  });
});

describe('Feature #4: Mevo\'ot Yam room/zone locations presets', () => {
  it('defines all 13 official Mevo\'ot Yam rooms (incl. מעבדה & חדר אצות) and preserves locations in merged settings', () => {
    expect(DEFAULT_AQUARIUM_LOCATIONS).toEqual([
      'אולם מספר 1',
      'אולם ים תיכון',
      'אולם טרופי',
      'חדר ניסויי אלמוגים',
      'חוות אלמוגים',
      'חדר מדוזות',
      'חממת אלמוגים',
      'חדר ניסויים 1',
      'חדר ניסויים 2',
      'חצר מזרחית',
      'חצר מערבית',
      'מעבדה',
      'חדר אצות',
    ]);
    expect(DEFAULT_SYSTEM_SETTINGS.locations).toHaveLength(13);

    // Pre-existing Firestore settings doc without `locations` falls back to 13 rooms
    const mergedFallback = mergeWithDefaultSettings({
      students_view_all_aquariums: true,
    });
    expect(mergedFallback.locations).toEqual([...DEFAULT_AQUARIUM_LOCATIONS]);

    // Explicitly saved custom list is preserved
    const mergedCustom = mergeWithDefaultSettings({
      locations: ['אולם טרופי', 'חדר מדוזות', 'אולם טרופי'],
    });
    expect(mergedCustom.locations).toEqual(['אולם טרופי', 'חדר מדוזות']);

    // Default purposes list & default action type
    expect(DEFAULT_AQUARIUM_PURPOSES).toEqual(['תצוגה', 'עבודת גמר', 'ביוחקר', 'ניסוי']);
    expect(DEFAULT_SYSTEM_SETTINGS.purposes).toEqual(['תצוגה', 'עבודת גמר', 'ביוחקר', 'ניסוי']);
    expect(DEFAULT_ACTION_TYPE).toBe('האכלה');
  });
});

describe('Feature #5: buildComplianceReport (7-day & 30-day Israel Time window)', () => {
  const users: User[] = [
    {
      uid: 'stu-1',
      display_name: 'דנה כהן',
      email: 'dana@school.il',
      role: 'student',
      is_active: true,
      created_at: null,
    },
    {
      uid: 'stu-2',
      display_name: 'יואב לוי',
      email: 'yoav@school.il',
      role: 'student',
      is_active: true,
      created_at: null,
    },
  ];

  // Window: 7 days ending 2026-12-06 (Sunday) -> 2026-11-30 (Mon) .. 2026-12-06 (Sun)
  // Mon=1 (11-30), Tue=2 (12-01), Wed=3 (12-02), Thu=4 (12-03), Fri=5 (12-04), Sat=6 (12-05), Sun=0 (12-06)
  it('computes accurate scheduled/completed/missed counts, completion %, streaks, and respects created_at', () => {
    const olderTank: Aquarium = {
      id: 'aq-old',
      code_or_name: 'אקווריום 1',
      location: 'אולם טרופי',
      description: '',
      purpose: 'ניסוי',
      contents: '',
      lead_student_id: 'stu-1',
      member_ids: ['stu-1', 'stu-2'],
      schedule_days: [0, 2, 4], // Sun(12-06), Tue(12-01), Thu(12-03) -> 3 scheduled days
      action_type: 'האכלה',
      status: 'active',
      created_at: { toDate: () => new Date('2026-11-01T08:00:00Z') } as unknown as Aquarium['created_at'],
      closed_at: null,
    };

    // Brand-new tank created on 2026-12-04 (Fri) -> only Sun 12-06 falls on/after created_at!
    const brandNewTank: Aquarium = {
      ...olderTank,
      id: 'aq-new',
      code_or_name: 'אקווריום חדש',
      location: 'חדר מדוזות',
      created_at: { toDate: () => new Date('2026-12-04T08:00:00Z') } as unknown as Aquarium['created_at'],
    };

    const closedTank: Aquarium = {
      ...olderTank,
      id: 'aq-closed',
      code_or_name: 'אקווריום סגור',
      status: 'closed',
    };

    const careLogs: CareLog[] = [
      // olderTank completed ONLY Tue 12-01 (missed Thu 12-03 and Sun 12-06 -> 1/3 = 33%, streak 2)
      {
        id: 'aq-old__2026-12-01',
        aquarium_id: 'aq-old',
        user_id: 'stu-1',
        user_display_name: 'דנה כהן',
        action_type: 'האכלה',
        date_key: '2026-12-01',
        performed_at: null,
        note: null,
        updated_by_admin_id: null,
      },
      // brandNewTank completed Sun 12-06 -> 1/1 = 100%, streak 0
      {
        id: 'aq-new__2026-12-06',
        aquarium_id: 'aq-new',
        user_id: 'stu-2',
        user_display_name: 'יואב לוי',
        action_type: 'האכלה',
        date_key: '2026-12-06',
        performed_at: null,
        note: null,
        updated_by_admin_id: null,
      },
    ];

    const issues: IssueReport[] = [
      {
        id: 'iss-1',
        aquarium_id: 'aq-old',
        reported_by_user_id: 'stu-1',
        reported_by_name: 'דנה כהן',
        description: 'אין אוויר',
        reported_at: null,
        status: 'open',
        resolved_by_user_id: null,
        resolved_at: null,
        resolution_note: null,
      },
    ];

    const report = buildComplianceReport({
      aquariums: [olderTank, brandNewTank, closedTank],
      careLogs,
      issues,
      users,
      windowDays: 7,
      endDateKey: '2026-12-06',
    });

    // Excludes closed tank by default; sorted lowest compliance first
    expect(report.summary.startDateKey).toBe('2026-11-30');
    expect(report.summary.endDateKey).toBe('2026-12-06');
    expect(report.summary.totalAquariums).toBe(2);
    expect(report.summary.totalScheduled).toBe(4);
    expect(report.summary.totalCompleted).toBe(2);
    expect(report.summary.totalMissed).toBe(2);
    expect(report.summary.averageCompletionRate).toBe(50);
    expect(report.summary.belowThresholdCount).toBe(1);
    expect(report.summary.totalOpenIssues).toBe(1);

    const [rowLow, rowHigh] = report.rows;
    expect(rowLow.aquariumId).toBe('aq-old');
    expect(rowLow.location).toBe('אולם טרופי');
    expect(rowLow.scheduledDaysCount).toBe(3);
    expect(rowLow.completedDaysCount).toBe(1);
    expect(rowLow.missedDaysCount).toBe(2);
    expect(rowLow.completionRate).toBe(33);
    expect(rowLow.currentMissedStreak).toBe(2);
    expect(rowLow.openIssuesCount).toBe(1);

    // Brand-new tank is NOT penalized for days before 2026-12-04
    expect(rowHigh.aquariumId).toBe('aq-new');
    expect(rowHigh.scheduledDaysCount).toBe(1);
    expect(rowHigh.completedDaysCount).toBe(1);
    expect(rowHigh.completionRate).toBe(100);
    expect(rowHigh.currentMissedStreak).toBe(0);
  });

  it('returns null completionRate when an aquarium has zero scheduled days in window', () => {
    const unschedTank: Aquarium = {
      id: 'aq-none',
      code_or_name: 'ללא ימים',
      description: '',
      purpose: 'תצוגה',
      contents: '',
      lead_student_id: 'stu-1',
      member_ids: ['stu-1'],
      schedule_days: [],
      action_type: 'טיפול',
      status: 'active',
      created_at: null,
      closed_at: null,
    };

    const report = buildComplianceReport({
      aquariums: [unschedTank],
      careLogs: [],
      issues: [],
      users,
      windowDays: 30,
      endDateKey: '2026-12-06',
    });

    expect(report.rows[0].completionRate).toBeNull();
    expect(report.summary.averageCompletionRate).toBeNull();
    expect(report.summary.belowThresholdCount).toBe(0);
  });
});

describe('Feature #6: imageCompress scaling & issue photo Data URL validation', () => {
  it('preserves aspect ratio and caps longest edge to maxDimension', () => {
    expect(computeScaledDimensions(1800, 900, 900)).toEqual({ width: 900, height: 450 });
    expect(computeScaledDimensions(1200, 2400, 900)).toEqual({ width: 450, height: 900 });
    expect(computeScaledDimensions(640, 480, 900)).toEqual({ width: 640, height: 480 });
  });

  it('accepts valid JPEG/PNG/WebP base64 Data URLs and rejects invalid MIME or oversized payloads in Hebrew', () => {
    expect(validateIssuePhotoDataUrl(null)).toBeNull();
    expect(validateIssuePhotoDataUrl('')).toBeNull();
    const validJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=';
    expect(validateIssuePhotoDataUrl(validJpeg)).toBe(validJpeg);

    // Reject SVG / non-raster XSS payloads
    expect(() =>
      validateIssuePhotoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')
    ).toThrow(/פורמט התמונה/);
    expect(() => validateIssuePhotoDataUrl('javascript:alert(1)')).toThrow(/פורמט התמונה/);

    // Reject oversized > 280,000 chars
    const oversized =
      'data:image/jpeg;base64,' + 'A'.repeat(MAX_ISSUE_PHOTO_DATA_URL_LENGTH);
    expect(() => validateIssuePhotoDataUrl(oversized)).toThrow(/גדולה מדי/);
  });
});

describe('Hebrew-only first & last name validation (usersService)', () => {
  it('accepts authentic Israeli Hebrew names (including hyphen, apostrophe, geresh, spaces)', () => {
    expect(isValidHebrewNamePart('ישראל')).toBe(true);
    expect(isValidHebrewNamePart('בן-דוד')).toBe(true);
    expect(isValidHebrewNamePart("ג'ורג'")).toBe(true);
    expect(isValidHebrewNamePart('ג׳ורג׳')).toBe(true);
    expect(isValidHebrewNamePart('מרים כהן')).toBe(true);
    expect(isValidHebrewNamePart('  דנה   לוי  ')).toBe(true);
    expect(isValidHebrewNamePart('ד״ר')).toBe(true);

    expect(hasInvalidHebrewNameChars('ישראל')).toBe(false);
    expect(hasInvalidHebrewNameChars('בן-דוד')).toBe(false);
    expect(hasInvalidHebrewNameChars("ג'ורג'")).toBe(false);
    expect(hasInvalidHebrewNameChars('')).toBe(false);

    expect(validateHebrewFullName('  ישראל  ', '  בן-דוד ')).toEqual({
      firstName: 'ישראל',
      lastName: 'בן-דוד',
      displayName: 'ישראל בן-דוד',
    });
    expect(validateHebrewFullName("ג'ורג'", 'מרים   כהן')).toEqual({
      firstName: "ג'ורג'",
      lastName: 'מרים כהן',
      displayName: "ג'ורג' מרים כהן",
    });
  });

  it('rejects English names, digits, symbols, emojis, single letters, and >60-char inputs', () => {
    expect(isValidHebrewNamePart('Test')).toBe(false);
    expect(isValidHebrewNamePart('User')).toBe(false);
    expect(isValidHebrewNamePart('Liel123')).toBe(false);
    expect(isValidHebrewNamePart('א')).toBe(false);
    expect(isValidHebrewNamePart('')).toBe(false);
    expect(isValidHebrewNamePart('   ')).toBe(false);
    expect(isValidHebrewNamePart('דנה123')).toBe(false);
    expect(isValidHebrewNamePart('דנה😀')).toBe(false);
    expect(isValidHebrewNamePart('---')).toBe(false);
    expect(isValidHebrewNamePart('א'.repeat(61))).toBe(false);

    expect(hasInvalidHebrewNameChars('Test')).toBe(true);
    expect(hasInvalidHebrewNameChars('Liel123')).toBe(true);
    expect(hasInvalidHebrewNameChars('דנה1')).toBe(true);
    expect(hasInvalidHebrewNameChars('דנה!')).toBe(true);

    expect(() => validateHebrewFullName('Test', 'User')).toThrow(HEBREW_NAME_ERROR_HE);
    expect(() => validateHebrewFullName('ישראל', 'User')).toThrow(HEBREW_NAME_ERROR_HE);
    expect(() => validateHebrewFullName('Liel123', 'כהן')).toThrow(HEBREW_NAME_ERROR_HE);
    expect(() => validateHebrewFullName('א', 'כהן')).toThrow(HEBREW_NAME_ERROR_HE);
    expect(() => validateHebrewFullName('דנה', 'ב')).toThrow(HEBREW_NAME_ERROR_HE);
  });
});

describe('Aquarium Feeding Plan (normalizeFeedingPlan & canEditFeedingPlan)', () => {
  it('normalizes valid food+amount rows, skips blank rows, and rejects partial/oversized/>15 rows in Hebrew', () => {
    expect(normalizeFeedingPlan(undefined)).toEqual([]);
    expect(normalizeFeedingPlan(null)).toEqual([]);
    expect(
      normalizeFeedingPlan([
        { food: '  כופתיות 2 מ״מ ', amount: ' כפית אחת ' },
        { food: '   ', amount: '' },
        { food: 'ארטמיה', amount: '2 גרם' },
      ])
    ).toEqual([
      { food: 'כופתיות 2 מ״מ', amount: 'כפית אחת' },
      { food: 'ארטמיה', amount: '2 גרם' },
    ]);

    // Missing amount or food throws clear Hebrew error
    expect(() =>
      normalizeFeedingPlan([{ food: 'ארטמיה', amount: '   ' }])
    ).toThrow(/גם מזון וגם כמות/);
    expect(() =>
      normalizeFeedingPlan([{ food: '', amount: '2 גרם' }])
    ).toThrow(/גם מזון וגם כמות/);

    // Exceeds food (>120) or amount (>80) char limits
    expect(() =>
      normalizeFeedingPlan([{ food: 'א'.repeat(121), amount: 'כפית' }])
    ).toThrow(/ארוכים מדי/);
    expect(() =>
      normalizeFeedingPlan([{ food: 'ארטמיה', amount: 'א'.repeat(81) }])
    ).toThrow(/ארוכים מדי/);

    // Exceeds MAX_FEEDING_PLAN_ITEMS (15)
    const tooMany = Array.from({ length: MAX_FEEDING_PLAN_ITEMS + 1 }, (_, idx) => ({
      food: `מזון ${idx + 1}`,
      amount: 'כפית',
    }));
    expect(() => normalizeFeedingPlan(tooMany)).toThrow(/עד 15 שורות/);
  });

  it('allows ONLY active Admins (always) and Teachers (active tanks) to edit feeding plans; blocks all Students', () => {
    const admin: User = {
      uid: 'adm-1',
      display_name: 'מנהל',
      email: 'mevohaki@gmail.com',
      role: 'admin',
      is_active: true,
      created_at: null,
    };
    const teacher: User = {
      uid: 'tch-1',
      display_name: 'מורה',
      email: 'teacher@school.il',
      role: 'teacher',
      is_active: true,
      created_at: null,
    };
    const inactiveTeacher: User = { ...teacher, is_active: false };
    const leadStudent: User = {
      uid: 'stu-lead',
      display_name: 'תלמיד אחראי',
      email: 'lead@school.il',
      role: 'student',
      is_active: true,
      created_at: null,
    };
    const groupMember: User = {
      uid: 'stu-member',
      display_name: 'תלמיד בקבוצה',
      email: 'member@school.il',
      role: 'student',
      is_active: true,
      created_at: null,
    };

    const activeTank = { status: 'active' as const };
    const closedTank = { status: 'closed' as const };

    expect(canEditFeedingPlan(admin, activeTank)).toBe(true);
    expect(canEditFeedingPlan(admin, closedTank)).toBe(true);
    expect(canEditFeedingPlan(teacher, activeTank)).toBe(true);
    expect(canEditFeedingPlan(teacher, closedTank)).toBe(false);
    expect(canEditFeedingPlan(inactiveTeacher, activeTank)).toBe(false);
    expect(canEditFeedingPlan(leadStudent, activeTank)).toBe(false);
    expect(canEditFeedingPlan(groupMember, activeTank)).toBe(false);
    expect(canEditFeedingPlan(null, activeTank)).toBe(false);
  });
});

describe('Duty Role (תורן) — weekend/holiday detection, RBAC, and preapproved_duty', () => {
  const dutyUser: User = {
    uid: 'duty-1',
    display_name: 'תומר התורן',
    email: 'duty@mevootyam.org.il',
    role: 'duty',
    is_active: true,
    created_at: null,
  };
  const studentUser: User = {
    uid: 'stu-1',
    display_name: 'דנה כהן',
    email: 'dana@student.il',
    role: 'student',
    is_active: true,
    created_at: null,
  };
  const teacherUser: User = {
    uid: 'tch-1',
    display_name: 'נועה מורה',
    email: 'teacher@mevootyam.org.il',
    role: 'teacher',
    is_active: true,
    created_at: null,
  };
  const adminUser: User = {
    uid: 'adm-1',
    display_name: 'מנהל',
    email: 'mevohaki@gmail.com',
    role: 'admin',
    is_active: true,
    created_at: null,
  };

  const baseTank: Aquarium = {
    id: 'aq-base',
    code_or_name: 'אקווריום בסיס',
    description: '',
    purpose: 'ניסוי',
    contents: '',
    lead_student_id: 'stu-1',
    member_ids: ['stu-1'],
    schedule_days: [0, 2, 4], // Sun/Tue/Thu only
    action_type: 'האכלה',
    status: 'active',
    created_at: null,
    closed_at: null,
    needs_holiday_care: false,
  };

  it('detects weekend (Friday=5 / Saturday=6) and holiday aquariums accurately', () => {
    expect(WEEKEND_DAYS).toEqual([5, 6]);
    expect(isWeekendOrHolidayAquarium({ schedule_days: [0, 1, 2, 3, 4], needs_holiday_care: false })).toBe(false);
    expect(isWeekendOrHolidayAquarium({ schedule_days: [0, 5], needs_holiday_care: false })).toBe(true);
    expect(isWeekendOrHolidayAquarium({ schedule_days: [6], needs_holiday_care: false })).toBe(true);
    expect(isWeekendOrHolidayAquarium({ schedule_days: [0, 2], needs_holiday_care: true })).toBe(true);
    expect(isWeekendOrHolidayAquarium({ schedule_days: [], needs_holiday_care: true })).toBe(true);
  });

  it('grants duty users view/care/issue access ONLY on weekend/holiday or assigned tanks and blocks edit/close/admin powers', () => {
    const restrictedSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      students_view_all_aquariums: false,
      group_members_can_edit_aquarium: true,
    };

    const weekdayOnlyTank: Aquarium = { ...baseTank, id: 'aq-wkday', schedule_days: [0, 2, 4], needs_holiday_care: false };
    const fridayTank: Aquarium = { ...baseTank, id: 'aq-fri', schedule_days: [1, 5], needs_holiday_care: false };
    const holidayTank: Aquarium = { ...baseTank, id: 'aq-hol', schedule_days: [0, 2], needs_holiday_care: true };
    const closedHolidayTank: Aquarium = { ...holidayTank, id: 'aq-closed', status: 'closed' };
    const dutyAssignedWeekdayTank: Aquarium = {
      ...weekdayOnlyTank,
      id: 'aq-assigned',
      member_ids: ['stu-1', 'duty-1'],
    };

    // Duty view access
    expect(canAccessDutyView(dutyUser)).toBe(true);
    expect(canAccessDutyView(teacherUser)).toBe(true);
    expect(canAccessDutyView(adminUser)).toBe(true);
    expect(canAccessDutyView(studentUser)).toBe(false);

    // Weekday-only unassigned tank -> duty blocked
    expect(canViewAquarium(dutyUser, weekdayOnlyTank, restrictedSettings)).toBe(false);
    expect(canLogCare(dutyUser, weekdayOnlyTank)).toBe(false);
    expect(canReportIssue(dutyUser, weekdayOnlyTank)).toBe(false);

    // Friday/Saturday or Holiday active tanks -> duty can view, log care, report issues
    for (const tank of [fridayTank, holidayTank, dutyAssignedWeekdayTank]) {
      expect(canViewAquarium(dutyUser, tank, restrictedSettings)).toBe(true);
      expect(canLogCare(dutyUser, tank)).toBe(true);
      expect(canReportIssue(dutyUser, tank)).toBe(true);
    }

    // Closed holiday tank -> duty cannot log care or report issues
    expect(canLogCare(dutyUser, closedHolidayTank)).toBe(false);
    expect(canReportIssue(dutyUser, closedHolidayTank)).toBe(false);

    // Elevated teacher/admin powers strictly blocked for duty on weekend/holiday tanks
    expect(canEditAquarium(dutyUser, holidayTank, restrictedSettings)).toBe(false);
    expect(canEditFeedingPlan(dutyUser, holidayTank)).toBe(false);
    expect(canCloseAquarium(dutyUser, holidayTank)).toBe(false);
    expect(canManageIssues(dutyUser)).toBe(false);
    expect(canAccessDailyTracking(dutyUser)).toBe(false);
    expect(canAccessAdminPortal(dutyUser)).toBe(false);
  });

  it('resolves initial and upgraded roles for preapproved_duty without overriding admins or teachers', () => {
    const settings = {
      preapproved_admins: ['mevohaki@gmail.com', 'admin2@school.il'],
      preapproved_teachers: ['teacher@school.il'],
      preapproved_duty: ['duty@school.il', 'teacher@school.il'],
    };

    expect(resolveInitialUserRole('duty@school.il', settings)).toBe('duty');
    expect(resolveInitialUserRole('DUTY@SCHOOL.IL', settings)).toBe('duty');
    expect(resolveInitialUserRole('teacher@school.il', settings)).toBe('teacher');
    expect(resolveInitialUserRole('admin2@school.il', settings)).toBe('admin');
    expect(resolveInitialUserRole('student@school.il', settings)).toBe('student');

    // Upgrades: student -> duty, duty -> teacher, duty -> admin, teacher never demoted to duty
    expect(resolveEffectiveUpgradeRole('student', 'duty@school.il', settings)).toBe('duty');
    expect(resolveEffectiveUpgradeRole('duty', 'teacher@school.il', settings)).toBe('teacher');
    expect(resolveEffectiveUpgradeRole('duty', 'admin2@school.il', settings)).toBe('admin');
    expect(resolveEffectiveUpgradeRole('teacher', 'duty@school.il', settings)).toBe('teacher');
    expect(resolveEffectiveUpgradeRole('admin', 'duty@school.il', settings)).toBe('admin');
  });
});

describe('Graduation Year (שנת סיום לימודים 2027-2032)', () => {
  it('defines GRADUATION_YEARS 2027..2032 and validates strictly integers in range', () => {
    expect(GRADUATION_YEARS).toEqual([2027, 2028, 2029, 2030, 2031, 2032]);

    for (const year of [2027, 2028, 2029, 2030, 2031, 2032]) {
      expect(isValidGraduationYear(year)).toBe(true);
      expect(normalizeGraduationYear(year)).toBe(year);
    }

    expect(normalizeGraduationYear(null)).toBeNull();
    expect(normalizeGraduationYear(undefined)).toBeNull();

    // Reject out-of-range, non-integers, strings, null, undefined, booleans
    for (const invalid of [2026, 2033, 2027.5, NaN, Infinity, '2027', null, undefined, true, {}]) {
      expect(isValidGraduationYear(invalid)).toBe(false);
    }

    expect(() => normalizeGraduationYear(2026)).toThrow(GRADUATION_YEAR_ERROR_HE);
    expect(() => normalizeGraduationYear(2033)).toThrow(GRADUATION_YEAR_ERROR_HE);
    expect(() => normalizeGraduationYear(2028.5)).toThrow(GRADUATION_YEAR_ERROR_HE);
  });
});

describe('Square aquarium photo crop, multi-feeding slots, quick-log RBAC, and multi-feeding compliance', () => {
  it('computes centered 1:1 square crop rects for landscape, portrait, and square images', () => {
    expect(computeSquareCropRect(1600, 900)).toEqual({ sx: 350, sy: 0, size: 900 });
    expect(computeSquareCropRect(900, 1600)).toEqual({ sx: 0, sy: 350, size: 900 });
    expect(computeSquareCropRect(640, 640)).toEqual({ sx: 0, sy: 0, size: 640 });
    expect(computeSquareCropRect(0, 640)).toEqual({ sx: 0, sy: 0, size: 0 });
  });

  it('builds deterministic daily care log slot doc IDs and clamps daily_feedings_count to 1..5', () => {
    expect(MAX_DAILY_FEEDINGS).toBe(5);
    expect(DAILY_FEEDINGS_OPTIONS).toEqual([1, 2, 3, 4, 5]);

    expect(buildDailyCareLogSlotDocId('aq-1', '2026-12-06', 1)).toBe('aq-1__2026-12-06');
    expect(buildDailyCareLogSlotDocId('aq-1', '2026-12-06', 0)).toBe('aq-1__2026-12-06');
    expect(buildDailyCareLogSlotDocId('aq-1', '2026-12-06', 2)).toBe('aq-1__2026-12-06__2');
    expect(buildDailyCareLogSlotDocId('aq-1', '2026-12-06', 5)).toBe('aq-1__2026-12-06__5');

    expect(getAquariumDailyFeedingsCount({})).toBe(1);
    expect(getAquariumDailyFeedingsCount({ daily_feedings_count: 3 })).toBe(3);
    expect(getAquariumDailyFeedingsCount({ daily_feedings_count: 9 })).toBe(5);
    expect(getAquariumDailyFeedingsCount({ daily_feedings_count: 0 })).toBe(1);
  });

  it('restricts daily_feedings_count editing to Admin and quick-log without QR to Admin/Teacher/Duty', () => {
    const admin: User = {
      uid: 'adm-1',
      display_name: 'מנהל',
      email: 'mevohaki@gmail.com',
      role: 'admin',
      is_active: true,
      created_at: null,
    };
    const teacher: User = {
      uid: 'tch-1',
      display_name: 'מורה',
      email: 'teacher@school.il',
      role: 'teacher',
      is_active: true,
      created_at: null,
    };
    const duty: User = {
      uid: 'duty-1',
      display_name: 'תורן',
      email: 'duty@school.il',
      role: 'duty',
      is_active: true,
      created_at: null,
    };
    const student: User = {
      uid: 'stu-1',
      display_name: 'תלמיד',
      email: 'student@school.il',
      role: 'student',
      is_active: true,
      created_at: null,
    };

    const holidayTank: Aquarium = {
      id: 'aq-hol',
      code_or_name: 'אקווריום חגים',
      description: '',
      purpose: 'ניסוי',
      contents: '',
      lead_student_id: 'stu-1',
      member_ids: ['stu-1'],
      schedule_days: [0, 5],
      needs_holiday_care: true,
      action_type: 'האכלה',
      status: 'active',
      created_at: null,
      closed_at: null,
    };
    const weekdayTank: Aquarium = {
      ...holidayTank,
      id: 'aq-wkday',
      schedule_days: [0, 2],
      needs_holiday_care: false,
    };
    const closedTank: Aquarium = { ...holidayTank, status: 'closed' };

    expect(canEditDailyFeedingsCount(admin)).toBe(true);
    expect(canEditDailyFeedingsCount(teacher)).toBe(false);
    expect(canEditDailyFeedingsCount(duty)).toBe(false);
    expect(canEditDailyFeedingsCount(student)).toBe(false);
    expect(canEditDailyFeedingsCount(null)).toBe(false);

    expect(canQuickLogCareWithoutQr(admin, weekdayTank)).toBe(true);
    expect(canQuickLogCareWithoutQr(teacher, weekdayTank)).toBe(true);
    expect(canQuickLogCareWithoutQr(duty, holidayTank)).toBe(true);
    expect(canQuickLogCareWithoutQr(duty, weekdayTank)).toBe(false);
    expect(canQuickLogCareWithoutQr(student, holidayTank)).toBe(false);
    expect(canQuickLogCareWithoutQr(admin, closedTank)).toBe(false);
  });

  it('requires all daily_feedings_count logs for a scheduled day to count as completed in buildComplianceReport', () => {
    const stu: User = {
      uid: 'stu-1',
      display_name: 'דנה כהן',
      email: 'dana@school.il',
      role: 'student',
      is_active: true,
      created_at: null,
    };
    // 7-day window ending 2026-12-06 (Sun): scheduled on Tue(12-01) and Sun(12-06) -> 2 scheduled days, 2 feedings/day
    const twiceDailyTank: Aquarium = {
      id: 'aq-2x',
      code_or_name: 'אקווריום האכלה כפולה',
      location: 'חדר אצות',
      description: '',
      purpose: 'ניסוי',
      contents: '',
      lead_student_id: 'stu-1',
      member_ids: ['stu-1'],
      schedule_days: [0, 2],
      action_type: 'האכלה',
      daily_feedings_count: 2,
      status: 'active',
      created_at: { toDate: () => new Date('2026-11-01T08:00:00Z') } as unknown as Aquarium['created_at'],
      closed_at: null,
    };

    const careLogs: CareLog[] = [
      // Tue 12-01: ONLY 1 of 2 feedings -> counts as MISSED / incomplete!
      {
        id: 'aq-2x__2026-12-01',
        aquarium_id: 'aq-2x',
        user_id: 'stu-1',
        user_display_name: 'דנה כהן',
        action_type: 'האכלה',
        date_key: '2026-12-01',
        performed_at: null,
        note: null,
        updated_by_admin_id: null,
      },
      // Sun 12-06: BOTH 2 of 2 feedings -> counts as COMPLETED!
      {
        id: 'aq-2x__2026-12-06',
        aquarium_id: 'aq-2x',
        user_id: 'stu-1',
        user_display_name: 'דנה כהן',
        action_type: 'האכלה',
        date_key: '2026-12-06',
        performed_at: null,
        note: null,
        updated_by_admin_id: null,
      },
      {
        id: 'aq-2x__2026-12-06__2',
        aquarium_id: 'aq-2x',
        user_id: 'stu-1',
        user_display_name: 'דנה כהן',
        action_type: 'האכלה',
        date_key: '2026-12-06',
        performed_at: null,
        note: null,
        updated_by_admin_id: null,
      },
    ];

    const report = buildComplianceReport({
      aquariums: [twiceDailyTank],
      careLogs,
      issues: [],
      users: [stu],
      windowDays: 7,
      endDateKey: '2026-12-06',
    });

    expect(report.rows[0].scheduledDaysCount).toBe(2);
    expect(report.rows[0].completedDaysCount).toBe(1);
    expect(report.rows[0].missedDaysCount).toBe(1);
    expect(report.rows[0].completionRate).toBe(50);
  });
});

describe('Supervising Teachers (מורים מלווים — normalizeTeacherIds)', () => {
  it('trims, deduplicates, drops empty/oversized UIDs, and rejects > 10 teachers in Hebrew', () => {
    expect(MAX_AQUARIUM_TEACHERS).toBe(10);
    expect(normalizeTeacherIds(undefined)).toEqual([]);
    expect(normalizeTeacherIds(null)).toEqual([]);
    expect(normalizeTeacherIds(['  tch-1 ', '', 'tch-2', 'tch-1', 'x'.repeat(129)])).toEqual([
      'tch-1',
      'tch-2',
    ]);

    const ten = Array.from({ length: 10 }, (_, i) => `tch-${i + 1}`);
    expect(normalizeTeacherIds(ten)).toHaveLength(10);

    const eleven = [...ten, 'tch-11'];
    expect(() => normalizeTeacherIds(eleven)).toThrow(/עד 10 מורים מלווים/);
  });
});

describe('Temperature Range Evaluation & Formatting (tempRange.ts)', () => {
  it('evaluates low, high, exact boundary, single-bound, and missing values accurately', () => {
    const tank = { temp_min_c: 24, temp_max_c: 26.5 };

    expect(evaluateTemperatureRange(25, tank)).toEqual({
      outOfRange: false,
      direction: null,
      min: 24,
      max: 26.5,
    });
    // Exact boundaries are in-range
    expect(evaluateTemperatureRange(24, tank).outOfRange).toBe(false);
    expect(evaluateTemperatureRange(26.5, tank).outOfRange).toBe(false);

    // Out-of-range low & high
    expect(evaluateTemperatureRange(23.9, tank)).toEqual({
      outOfRange: true,
      direction: 'low',
      min: 24,
      max: 26.5,
    });
    expect(evaluateTemperatureRange(26.6, tank)).toEqual({
      outOfRange: true,
      direction: 'high',
      min: 24,
      max: 26.5,
    });

    // Single-sided bounds
    expect(evaluateTemperatureRange(21.5, { temp_min_c: 22, temp_max_c: null })).toEqual({
      outOfRange: true,
      direction: 'low',
      min: 22,
      max: null,
    });
    expect(evaluateTemperatureRange(29, { temp_min_c: null, temp_max_c: 28 })).toEqual({
      outOfRange: true,
      direction: 'high',
      min: null,
      max: 28,
    });

    // Missing measured value or no configured range never falsely alerts
    expect(evaluateTemperatureRange(null, tank)).toEqual({
      outOfRange: false,
      direction: null,
      min: 24,
      max: 26.5,
    });
    expect(evaluateTemperatureRange(undefined, tank).outOfRange).toBe(false);
    expect(evaluateTemperatureRange(Number.NaN, tank).outOfRange).toBe(false);
    expect(evaluateTemperatureRange(35, { temp_min_c: null, temp_max_c: null })).toEqual({
      outOfRange: false,
      direction: null,
      min: null,
      max: null,
    });
  });

  it('formats concise Hebrew temperature range labels for both, min-only, max-only, and empty bounds', () => {
    expect(formatTempRangeLabel(24, 26)).toBe('24°C–26°C');
    expect(formatTempRangeLabel(24.5, 26.2)).toBe('24.5°C–26.2°C');
    expect(formatTempRangeLabel(22, null)).toBe('מינימום 22°C');
    expect(formatTempRangeLabel(null, 28)).toBe('מקסימום 28°C');
    expect(formatTempRangeLabel(null, null)).toBe('');
    expect(formatTempRangeLabel(undefined, undefined)).toBe('');
  });
});

describe('WhatsApp Quick-Share Malfunction Link (whatsappShare.ts)', () => {
  it('builds a valid https://wa.me/?text=... URL with Hebrew urgent malfunction details', () => {
    const url = buildIssueWhatsAppUrl({
      aquariumName: 'אקווריום אלמוגים 3',
      location: 'אולם טרופי',
      description: 'המשאבה הפסיקה לעבוד',
      reportedByName: 'דנה כהן',
      aquariumUrl: 'https://lieluziahu.github.io/aquarium_app/#/aquariums/aq-3',
    });

    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    const decoded = decodeURIComponent(url.slice('https://wa.me/?text='.length));
    expect(decoded).toContain('המגמה לחקלאות ימית');
    expect(decoded).toContain('אקווריום: אקווריום אלמוגים 3');
    expect(decoded).toContain('מיקום: אולם טרופי');
    expect(decoded).toContain('פירוט התקלה: המשאבה הפסיקה לעבוד');
    expect(decoded).toContain('דווח ע״י: דנה כהן');
    expect(decoded).toContain(
      'קישור לאקווריום: https://lieluziahu.github.io/aquarium_app/#/aquariums/aq-3'
    );

    // Optional fields omitted cleanly without blank label rows
    const minimalUrl = buildIssueWhatsAppUrl({
      aquariumName: 'מיכל 1',
      description: 'נזילה קלה',
    });
    const minimalDecoded = decodeURIComponent(
      minimalUrl.slice('https://wa.me/?text='.length)
    );
    expect(minimalDecoded).toContain('אקווריום: מיכל 1');
    expect(minimalDecoded).toContain('פירוט התקלה: נזילה קלה');
    expect(minimalDecoded).not.toContain('מיקום:');
    expect(minimalDecoded).not.toContain('דווח ע״י:');
    expect(minimalDecoded).not.toContain('קישור לאקווריום:');
  });
});

describe('Daily Cleaning Confirmation Helpers (buildDailyCleaningLogDocId & isCleaningCareLog)', () => {
  it('generates deterministic __clean doc IDs and separates cleaning logs from feeding logs in compliance reports', () => {
    expect(CLEANING_ACTION_TYPE).toBe('ניקוי');
    expect(buildDailyCleaningLogDocId('aq-7', '2026-12-08')).toBe(
      'aq-7__2026-12-08__clean'
    );

    expect(
      isCleaningCareLog({ id: 'aq-7__2026-12-08__clean', action_type: 'ניקוי' })
    ).toBe(true);
    expect(
      isCleaningCareLog({ id: 'aq-7__2026-12-08__clean', action_type: 'האכלה' })
    ).toBe(true);
    expect(
      isCleaningCareLog({ id: 'custom-id', action_type: CLEANING_ACTION_TYPE })
    ).toBe(true);
    expect(
      isCleaningCareLog({ id: 'aq-7__2026-12-08', action_type: 'האכלה' })
    ).toBe(false);
    expect(
      isCleaningCareLog({ id: 'aq-7__2026-12-08__2', action_type: 'האכלה' })
    ).toBe(false);

    // Compliance report must ignore cleaning logs so cleaning never falsely satisfies daily feeding
    const stu: User = {
      uid: 'stu-clean',
      email: 'stu@test.il',
      display_name: 'רועי אברהם',
      role: 'student',
      is_active: true,
      created_at: null,
    };
    const tank: Aquarium = {
      id: 'aq-clean-test',
      code_or_name: 'מיכל ניקוי',
      description: '',
      purpose: 'תצוגה',
      contents: '',
      lead_student_id: 'stu-clean',
      member_ids: ['stu-clean'],
      schedule_days: [2], // Tuesday (2026-12-08)
      cleaning_days: [2],
      action_type: 'האכלה',
      daily_feedings_count: 1,
      status: 'active',
      created_at: null,
      closed_at: null,
    };
    const onlyCleaningLogs: CareLog[] = [
      {
        id: 'aq-clean-test__2026-12-08__clean',
        aquarium_id: 'aq-clean-test',
        user_id: 'stu-clean',
        user_display_name: 'רועי אברהם',
        action_type: CLEANING_ACTION_TYPE,
        date_key: '2026-12-08',
        performed_at: null,
        note: null,
        updated_by_admin_id: null,
      },
    ];

    const report = buildComplianceReport({
      aquariums: [tank],
      careLogs: onlyCleaningLogs,
      issues: [],
      users: [stu],
      windowDays: 7,
      endDateKey: '2026-12-08',
    });

    expect(report.rows[0].scheduledDaysCount).toBe(1);
    expect(report.rows[0].completedDaysCount).toBe(0);
    expect(report.rows[0].missedDaysCount).toBe(1);
  });
});
