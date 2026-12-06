import { describe, expect, it } from 'vitest';
import {
  HEBREW_DAYS,
  HEBREW_DAYS_SHORT,
  ISRAEL_TZ,
  formatIsraelDate,
  formatIsraelDateTime,
  formatIsraelDateWithDay,
  formatIsraelShortDate,
  formatIsraelTime,
  formatScheduleDaysHebrew,
  formatWeeklyFrequencyHebrew,
  getIsraelDateKey,
  getIsraelDayOfWeek,
  isScheduledForDate,
  shiftIsraelDateKey,
  toJsDate,
  toMillis,
} from '../src/utils/israelTime';

describe('israelTime (Asia/Jerusalem timezone accuracy)', () => {
  it('uses Asia/Jerusalem timezone and defines Hebrew weekday labels Sunday..Saturday', () => {
    expect(ISRAEL_TZ).toBe('Asia/Jerusalem');
    expect(HEBREW_DAYS).toEqual([
      'ראשון',
      'שני',
      'שלישי',
      'רביעי',
      'חמישי',
      'שישי',
      'שבת',
    ]);
    expect(HEBREW_DAYS_SHORT).toEqual(['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']);
  });

  it('handles UTC midnight boundary in winter (Israel Standard Time UTC+2)', () => {
    // 2026-12-06 21:59:59 UTC = 2026-12-06 23:59:59 IST (still Sunday Dec 6 in Israel)
    const beforeIsraelMidnight = new Date('2026-12-06T21:59:59Z');
    expect(getIsraelDateKey(beforeIsraelMidnight)).toBe('2026-12-06');
    expect(getIsraelDayOfWeek(beforeIsraelMidnight)).toBe(0); // Sunday
    expect(formatIsraelTime(beforeIsraelMidnight)).toBe('23:59');

    // 2026-12-06 22:00:00 UTC = 2026-12-07 00:00:00 IST (already Monday Dec 7 in Israel!)
    const atIsraelMidnight = new Date('2026-12-06T22:00:00Z');
    expect(getIsraelDateKey(atIsraelMidnight)).toBe('2026-12-07');
    expect(getIsraelDayOfWeek(atIsraelMidnight)).toBe(1); // Monday
    expect(formatIsraelTime(atIsraelMidnight)).toBe('00:00');
  });

  it('handles UTC midnight boundary in summer (Israel Daylight Time UTC+3)', () => {
    // 2026-07-15 20:59:59 UTC = 2026-07-15 23:59:59 IDT (still Wednesday Jul 15 in Israel)
    const beforeSummerMidnight = new Date('2026-07-15T20:59:59Z');
    expect(getIsraelDateKey(beforeSummerMidnight)).toBe('2026-07-15');
    expect(getIsraelDayOfWeek(beforeSummerMidnight)).toBe(3); // Wednesday
    expect(formatIsraelTime(beforeSummerMidnight)).toBe('23:59');

    // 2026-07-15 21:00:00 UTC = 2026-07-16 00:00:00 IDT (already Thursday Jul 16 in Israel!)
    const atSummerMidnight = new Date('2026-07-15T21:00:00Z');
    expect(getIsraelDateKey(atSummerMidnight)).toBe('2026-07-16');
    expect(getIsraelDayOfWeek(atSummerMidnight)).toBe(4); // Thursday
    expect(formatIsraelTime(atSummerMidnight)).toBe('00:00');
  });

  it('handles DST spring-forward and fall-back transitions cleanly', () => {
    // Israel DST 2026 starts Friday Mar 27 at 02:00 IST -> 03:00 IDT (00:00 UTC)
    const beforeSpringDst = new Date('2026-03-26T23:30:00Z'); // 01:30 IST on Mar 27
    expect(getIsraelDateKey(beforeSpringDst)).toBe('2026-03-27');
    expect(formatIsraelTime(beforeSpringDst)).toBe('01:30');

    const afterSpringDst = new Date('2026-03-27T00:30:00Z'); // 03:30 IDT on Mar 27
    expect(getIsraelDateKey(afterSpringDst)).toBe('2026-03-27');
    expect(formatIsraelTime(afterSpringDst)).toBe('03:30');

    // Israel DST 2026 ends Sunday Oct 25 at 02:00 IDT -> 01:00 IST (23:00 UTC Oct 24)
    const afterFallDst = new Date('2026-10-24T23:30:00Z'); // 01:30 IST on Oct 25
    expect(getIsraelDateKey(afterFallDst)).toBe('2026-10-25');
    expect(formatIsraelTime(afterFallDst)).toBe('01:30');
  });

  it('handles year rollover across Israel midnight accurately', () => {
    // 2026-12-31 22:05:00 UTC = 2027-01-01 00:05:00 IST
    const newYearIsrael = new Date('2026-12-31T22:05:00Z');
    expect(getIsraelDateKey(newYearIsrael)).toBe('2027-01-01');
    expect(getIsraelDayOfWeek(newYearIsrael)).toBe(5); // Friday
    expect(formatIsraelShortDate(newYearIsrael)).toBe('01/01/2027');
    expect(formatIsraelDateTime(newYearIsrael)).toBe('01/01/2027 00:05');
  });

  it('matches schedule days accurately by dateKey (0=Sun .. 6=Sat)', () => {
    // 2026-12-06 is Sunday (0), 2026-12-08 is Tuesday (2), 2026-12-12 is Saturday (6)
    expect(getIsraelDayOfWeek('2026-12-06')).toBe(0);
    expect(getIsraelDayOfWeek('2026-12-07')).toBe(1);
    expect(getIsraelDayOfWeek('2026-12-08')).toBe(2);
    expect(getIsraelDayOfWeek('2026-12-09')).toBe(3);
    expect(getIsraelDayOfWeek('2026-12-10')).toBe(4);
    expect(getIsraelDayOfWeek('2026-12-11')).toBe(5);
    expect(getIsraelDayOfWeek('2026-12-12')).toBe(6);

    expect(isScheduledForDate([0, 2, 4], '2026-12-06')).toBe(true);
    expect(isScheduledForDate([0, 2, 4], '2026-12-07')).toBe(false);
    expect(isScheduledForDate([0, 2, 4], '2026-12-08')).toBe(true);
    expect(isScheduledForDate([], '2026-12-06')).toBe(false);
  });

  it('shifts date keys cleanly across month and leap-year boundaries', () => {
    expect(shiftIsraelDateKey('2026-12-06', 1)).toBe('2026-12-07');
    expect(shiftIsraelDateKey('2026-12-06', -6)).toBe('2026-11-30');
    expect(shiftIsraelDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftIsraelDateKey('2024-02-28', 1)).toBe('2024-02-29');
    expect(shiftIsraelDateKey('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('formats Hebrew dates, weekdays, schedule summaries, and Firestore timestamp-like objects', () => {
    const tsLike = { toDate: () => new Date('2026-12-06T10:30:00Z') }; // 12:30 IST
    expect(formatIsraelTime(tsLike)).toBe('12:30');
    expect(formatIsraelDateTime(tsLike)).toBe('06/12/2026 12:30');
    expect(formatIsraelDate('2026-12-06')).toContain('2026');
    expect(formatIsraelDateWithDay('2026-12-06')).toMatch(/^יום ראשון,/);

    const secondsTs = { seconds: Math.floor(Date.UTC(2026, 11, 6, 10, 30, 0) / 1000) };
    expect(formatIsraelTime(secondsTs)).toBe('12:30');
    expect(toMillis(secondsTs)).toBe(Date.UTC(2026, 11, 6, 10, 30, 0));
    expect(toJsDate(null)).toBeNull();
    expect(toJsDate('')).toBeNull();
    expect(toJsDate('invalid-date')).toBeNull();

    expect(formatScheduleDaysHebrew([])).toBe('ללא ימים מתוכננים');
    expect(formatScheduleDaysHebrew([0, 1, 2, 3, 4, 5, 6])).toBe('כל ימות השבוע');
    expect(formatScheduleDaysHebrew([4, 0, 2, 0], true)).toBe('א׳, ג׳, ה׳');
    expect(formatScheduleDaysHebrew([0, 2], false)).toBe('ראשון, שלישי');

    expect(formatWeeklyFrequencyHebrew([])).toBe('ללא ימים מתוכננים');
    expect(formatWeeklyFrequencyHebrew([0])).toBe('פעם אחת בשבוע');
    expect(formatWeeklyFrequencyHebrew([0, 3])).toBe('פעמיים בשבוע');
    expect(formatWeeklyFrequencyHebrew([0, 2, 4])).toBe('3 פעמים בשבוע');
    expect(formatWeeklyFrequencyHebrew([0, 1, 2, 3, 4, 5, 6])).toBe(
      'כל יום (7 פעמים בשבוע)'
    );
  });
});
