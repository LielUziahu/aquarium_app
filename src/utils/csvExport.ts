import {
  formatIsraelDateTime,
  getIsraelDateKey,
  HEBREW_DAYS,
  toJsDate,
  type DateInput,
} from './israelTime';
import {
  AQUARIUM_STATUS_LABELS_HE,
  ISSUE_STATUS_LABELS_HE,
  type AquariumStatus,
  type IssueStatus,
} from '../types/models';
import type {
  AquariumComplianceRow,
  ComplianceWindowDays,
} from './complianceReport';

export const UTF8_BOM = '\uFEFF';

export type TimestampLike = DateInput;

export interface CsvUserRef {
  uid: string;
  display_name: string;
  email?: string;
}

export interface CsvAquariumRef {
  id: string;
  code_or_name: string;
  location?: string;
  description?: string;
  purpose?: string;
  contents?: string;
  lead_student_id?: string;
  member_ids?: string[];
  teacher_ids?: string[];
  schedule_days?: number[];
  needs_holiday_care?: boolean;
  requires_temp_check?: boolean;
  temp_min_c?: number | null;
  temp_max_c?: number | null;
  daily_feedings_count?: number;
  action_type?: string;
  feeding_plan?: readonly { food: string; amount: string }[];
  status?: AquariumStatus | string;
  created_at?: DateInput;
  closed_at?: DateInput;
}

export interface CsvCareLogRef {
  id: string;
  aquarium_id: string;
  user_id?: string;
  user_display_name?: string;
  action_type: string;
  date_key: string;
  performed_at?: DateInput;
  temperature_c?: number | null;
  note?: string | null;
  updated_by_admin_id?: string | null;
}

export interface CsvIssueReportRef {
  id: string;
  aquarium_id: string;
  reported_by_user_id?: string;
  reported_by_name?: string;
  description: string;
  photo_data_url?: string | null;
  reported_at?: DateInput;
  status: IssueStatus | string;
  resolved_by_user_id?: string | null;
  resolved_at?: DateInput;
  resolution_note?: string | null;
}

/**
 * Formats a timestamp in Israel Time (Asia/Jerusalem) as DD/MM/YYYY HH:mm.
 */
export function formatCsvIsraelDateTime(value: DateInput): string {
  return formatIsraelDateTime(value);
}

/**
 * Extracts a YYYY-MM-DD date key in Israel Time (Asia/Jerusalem) from a timestamp.
 */
export function extractIsraelDateKey(value: DateInput): string {
  const date = toJsDate(value);
  return date ? getIsraelDateKey(date) : '';
}

/**
 * RFC-4180 compliant cell escaper.
 * Wraps values containing commas, quotes, CR, or LF in double quotes and escapes internal quotes.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Converts a single row of values into an RFC-4180 CSV line.
 */
export function toCsvRow(values: readonly unknown[]): string {
  return values.map(escapeCsvCell).join(',');
}

/**
 * Builds a complete UTF-8 BOM-prefixed RFC-4180 CSV document.
 */
export function buildCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): string {
  const lines = [toCsvRow(headers), ...rows.map((row) => toCsvRow(row))];
  return `${UTF8_BOM}${lines.join('\r\n')}`;
}

/**
 * Filters records by inclusive YYYY-MM-DD Israel date bounds.
 */
export function filterByDateRange<T>(
  items: readonly T[],
  getDateKey: (item: T) => string,
  fromDate?: string,
  toDate?: string
): T[] {
  const normalizedFrom = fromDate?.trim() || '';
  const normalizedTo = toDate?.trim() || '';

  return items.filter((item) => {
    const key = getDateKey(item);
    if (!key) {
      return !normalizedFrom && !normalizedTo;
    }
    if (normalizedFrom && key < normalizedFrom) {
      return false;
    }
    if (normalizedTo && key > normalizedTo) {
      return false;
    }
    return true;
  });
}

function getAquariumStatusHebrew(status?: string): string {
  if (status === 'closed') return AQUARIUM_STATUS_LABELS_HE.closed;
  return AQUARIUM_STATUS_LABELS_HE.active;
}

function getIssueStatusHebrew(status?: string): string {
  switch (status) {
    case 'open':
      return ISSUE_STATUS_LABELS_HE.open;
    case 'in_progress':
      return ISSUE_STATUS_LABELS_HE.in_progress;
    case 'resolved':
      return ISSUE_STATUS_LABELS_HE.resolved;
    default:
      return ISSUE_STATUS_LABELS_HE.open;
  }
}

function formatScheduleDaysFullHebrew(days?: number[]): string {
  if (!days || days.length === 0) return '';
  return Array.from(
    new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  )
    .sort((a, b) => a - b)
    .map((d) => HEBREW_DAYS[d])
    .join(', ');
}

function resolveUserName(
  uid: string | null | undefined,
  usersById?: Record<string, CsvUserRef>
): string {
  if (!uid) return '';
  return usersById?.[uid]?.display_name || uid;
}

function resolveAquariumName(
  aquariumId: string,
  aquariumsById?: Record<string, CsvAquariumRef>
): string {
  return aquariumsById?.[aquariumId]?.code_or_name || aquariumId;
}

function formatFeedingPlanCsv(
  items?: readonly { food: string; amount: string }[]
): string {
  if (!items || items.length === 0) return '';
  return items
    .map((item) => {
      const food = item.food?.trim() ?? '';
      const amount = item.amount?.trim() ?? '';
      if (!food && !amount) return '';
      if (food && amount) return `${food} (${amount})`;
      return food || amount;
    })
    .filter(Boolean)
    .join('; ');
}

/**
 * Generates a UTF-8 BOM Hebrew CSV string for Aquariums.
 */
export function buildAquariumsCsv(
  aquariums: readonly CsvAquariumRef[],
  usersById?: Record<string, CsvUserRef>
): string {
  const headers = [
    'מזהה',
    'שם / קוד אקווריום',
    'מיקום / חממה',
    'ייעוד',
    'תיאור קצר',
    'תכולה',
    'תלמיד אחראי',
    'חברי קבוצה',
    'מורים מלווים',
    'ימי טיפול',
    'תדירות שבועית',
    'האכלה בחגים',
    'סוג פעולה נדרשת',
    'האכלות ביום',
    'תפריט האכלה',
    'סטטוס',
    'תאריך יצירה',
    'תאריך סגירה',
    'טמפרטורה מינימלית (°C)',
    'טמפרטורה מקסימלית (°C)',
  ];

  const rows = aquariums.map((aq) => {
    const memberNames = (aq.member_ids ?? [])
      .map((uid) => resolveUserName(uid, usersById))
      .filter(Boolean)
      .join(', ');

    const teacherNames = (aq.teacher_ids ?? [])
      .map((uid) => resolveUserName(uid, usersById))
      .filter(Boolean)
      .join(', ');

    return [
      aq.id,
      aq.code_or_name,
      aq.location ?? '',
      aq.purpose ?? '',
      aq.description ?? '',
      aq.contents ?? '',
      resolveUserName(aq.lead_student_id, usersById),
      memberNames,
      teacherNames,
      formatScheduleDaysFullHebrew(aq.schedule_days),
      aq.schedule_days?.length ?? 0,
      aq.needs_holiday_care ? 'כן' : 'לא',
      aq.action_type ?? '',
      aq.daily_feedings_count &&
      Number.isInteger(aq.daily_feedings_count) &&
      aq.daily_feedings_count >= 1
        ? aq.daily_feedings_count
        : 1,
      formatFeedingPlanCsv(aq.feeding_plan),
      getAquariumStatusHebrew(aq.status),
      formatCsvIsraelDateTime(aq.created_at),
      formatCsvIsraelDateTime(aq.closed_at),
      typeof aq.temp_min_c === 'number' && Number.isFinite(aq.temp_min_c)
        ? aq.temp_min_c
        : '',
      typeof aq.temp_max_c === 'number' && Number.isFinite(aq.temp_max_c)
        ? aq.temp_max_c
        : '',
    ];
  });

  return buildCsvDocument(headers, rows);
}

/**
 * Generates a UTF-8 BOM Hebrew CSV string for Daily Care Logs.
 */
export function buildCareLogsCsv(
  careLogs: readonly CsvCareLogRef[],
  aquariumsById?: Record<string, CsvAquariumRef>,
  usersById?: Record<string, CsvUserRef>
): string {
  const headers = [
    'מזהה רשומה',
    'תאריך (ישראל)',
    'שם אקווריום',
    'סוג פעולה',
    'בוצע על ידי',
    'תאריך ושעת ביצוע',
    'הערה',
    'עודכן על ידי מנהל',
  ];

  const rows = careLogs.map((log) => [
    log.id,
    log.date_key,
    resolveAquariumName(log.aquarium_id, aquariumsById),
    log.action_type,
    log.user_display_name || resolveUserName(log.user_id, usersById),
    formatCsvIsraelDateTime(log.performed_at),
    log.note ?? '',
    log.updated_by_admin_id
      ? resolveUserName(log.updated_by_admin_id, usersById)
      : '',
  ]);

  return buildCsvDocument(headers, rows);
}

/**
 * Generates a UTF-8 BOM Hebrew CSV string strictly for recorded temperature measurements (°C)
 * to support temperature tracking in Excel / Google Sheets.
 */
export function buildTemperatureLogsCsv(
  careLogs: readonly CsvCareLogRef[],
  aquariumsById?: Record<string, CsvAquariumRef>,
  usersById?: Record<string, CsvUserRef>
): string {
  const headers = [
    'תאריך (ישראל)',
    'תאריך ושעת מדידה',
    'שם אקווריום',
    'מיקום / חממה',
    'טמפרטורה (°C)',
    'נמדד על ידי',
    'הערה',
  ];

  const rows = careLogs
    .filter(
      (log) =>
        typeof log.temperature_c === 'number' &&
        Number.isFinite(log.temperature_c)
    )
    .map((log) => {
      const aq = aquariumsById?.[log.aquarium_id];
      return [
        log.date_key,
        formatCsvIsraelDateTime(log.performed_at),
        resolveAquariumName(log.aquarium_id, aquariumsById),
        aq?.location?.trim() ?? '',
        log.temperature_c,
        log.user_display_name || resolveUserName(log.user_id, usersById),
        log.note ?? '',
      ];
    });

  return buildCsvDocument(headers, rows);
}

/**
 * Generates a UTF-8 BOM Hebrew CSV string for Malfunction / Issue Reports.
 */
export function buildIssueReportsCsv(
  issues: readonly CsvIssueReportRef[],
  aquariumsById?: Record<string, CsvAquariumRef>,
  usersById?: Record<string, CsvUserRef>
): string {
  const headers = [
    'מזהה תקלה',
    'שם אקווריום',
    'תיאור תקלה',
    'צילום מצורף',
    'סטטוס',
    'דווח על ידי',
    'תאריך ושעת דיווח',
    'טופל על ידי',
    'תאריך ושעת פתרון',
    'הערת פתרון',
  ];

  const rows = issues.map((issue) => [
    issue.id,
    resolveAquariumName(issue.aquarium_id, aquariumsById),
    issue.description,
    issue.photo_data_url ? 'כן' : 'לא',
    getIssueStatusHebrew(issue.status),
    issue.reported_by_name || resolveUserName(issue.reported_by_user_id, usersById),
    formatCsvIsraelDateTime(issue.reported_at),
    issue.resolved_by_user_id
      ? resolveUserName(issue.resolved_by_user_id, usersById)
      : '',
    formatCsvIsraelDateTime(issue.resolved_at),
    issue.resolution_note ?? '',
  ]);

  return buildCsvDocument(headers, rows);
}

/**
 * Generates a UTF-8 BOM Hebrew CSV string for Weekly (7-day) or Monthly (30-day) Compliance Reports.
 */
export function buildComplianceCsv(
  rows: readonly AquariumComplianceRow[],
  windowDays: ComplianceWindowDays = 7
): string {
  void windowDays;
  const headers = [
    'אקווריום',
    'מיקום / חממה',
    'תלמיד אחראי',
    'חברי קבוצה',
    'ימים מתוכננים',
    'בוצעו',
    'הוחמצו',
    'אחוז עמידה (%)',
    'רצף אי-ביצוע',
    'תקלות פתוחות',
  ];

  const dataRows = rows.map((row) => [
    row.codeOrName,
    row.location || '',
    row.leadName,
    row.memberNames.join(', '),
    row.scheduledDaysCount,
    row.completedDaysCount,
    row.missedDaysCount,
    row.completionRate !== null ? row.completionRate : '',
    row.currentMissedStreak,
    row.openIssuesCount,
  ]);

  return buildCsvDocument(headers, dataRows);
}

/**
 * Triggers a browser download of a UTF-8 BOM CSV file.
 */
export function downloadCsv(filename: string, csvContent: string): void {
  const safeFilename = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  const contentWithBom = csvContent.startsWith(UTF8_BOM)
    ? csvContent
    : `${UTF8_BOM}${csvContent}`;

  const blob = new Blob([contentWithBom], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', safeFilename);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
