import { describe, expect, it } from 'vitest';
import {
  buildReminderSummary,
  buildStudentPendingPushNotifications,
  buildTeacherAssignedSummaries,
  escapeHtml,
  getIsraelHourAndDateKey,
  getReminderSlotForHour,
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

    // Summer 2026-07-15 11:00 UTC = 14:00 IDT -> falls in 13:00 slot (deduplicated per day)
    const summer11Utc = getIsraelHourAndDateKey(new Date('2026-07-15T11:00:00Z'));
    expect(summer11Utc.hour).toBe(14);
    expect(getReminderSlotForHour(summer11Utc.hour, false)).toBe('1300');
    expect(shouldRunAtCurrentHour(summer11Utc.hour, false)).toBe(true);
    expect(shouldRunAtCurrentHour(summer11Utc.hour, true)).toBe(true);

    // Winter 2026-12-06 10:00 UTC = 12:00 IST -> skipped
    const winter10Utc = getIsraelHourAndDateKey(new Date('2026-12-06T10:00:00Z'));
    expect(winter10Utc.hour).toBe(12);
    expect(shouldRunAtCurrentHour(winter10Utc.hour, false)).toBe(false);

    // Winter 2026-12-06 11:00 UTC = 13:00 IST (Sunday = 0) -> fires 1300 slot
    const winter11Utc = getIsraelHourAndDateKey(new Date('2026-12-06T11:00:00Z'));
    expect(winter11Utc.hour).toBe(13);
    expect(winter11Utc.dateKey).toBe('2026-12-06');
    expect(winter11Utc.dayOfWeek).toBe(0);
    expect(getReminderSlotForHour(winter11Utc.hour, false)).toBe('1300');
    expect(shouldRunAtCurrentHour(winter11Utc.hour, false)).toBe(true);

    // 15:00 Israel Time (12:00 UTC summer / 13:00 UTC winter) -> fires 1500 slot (with 16:00 jitter tolerance)
    expect(getReminderSlotForHour(15, false)).toBe('1500');
    expect(getReminderSlotForHour(16, false)).toBe('1500');
    expect(shouldRunAtCurrentHour(17, false)).toBe(false);
    expect(buildTeacherAssignedSummaries).toBeTypeOf('function');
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

  it('builds personalized 13:00 and 16:00 student push reminders for pending feeding and/or cleaning tasks', () => {
    const aquariums = [
      {
        id: 'aq-both',
        code_or_name: 'אקווריום אלמוגים',
        lead_student_id: 'stu-both',
        member_ids: ['stu-both'],
        schedule_days: [0],
        cleaning_days: [0],
        status: 'active',
      },
      {
        id: 'aq-clean-only',
        code_or_name: 'אקווריום מדוזות',
        lead_student_id: 'stu-clean',
        member_ids: ['stu-clean'],
        schedule_days: [0],
        cleaning_days: [0],
        status: 'active',
      },
      {
        id: 'aq-done',
        code_or_name: 'אקווריום מטופל',
        lead_student_id: 'stu-done',
        member_ids: ['stu-done'],
        schedule_days: [0],
        cleaning_days: [0],
        status: 'active',
      },
    ];

    const summary = buildReminderSummary({
      dateKey: '2026-12-06',
      dayOfWeek: 0,
      aquariums,
      careLogs: [
        // aq-clean-only was fed, but NOT cleaned yet
        { id: 'aq-clean-only__2026-12-06', aquarium_id: 'aq-clean-only', date_key: '2026-12-06', action_type: 'האכלה' },
        // aq-done was both fed AND cleaned
        { id: 'aq-done__2026-12-06', aquarium_id: 'aq-done', date_key: '2026-12-06', action_type: 'האכלה' },
        { id: 'aq-done__2026-12-06__clean', aquarium_id: 'aq-done', date_key: '2026-12-06', action_type: 'ניקוי' },
      ],
      issues: [],
      users: [],
    });

    expect(summary.untreatedScheduled.map((t) => t.id)).toEqual(['aq-both']);
    expect(summary.uncleanedScheduled.map((t) => t.id)).toEqual(['aq-both', 'aq-clean-only']);

    const pushes16 = buildStudentPendingPushNotifications({
      aquariums,
      untreatedScheduled: summary.untreatedScheduled,
      uncleanedScheduled: summary.uncleanedScheduled,
      hour: 16,
    });

    expect(pushes16).toHaveLength(2);
    const bothPush = pushes16.find((p) => p.studentUid === 'stu-both');
    const cleanPush = pushes16.find((p) => p.studentUid === 'stu-clean');
    expect(bothPush?.title).toContain('16:00');
    expect(bothPush?.body).toContain('להאכלה ולניקוי');
    expect(cleanPush?.title).toContain('16:00');
    expect(cleanPush?.body).toContain('לניקוי');
    expect(pushes16.find((p) => p.studentUid === 'stu-done')).toBeUndefined();
  });
});
