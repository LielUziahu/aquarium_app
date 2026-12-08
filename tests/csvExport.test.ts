import { describe, expect, it } from 'vitest';
import {
  UTF8_BOM,
  buildAquariumsCsv,
  buildCareLogsCsv,
  buildComplianceCsv,
  buildCsvDocument,
  buildIssueReportsCsv,
  buildTemperatureLogsCsv,
  escapeCsvCell,
  extractIsraelDateKey,
  filterByDateRange,
  formatCsvIsraelDateTime,
  toCsvRow,
} from '../src/utils/csvExport';

describe('csvExport (UTF-8 BOM, Hebrew, RFC-4180 escaping, Israel time)', () => {
  it('prefixes generated CSV documents with UTF-8 BOM (\\uFEFF) and uses CRLF line endings', () => {
    const csv = buildCsvDocument(['שם', 'סטטוס'], [['אקווריום 1', 'פעיל']]);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('שם,סטטוס\r\nאקווריום 1,פעיל');
  });

  it('escapes commas, double quotes, CR, and LF strictly per RFC-4180', () => {
    expect(escapeCsvCell('האכלה רגילה')).toBe('האכלה רגילה');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
    expect(escapeCsvCell('אין אוויר, אין מים')).toBe('"אין אוויר, אין מים"');
    expect(escapeCsvCell('הערה "חשובה" מאוד')).toBe('"הערה ""חשובה"" מאוד"');
    expect(escapeCsvCell('שורה 1\nשורה 2')).toBe('"שורה 1\nשורה 2"');
    expect(escapeCsvCell('שורה 1\r\nשורה 2')).toBe('"שורה 1\r\nשורה 2"');
    expect(toCsvRow(['אקווריום א׳', 'ניסוי "דגים", אצות', 'פעיל'])).toBe(
      'אקווריום א׳,"ניסוי ""דגים"", אצות",פעיל'
    );
  });

  it('extracts Israel date keys and filters inclusively by date range', () => {
    // 2026-12-06 22:30 UTC -> 2026-12-07 00:30 IST
    const lateUtc = new Date('2026-12-06T22:30:00Z');
    expect(extractIsraelDateKey(lateUtc)).toBe('2026-12-07');
    expect(formatCsvIsraelDateTime(lateUtc)).toBe('07/12/2026 00:30');

    const records = [
      { id: '1', date_key: '2026-12-01' },
      { id: '2', date_key: '2026-12-06' },
      { id: '3', date_key: '2026-12-10' },
      { id: '4', date_key: '' },
    ];

    expect(
      filterByDateRange(records, (r) => r.date_key, '2026-12-02', '2026-12-08').map(
        (r) => r.id
      )
    ).toEqual(['2']);
    expect(
      filterByDateRange(records, (r) => r.date_key, '2026-12-06', '2026-12-10').map(
        (r) => r.id
      )
    ).toEqual(['2', '3']);
    // Empty bounds keep all records including those without a timestamp
    expect(filterByDateRange(records, (r) => r.date_key).map((r) => r.id)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
  });

  it('builds Aquariums CSV with Hebrew headers, escaped Hebrew fields, and resolved names', () => {
    const users = {
      u1: { uid: 'u1', display_name: 'דנה כהן' },
      u2: { uid: 'u2', display_name: 'יואב לוי' },
      t1: { uid: 't1', display_name: 'המורה נועה' },
    };
    const csv = buildAquariumsCsv(
      [
        {
          id: 'aq-1',
          code_or_name: 'אקווריום "אלמוגים"',
          location: 'חדר אקולוגיה (אקווריומים)',
          purpose: 'ניסוי',
          description: 'ניסוי מליחות, שלב א׳',
          contents: 'שושנונים\nואצות',
          lead_student_id: 'u1',
          member_ids: ['u1', 'u2'],
          teacher_ids: ['t1'],
          schedule_days: [0, 2, 4],
          needs_holiday_care: true,
          action_type: 'האכלה',
          daily_feedings_count: 2,
          feeding_plan: [
            { food: 'ארטמיה', amount: '2 גרם' },
            { food: 'כופתיות 2 מ״מ', amount: 'כפית' },
          ],
          status: 'active',
          created_at: new Date('2026-12-06T08:00:00Z'), // 10:00 IST
          closed_at: null,
        },
      ],
      users
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('שם / קוד אקווריום');
    expect(csv).toContain('מיקום / חממה');
    expect(csv).toContain('חדר אקולוגיה (אקווריומים)');
    expect(csv).toContain('"אקווריום ""אלמוגים"""');
    expect(csv).toContain('"ניסוי מליחות, שלב א׳"');
    expect(csv).toContain('"שושנונים\nואצות"');
    expect(csv).toContain('"דנה כהן, יואב לוי"');
    expect(csv).toContain('חברי קבוצה,מורים מלווים,ימי טיפול');
    expect(csv).toContain('"דנה כהן, יואב לוי",המורה נועה,"ראשון, שלישי, חמישי"');
    expect(csv).toContain('"ראשון, שלישי, חמישי"');
    expect(csv).toContain('האכלה בחגים');
    expect(csv).toContain('האכלות ביום');
    expect(csv).toContain(',3,כן,האכלה,2,');
    expect(csv).toContain('תפריט האכלה');
    expect(csv).toContain('ארטמיה (2 גרם); כופתיות 2 מ״מ (כפית)');
    expect(csv).toContain('פעיל');
    expect(csv).toContain('06/12/2026 10:00');
  });

  it('builds Care Logs CSV with Hebrew headers, notes, and admin edit attribution', () => {
    const aquariums = {
      'aq-1': { id: 'aq-1', code_or_name: 'אקווריום 1' },
    };
    const users = {
      'admin-1': { uid: 'admin-1', display_name: 'רפי המנהל' },
    };

    const csv = buildCareLogsCsv(
      [
        {
          id: 'aq-1__2026-12-06',
          aquarium_id: 'aq-1',
          user_id: 'u2',
          user_display_name: 'יואב לוי',
          action_type: 'האכלה',
          date_key: '2026-12-06',
          performed_at: new Date('2026-12-06T09:15:00Z'), // 11:15 IST
          note: 'אכלו היטב, טמפ׳ "תקינה"',
          updated_by_admin_id: 'admin-1',
        },
      ],
      aquariums,
      users
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('תאריך (ישראל)');
    expect(csv).toContain('עודכן על ידי מנהל');
    expect(csv).toContain('אקווריום 1');
    expect(csv).toContain('06/12/2026 11:15');
    expect(csv).toContain('"אכלו היטב, טמפ׳ ""תקינה"""');
    expect(csv).toContain('רפי המנהל');
  });

  it('builds Issue Reports CSV with Hebrew status labels and resolution metadata', () => {
    const aquariums = {
      'aq-2': { id: 'aq-2', code_or_name: 'אקווריום 2' },
    };
    const users = {
      'teacher-1': { uid: 'teacher-1', display_name: 'המורה נועה' },
    };

    const csv = buildIssueReportsCsv(
      [
        {
          id: 'iss-1',
          aquarium_id: 'aq-2',
          reported_by_user_id: 'u1',
          reported_by_name: 'דנה כהן',
          description: 'אין אוויר, צינור מנותק',
          photo_data_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          reported_at: new Date('2026-12-06T07:00:00Z'), // 09:00 IST
          status: 'resolved',
          resolved_by_user_id: 'teacher-1',
          resolved_at: new Date('2026-12-06T08:30:00Z'), // 10:30 IST
          resolution_note: 'חובר מחדש ונבדק',
        },
        {
          id: 'iss-2',
          aquarium_id: 'aq-2',
          reported_by_user_id: 'u1',
          reported_by_name: 'דנה כהן',
          description: 'מד חום תקול',
          photo_data_url: null,
          reported_at: new Date('2026-12-06T08:00:00Z'),
          status: 'open',
          resolved_by_user_id: null,
          resolved_at: null,
          resolution_note: null,
        },
      ],
      aquariums,
      users
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('תיאור תקלה');
    expect(csv).toContain('צילום מצורף');
    expect(csv).toContain('"אין אוויר, צינור מנותק",כן,טופלה');
    expect(csv).toContain('מד חום תקול,לא,פתוחה');
    expect(csv).toContain('המורה נועה');
    expect(csv).toContain('06/12/2026 09:00');
    expect(csv).toContain('06/12/2026 10:30');
    expect(csv).toContain('חובר מחדש ונבדק');
  });

  it('builds Compliance Report CSV (7/30-day) with UTF-8 BOM, Hebrew headers, and escaped fields', () => {
    const csv = buildComplianceCsv(
      [
        {
          aquariumId: 'aq-1',
          codeOrName: 'אקווריום "שונית", 1',
          location: 'חממת אלמוגים',
          purpose: 'ניסוי',
          actionType: 'האכלה',
          status: 'active',
          leadStudentId: 'u1',
          leadName: 'דנה כהן',
          memberNames: ['דנה כהן', 'יואב לוי'],
          scheduleDays: [0, 2, 4],
          scheduledDaysCount: 6,
          completedDaysCount: 5,
          missedDaysCount: 1,
          completionRate: 83,
          currentMissedStreak: 1,
          openIssuesCount: 2,
          lastCareDateKey: '2026-12-06',
        },
        {
          aquariumId: 'aq-2',
          codeOrName: 'אקווריום תצוגה',
          location: '',
          purpose: 'תצוגה',
          actionType: 'טיפול',
          status: 'active',
          leadStudentId: 'u3',
          leadName: 'נועה מזרחי',
          memberNames: ['נועה מזרחי'],
          scheduleDays: [],
          scheduledDaysCount: 0,
          completedDaysCount: 0,
          missedDaysCount: 0,
          completionRate: null,
          currentMissedStreak: 0,
          openIssuesCount: 0,
          lastCareDateKey: null,
        },
      ],
      30
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(
      'אקווריום,מיקום / חממה,תלמיד אחראי,חברי קבוצה,ימים מתוכננים,בוצעו,הוחמצו,אחוז עמידה (%),רצף אי-ביצוע,תקלות פתוחות'
    );
    expect(lines[1]).toBe(
      '"אקווריום ""שונית"", 1",חממת אלמוגים,דנה כהן,"דנה כהן, יואב לוי",6,5,1,83,1,2'
    );
    expect(lines[2]).toBe('אקווריום תצוגה,,נועה מזרחי,נועה מזרחי,0,0,0,,0,0');
  });

  it('builds Temperature Logs CSV strictly for logs with temperature_c readings', () => {
    const csv = buildTemperatureLogsCsv(
      [
        {
          id: 'log-1',
          aquarium_id: 'aq-1',
          user_id: 'u1',
          user_display_name: 'דנה כהן',
          action_type: 'האכלה',
          date_key: '2026-12-08',
          performed_at: new Date('2026-12-08T08:30:00Z'), // 10:30 IST
          temperature_c: 24.5,
          note: 'תקין',
        },
        {
          id: 'log-2',
          aquarium_id: 'aq-1',
          user_id: 'u2',
          user_display_name: 'יואב לוי',
          action_type: 'האכלה',
          date_key: '2026-12-08',
          performed_at: new Date('2026-12-08T09:00:00Z'),
          temperature_c: null,
          note: 'ללא מדידה',
        },
      ],
      {
        'aq-1': { id: 'aq-1', code_or_name: 'אקווריום אלמוגים', location: 'חממת אלמוגים' },
      }
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines).toHaveLength(2); // header + 1 measured row (null row excluded)
    expect(lines[0]).toBe(
      'תאריך (ישראל),תאריך ושעת מדידה,שם אקווריום,מיקום / חממה,טמפרטורה (°C),נמדד על ידי,הערה'
    );
    expect(lines[1]).toBe(
      '2026-12-08,08/12/2026 10:30,אקווריום אלמוגים,חממת אלמוגים,24.5,דנה כהן,תקין'
    );
  });
});
