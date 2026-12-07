import { describe, expect, it } from 'vitest';
import {
  buildReminderSummary,
  escapeHtml,
  getIsraelHourAndDateKey,
  renderReminderHtmlEmail,
  renderReminderSubject,
  renderReminderTextFallback,
  shouldRunAtCurrentHour,
} from '../scripts/daily-reminder.mjs';

describe('scripts/daily-reminder.mjs (13:00 Israel Time automated reminder)', () => {
  it('computes Israel hour accurately across summer (IDT UTC+3) and winter (IST UTC+2) and prevents DST double-send', () => {
    // Summer 2026-07-15 10:00 UTC = 13:00 IDT (Wednesday = 3)
    const summer10Utc = getIsraelHourAndDateKey(new Date('2026-07-15T10:00:00Z'));
    expect(summer10Utc.hour).toBe(13);
    expect(summer10Utc.dateKey).toBe('2026-07-15');
    expect(summer10Utc.dayOfWeek).toBe(3);
    expect(shouldRunAtCurrentHour(summer10Utc.hour, false)).toBe(true);

    // Summer 2026-07-15 11:00 UTC = 14:00 IDT -> skipped
    const summer11Utc = getIsraelHourAndDateKey(new Date('2026-07-15T11:00:00Z'));
    expect(summer11Utc.hour).toBe(14);
    expect(shouldRunAtCurrentHour(summer11Utc.hour, false)).toBe(false);
    expect(shouldRunAtCurrentHour(summer11Utc.hour, true)).toBe(true);

    // Winter 2026-12-06 10:00 UTC = 12:00 IST -> skipped
    const winter10Utc = getIsraelHourAndDateKey(new Date('2026-12-06T10:00:00Z'));
    expect(winter10Utc.hour).toBe(12);
    expect(shouldRunAtCurrentHour(winter10Utc.hour, false)).toBe(false);

    // Winter 2026-12-06 11:00 UTC = 13:00 IST (Sunday = 0) -> fires
    const winter11Utc = getIsraelHourAndDateKey(new Date('2026-12-06T11:00:00Z'));
    expect(winter11Utc.hour).toBe(13);
    expect(winter11Utc.dateKey).toBe('2026-12-06');
    expect(winter11Utc.dayOfWeek).toBe(0);
    expect(shouldRunAtCurrentHour(winter11Utc.hour, false)).toBe(true);
  });

  it('aggregates untreated scheduled aquariums, open/in-progress issues (including unscheduled), and active teacher/admin recipients', () => {
    const summary = buildReminderSummary({
      dateKey: '2026-12-06',
      dayOfWeek: 0, // Sunday
      aquariums: [
        {
          id: 'aq-1',
          code_or_name: 'אקווריום 1',
          location: 'אולם טרופי',
          action_type: 'האכלה',
          lead_student_id: 'stu-1',
          schedule_days: [0, 2, 4],
          status: 'active',
        },
        {
          id: 'aq-2',
          code_or_name: 'אקווריום 2',
          location: 'חדר מדוזות',
          action_type: 'טיפול',
          lead_student_id: 'stu-2',
          schedule_days: [0],
          status: 'active',
        },
        {
          id: 'aq-unsched',
          code_or_name: 'אקווריום לא מתוכנן',
          location: 'חוות אלמוגים',
          action_type: 'האכלה',
          lead_student_id: 'stu-1',
          schedule_days: [1, 3], // Not Sunday
          status: 'active',
        },
        {
          id: 'aq-closed',
          code_or_name: 'אקווריום סגור',
          action_type: 'האכלה',
          lead_student_id: 'stu-1',
          schedule_days: [0],
          status: 'closed',
        },
      ],
      careLogs: [
        { id: 'aq-2__2026-12-06', aquarium_id: 'aq-2', date_key: '2026-12-06' },
      ],
      issues: [
        {
          id: 'iss-1',
          aquarium_id: 'aq-unsched',
          description: 'אין אוויר',
          status: 'open',
          reported_by_name: 'דנה כהן',
        },
        {
          id: 'iss-2',
          aquarium_id: 'aq-2',
          description: 'המשאבה לא עובדת',
          status: 'in_progress',
          reported_by_name: 'יואב לוי',
        },
        {
          id: 'iss-resolved',
          aquarium_id: 'aq-1',
          description: 'טופל כבר',
          status: 'resolved',
          reported_by_name: 'דנה כהן',
        },
        {
          id: 'iss-closed-tank',
          aquarium_id: 'aq-closed',
          description: 'תקלה בסגור',
          status: 'open',
          reported_by_name: 'דנה כהן',
        },
      ],
      users: [
        { uid: 'adm-1', display_name: 'מנהל', email: 'mevohaki@gmail.com', role: 'admin', is_active: true },
        { uid: 'tch-1', display_name: 'מורה', email: 'Teacher@mevootyam.org.il', role: 'teacher', is_active: true },
        { uid: 'tch-off', display_name: 'מושבת', email: 'off@mevootyam.org.il', role: 'teacher', is_active: false },
        { uid: 'stu-1', display_name: 'דנה כהן', email: 'dana@student.il', role: 'student', is_active: true },
        { uid: 'stu-2', display_name: 'יואב לוי', email: 'yoav@student.il', role: 'student', is_active: true },
      ],
    });

    expect(summary.scheduledCount).toBe(2);
    expect(summary.completedCount).toBe(1);
    expect(summary.untreatedScheduled).toHaveLength(1);
    expect(summary.untreatedScheduled[0]).toEqual({
      id: 'aq-1',
      code_or_name: 'אקווריום 1',
      location: 'אולם טרופי',
      action_type: 'האכלה',
      leadName: 'דנה כהן',
      completedTodayCount: 0,
      dailyTarget: 1,
    });

    expect(summary.openIssues).toHaveLength(2);
    const unschedIssue = summary.openIssues.find((i) => i.aquarium_id === 'aq-unsched');
    expect(unschedIssue?.isScheduledToday).toBe(false);
    expect(unschedIssue?.statusLabelHe).toBe('פתוחה');

    expect(summary.recipientEmails).toEqual([
      'mevohaki@gmail.com',
      'teacher@mevootyam.org.il',
    ]);
    expect(summary.hasAlerts).toBe(true);
  });

  it('renders RTL Hebrew HTML email, subject, and text fallback with XSS-safe escaping', () => {
    const summary = buildReminderSummary({
      dateKey: '2026-12-06',
      dayOfWeek: 0,
      aquariums: [
        {
          id: 'aq-xss',
          code_or_name: 'מיכל <1> & "בדיקה"',
          location: 'חממת אלמוגים',
          action_type: 'האכלה',
          lead_student_id: 'stu-1',
          schedule_days: [0],
          status: 'active',
        },
      ],
      careLogs: [],
      issues: [
        {
          id: 'iss-1',
          aquarium_id: 'aq-xss',
          description: 'אין מים <script>',
          status: 'open',
          reported_by_name: 'תלמיד',
        },
      ],
      users: [{ uid: 'stu-1', display_name: 'רוני', email: 'r@s.il', role: 'student', is_active: true }],
    });

    expect(escapeHtml('<script>"&\'')).toBe('&lt;script&gt;&quot;&amp;&#39;');
    const subject = renderReminderSubject(summary, 'יום ראשון, 6 בדצמבר 2026');
    expect(subject).toContain('1 ממתינים לטיפול');
    expect(subject).toContain('1 תקלות פתוחות');

    const html = renderReminderHtmlEmail(summary, {
      formattedDateHe: 'יום ראשון, 6 בדצמבר 2026',
      appUrl: 'https://lieluziahu.github.io/aquarium_app/',
    });
    expect(html).toContain('lang="he" dir="rtl"');
    expect(html).toContain('המגמה לחקלאות ימית');
    expect(html).not.toContain('מגמת חקלאות ימית');
    expect(html).toContain('חממת אלמוגים');
    expect(html).toContain('מיכל &lt;1&gt; &amp; &quot;בדיקה&quot;');
    expect(html).toContain('אין מים &lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('https://lieluziahu.github.io/aquarium_app/#/daily');

    const text = renderReminderTextFallback(summary, {
      formattedDateHe: 'יום ראשון, 6 בדצמבר 2026',
      appUrl: 'https://lieluziahu.github.io/aquarium_app/',
    });
    expect(text).toContain('https://lieluziahu.github.io/aquarium_app/#/daily');
  });

  it('tracks multi-feeding tanks (daily_feedings_count > 1) as pending until all daily slots complete', () => {
    const summary = buildReminderSummary({
      dateKey: '2026-12-06',
      dayOfWeek: 0,
      aquariums: [
        {
          id: 'aq-partial',
          code_or_name: 'אקווריום אצות',
          location: 'חדר אצות',
          action_type: 'האכלה',
          lead_student_id: 'stu-1',
          schedule_days: [0],
          daily_feedings_count: 2,
          status: 'active',
        },
        {
          id: 'aq-full',
          code_or_name: 'אקווריום מעבדה',
          location: 'מעבדה',
          action_type: 'האכלה',
          lead_student_id: 'stu-1',
          schedule_days: [0],
          daily_feedings_count: 2,
          status: 'active',
        },
      ],
      careLogs: [
        { id: 'aq-partial__2026-12-06', aquarium_id: 'aq-partial', date_key: '2026-12-06' },
        { id: 'aq-full__2026-12-06', aquarium_id: 'aq-full', date_key: '2026-12-06' },
        { id: 'aq-full__2026-12-06__2', aquarium_id: 'aq-full', date_key: '2026-12-06' },
      ],
      issues: [],
      users: [
        { uid: 'stu-1', display_name: 'דנה כהן', email: 'dana@student.il', role: 'student', is_active: true },
      ],
    });

    expect(summary.scheduledCount).toBe(2);
    expect(summary.completedCount).toBe(1);
    expect(summary.untreatedScheduled).toHaveLength(1);
    expect(summary.untreatedScheduled[0]).toMatchObject({
      id: 'aq-partial',
      completedTodayCount: 1,
      dailyTarget: 2,
    });

    const html = renderReminderHtmlEmail(summary, {
      formattedDateHe: 'יום ראשון, 6 בדצמבר 2026',
    });
    expect(html).toContain('בוצעו 1/2');
    const text = renderReminderTextFallback(summary, {
      formattedDateHe: 'יום ראשון, 6 בדצמבר 2026',
    });
    expect(text).toContain('(בוצעו 1/2)');
  });
});
