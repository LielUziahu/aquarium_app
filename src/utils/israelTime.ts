export const ISRAEL_TZ = 'Asia/Jerusalem';

export const HEBREW_DAYS = [
  'ראשון',
  'שני',
  'שלישי',
  'רביעי',
  'חמישי',
  'שישי',
  'שבת',
] as const;

export const HEBREW_DAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'] as const;

export interface TimestampLike {
  toDate: () => Date;
}

export interface SecondsTimestampLike {
  seconds: number;
  nanoseconds?: number;
}

export type DateInput =
  | Date
  | TimestampLike
  | SecondsTimestampLike
  | number
  | string
  | null
  | undefined;

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isTimestampLike(val: unknown): val is TimestampLike {
  return (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as TimestampLike).toDate === 'function'
  );
}

function isSecondsTimestampLike(val: unknown): val is SecondsTimestampLike {
  return (
    typeof val === 'object' &&
    val !== null &&
    'seconds' in val &&
    typeof (val as SecondsTimestampLike).seconds === 'number'
  );
}

/**
 * Parses a 'YYYY-MM-DD' date key into a UTC noon Date so timezone conversions
 * to Asia/Jerusalem never cross midnight.
 */
function parseDateKeyToNoonUtc(dateKey: string): Date | null {
  const match = DATE_KEY_PATTERN.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const candidate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  return candidate;
}

/**
 * Converts a Firestore Timestamp, Date, epoch ms, or date string into a valid JS Date.
 */
export function toJsDate(val: DateInput): Date | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  if (isTimestampLike(val)) {
    const d = val.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (isSecondsTimestampLike(val)) {
    const ms = val.seconds * 1000 + Math.floor((val.nanoseconds ?? 0) / 1_000_000);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'number') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const noonFromKey = parseDateKeyToNoonUtc(trimmed);
    if (noonFromKey) return noonFromKey;
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Returns the date key ('YYYY-MM-DD') strictly in Israel Time (Asia/Jerusalem).
 */
export function getIsraelDateKey(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: ISRAEL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns the day of week (0 = Sunday .. 6 = Saturday) for the given Israel date_key or Date.
 */
export function getIsraelDayOfWeek(dateKeyOrDate?: string | Date): number {
  const dateKey =
    dateKeyOrDate instanceof Date
      ? getIsraelDateKey(dateKeyOrDate)
      : typeof dateKeyOrDate === 'string' && dateKeyOrDate.trim()
        ? dateKeyOrDate.trim()
        : getIsraelDateKey(new Date());

  const noonUtc = parseDateKeyToNoonUtc(dateKey);
  if (noonUtc) {
    return noonUtc.getUTCDay();
  }

  const parsed = toJsDate(dateKey);
  if (parsed) {
    const resolvedKey = getIsraelDateKey(parsed);
    const resolvedNoon = parseDateKeyToNoonUtc(resolvedKey);
    if (resolvedNoon) return resolvedNoon.getUTCDay();
  }

  return parseDateKeyToNoonUtc(getIsraelDateKey(new Date()))!.getUTCDay();
}

/**
 * Checks whether an aquarium's schedule_days includes the Israel day of week for dateKey (defaults to today).
 */
export function isScheduledForDate(scheduleDays: number[], dateKey?: string): boolean {
  if (!Array.isArray(scheduleDays) || scheduleDays.length === 0) return false;
  const dow = getIsraelDayOfWeek(dateKey);
  return scheduleDays.includes(dow);
}

/**
 * Shifts a 'YYYY-MM-DD' dateKey forward or backward by deltaDays.
 */
export function shiftIsraelDateKey(dateKey: string, deltaDays: number): string {
  const base = parseDateKeyToNoonUtc(dateKey) ?? parseDateKeyToNoonUtc(getIsraelDateKey())!;
  const shifted = new Date(base.getTime() + deltaDays * 24 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a timestamp/Date into HH:mm strictly in Israel Time (24-hour clock).
 */
export function formatIsraelTime(val: DateInput): string {
  const date = toJsDate(val);
  if (!date) return '';
  const formatter = new Intl.DateTimeFormat('he-IL', {
    timeZone: ISRAEL_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const hour = (parts.find((p) => p.type === 'hour')?.value ?? '00').replace(/^24$/, '00');
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour}:${minute}`;
}

/**
 * Formats a dateKey ('YYYY-MM-DD') or Date/Timestamp into Hebrew long date (e.g. '6 בדצמבר 2026').
 */
export function formatIsraelDate(val: DateInput): string {
  const date = toJsDate(val);
  if (!date) return '';
  return new Intl.DateTimeFormat('he-IL', {
    timeZone: ISRAEL_TZ,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * Formats a dateKey or Date/Timestamp into numeric DD/MM/YYYY in Israel Time (great for tables & CSV).
 */
export function formatIsraelShortDate(val: DateInput): string {
  const date = toJsDate(val);
  if (!date) return '';
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: ISRAEL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  return `${day}/${month}/${year}`;
}

/**
 * Formats a dateKey or Date into Hebrew weekday + date (e.g. 'יום ראשון, 6 בדצמבר 2026').
 */
export function formatIsraelDateWithDay(val: DateInput): string {
  const date = toJsDate(val);
  if (!date) return '';
  const dateKey =
    typeof val === 'string' && DATE_KEY_PATTERN.test(val.trim())
      ? val.trim()
      : getIsraelDateKey(date);
  const dayName = HEBREW_DAYS[getIsraelDayOfWeek(dateKey)];
  const formattedDate = formatIsraelDate(dateKey);
  return `יום ${dayName}, ${formattedDate}`;
}

/**
 * Formats a Date/Timestamp into Hebrew date + HH:mm in Israel Time (e.g. '06/12/2026 14:35').
 */
export function formatIsraelDateTime(val: DateInput): string {
  const date = toJsDate(val);
  if (!date) return '';
  const dateStr = formatIsraelShortDate(date);
  const timeStr = formatIsraelTime(date);
  return `${dateStr} ${timeStr}`;
}

/**
 * Formats an array of schedule days (0..6) into readable Hebrew labels.
 */
export function formatScheduleDaysHebrew(scheduleDays: number[], short = true): string {
  const normalized = Array.from(
    new Set(scheduleDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  ).sort((a, b) => a - b);

  if (normalized.length === 0) return 'ללא ימים מתוכננים';
  if (normalized.length === 7) return 'כל ימות השבוע';

  const labels = short ? HEBREW_DAYS_SHORT : HEBREW_DAYS;
  return normalized.map((day) => labels[day]).join(', ');
}

/**
 * Returns a natural Hebrew summary of weekly treatment frequency.
 */
export function formatWeeklyFrequencyHebrew(scheduleDays: number[]): string {
  const count = Array.from(
    new Set(scheduleDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  ).length;

  if (count === 0) return 'ללא ימים מתוכננים';
  if (count === 1) return 'פעם אחת בשבוע';
  if (count === 2) return 'פעמיים בשבוע';
  if (count === 7) return 'כל יום (7 פעמים בשבוע)';
  return `${count} פעמים בשבוע`;
}

/**
 * Returns millisecond epoch timestamp for consistent sorting of DateInput values.
 */
export function toMillis(val: DateInput): number {
  const date = toJsDate(val);
  return date ? date.getTime() : 0;
}
