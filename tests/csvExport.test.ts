import { describe, expect, it } from 'vitest';
import {
  UTF8_BOM,
  buildAquariumsCsv,
  buildCareLogsCsv,
  buildCsvDocument,
  buildIssueReportsCsv,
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
    };
    const csv = buildAquariumsCsv(
      [
        {
          id: 'aq-1',
          code_or_name: 'אקווריום "אלמוגים"',
          purpose: 'ניסוי',
          description: 'ניסוי מליחות, שלב א׳',
          contents: 'שושנונים\nואצות',
          lead_student_id: 'u1',
          member_ids: ['u1', 'u2'],
          schedule_days: [0, 2, 4],
          action_type: 'האכלה',
          status: 'active',
          created_at: new Date('2026-12-06T08:00:00Z'), // 10:00 IST
          closed_at: null,
        },
      ],
      users
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('שם / קוד אקווריום');
    expect(csv).toContain('"אקווריום ""אלמוגים"""');
    expect(csv).toContain('"ניסוי מליחות, שלב א׳"');
    expect(csv).toContain('"שושנונים\nואצות"');
    expect(csv).toContain('"דנה כהן, יואב לוי"');
    expect(csv).toContain('"ראשון, שלישי, חמישי"');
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
          reported_at: new Date('2026-12-06T07:00:00Z'), // 09:00 IST
          status: 'resolved',
          resolved_by_user_id: 'teacher-1',
          resolved_at: new Date('2026-12-06T08:30:00Z'), // 10:30 IST
          resolution_note: 'חובר מחדש ונבדק',
        },
      ],
      aquariums,
      users
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('תיאור תקלה');
    expect(csv).toContain('"אין אוויר, צינור מנותק"');
    expect(csv).toContain('טופלה');
    expect(csv).toContain('המורה נועה');
    expect(csv).toContain('06/12/2026 09:00');
    expect(csv).toContain('06/12/2026 10:30');
    expect(csv).toContain('חובר מחדש ונבדק');
  });
});
