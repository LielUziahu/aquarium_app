import { describe, expect, it } from 'vitest';
import {
  QR_IMAGE_CID,
  buildQrPrintFileName,
  collectActiveAdminEmails,
  collectQrPrintRecipients,
  filterAquariumsPendingQrEmail,
  renderQrPrintEmail,
} from '../scripts/qr-print-emails.mjs';

describe('scripts/qr-print-emails.mjs (automated new-aquarium QR code emailer for System Admins)', () => {
  it('filters strictly to active aquariums with qr_email_sent_at == null in chronological creation order', () => {
    const aquariums = [
      {
        id: 'aq-newer',
        status: 'active',
        created_at: new Date('2026-12-06T11:00:00Z'),
        qr_email_sent_at: null,
      },
      {
        id: 'aq-already-sent',
        status: 'active',
        created_at: new Date('2026-12-06T08:00:00Z'),
        qr_email_sent_at: new Date('2026-12-06T08:05:00Z'),
      },
      {
        id: 'aq-closed',
        status: 'closed',
        created_at: new Date('2026-12-06T07:00:00Z'),
        qr_email_sent_at: null,
      },
      {
        id: 'aq-older-missing-field',
        status: 'active',
        created_at: new Date('2026-12-06T09:00:00Z'),
      },
    ];

    const pending = filterAquariumsPendingQrEmail(aquariums);
    expect(pending.map((a) => a.id)).toEqual(['aq-older-missing-field', 'aq-newer']);
  });

  it('collects ONLY active System Admin emails (excludes teachers, duty, students, inactive admins)', () => {
    const emails = collectActiveAdminEmails([
      { uid: 'a1', role: 'admin', is_active: true, email: 'Mevohaki@gmail.com' },
      { uid: 'a2', role: 'admin', is_active: true, email: 'rafaely@gmail.com' },
      { uid: 'a-dup', role: 'admin', is_active: true, email: 'RAFAELY@gmail.com' },
      { uid: 'a-off', role: 'admin', is_active: false, email: 'oldadmin@gmail.com' },
      { uid: 't1', role: 'teacher', is_active: true, email: 'teacher@mevootyam.org.il' },
      { uid: 'd1', role: 'duty', is_active: true, email: 'duty@mevootyam.org.il' },
      { uid: 's1', role: 'student', is_active: true, email: 'student@mevootyam.org.il' },
    ]);

    expect(emails).toEqual(['mevohaki@gmail.com', 'rafaely@gmail.com']);
  });

  it('collectQrPrintRecipients includes all active Admins PLUS assigned active supervising teachers only', () => {
    const allUsers = [
      { uid: 'a1', role: 'admin', is_active: true, email: 'Mevohaki@gmail.com' },
      { uid: 'a2', role: 'admin', is_active: true, email: 'rafaely@gmail.com' },
      { uid: 'a-off', role: 'admin', is_active: false, email: 'oldadmin@gmail.com' },
      { uid: 't1', role: 'teacher', is_active: true, email: 'noa@mevootyam.org.il' },
      { uid: 't2', role: 'teacher', is_active: true, email: 'unassigned@mevootyam.org.il' },
      { uid: 't-off', role: 'teacher', is_active: false, email: 'inactive-tch@mevootyam.org.il' },
      { uid: 'd1', role: 'duty', is_active: true, email: 'duty@mevootyam.org.il' },
      { uid: 's1', role: 'student', is_active: true, email: 'stu@mevootyam.org.il' },
    ];
    const usersById = new Map(allUsers.map((u) => [u.uid, u]));

    // With assigned teacher t1 (and inactive t-off + student s1 ignored)
    const recipients = collectQrPrintRecipients(
      { id: 'aq-1', teacher_ids: ['t1', 't-off', 's1'] },
      usersById,
      allUsers
    );
    expect(recipients).toEqual([
      'mevohaki@gmail.com',
      'noa@mevootyam.org.il',
      'rafaely@gmail.com',
    ]);

    // With no assigned teachers -> still emails all active Admins (never unassigned teachers)
    const adminsOnly = collectQrPrintRecipients(
      { id: 'aq-2', teacher_ids: [] },
      usersById,
      allUsers
    );
    expect(adminsOnly).toEqual(['mevohaki@gmail.com', 'rafaely@gmail.com']);
  });

  it('sanitizes aquarium names into clean QR-*.png filenames', () => {
    expect(buildQrPrintFileName('אקווריום 12 / אלמוגים', 'aq-12')).toBe(
      'QR-אקווריום-12-אלמוגים.png'
    );
    expect(buildQrPrintFileName('Tank: "A/B" *?<>', 'aq-ab')).toBe('QR-Tank-A-B.png');
    expect(buildQrPrintFileName('   ', 'aq_99')).toBe('QR-aq_99.png');
  });

  it('renders XSS-safe Hebrew RTL email with inline CID QR, downloadable PNG attachment, details, feeding plan, and /qr print link', () => {
    const usersById = new Map<string, Record<string, unknown>>([
      ['stu-1', { uid: 'stu-1', display_name: 'דנה <כהן>' }],
      ['stu-2', { uid: 'stu-2', display_name: 'יואב לוי' }],
      ['tch-1', { uid: 'tch-1', display_name: 'נועה מזרחי' }],
    ]);

    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const rendered = renderQrPrintEmail({
      aquarium: {
        id: 'aq-coral-7',
        code_or_name: 'אקווריום "שונית" <7>',
        location: 'חדר אצות',
        purpose: 'ביוחקר',
        lead_student_id: 'stu-1',
        member_ids: ['stu-1', 'stu-2'],
        teacher_ids: ['tch-1'],
        schedule_days: [0, 2, 4],
        cleaning_days: [1, 4],
        needs_holiday_care: true,
        daily_feedings_count: 2,
        feeding_plan: [
          { food: 'ארטמיה', amount: '2 גרם' },
          { food: 'כופתיות <2 מ״מ>', amount: 'כפית' },
        ],
        created_at: new Date('2026-12-06T09:15:00Z'), // 11:15 IST
      },
      usersById,
      qrPngBuffer: fakePng,
      appUrl: 'https://lieluziahu.github.io/aquarium_app/',
    });

    expect(rendered.subject).toContain('קוד QR חדש להדפסה');
    expect(rendered.subject).toContain('אקווריום "שונית" <7>');
    expect(rendered.subject).toContain('חדר אצות');
    expect(rendered.subject).toContain('המגמה לחקלאות ימית');

    expect(rendered.html).toContain('lang="he" dir="rtl"');
    expect(rendered.html).toContain('המגמה לחקלאות ימית • מבואות ים');
    expect(rendered.html).not.toContain('מגמת חקלאות ימית');
    expect(rendered.html).toContain('תאריך פתיחה:');
    expect(rendered.html).toContain('06/12/2026');
    expect(rendered.html).toContain('06/12/2026 11:15');
    expect(rendered.html).toContain('אקווריום &quot;שונית&quot; &lt;7&gt;');
    expect(rendered.html).toContain('דנה &lt;כהן&gt;');
    expect(rendered.html).toContain('יואב לוי');
    expect(rendered.html).toContain('נועה מזרחי');
    expect(rendered.html).toContain('ביוחקר');
    expect(rendered.html).toContain('ראשון, שלישי, חמישי (כולל שבתות וחגים)');
    expect(rendered.html).toContain('ימי ניקוי:');
    expect(rendered.html).toContain('שני, חמישי');
    expect(rendered.html).toContain('2 האכלות ביום');
    expect(rendered.html).toContain('ארטמיה');
    expect(rendered.html).toContain('כופתיות &lt;2 מ״מ&gt;');
    expect(rendered.html).toContain(`src="cid:${QR_IMAGE_CID}"`);
    expect(rendered.html).toContain(
      'https://lieluziahu.github.io/aquarium_app/#/aquariums/aq-coral-7/qr'
    );

    expect(rendered.attachments).toHaveLength(2);
    expect(rendered.attachments[0]).toMatchObject({
      cid: QR_IMAGE_CID,
      contentType: 'image/png',
      contentDisposition: 'inline',
    });
    expect(rendered.attachments[1]).toMatchObject({
      filename: rendered.fileName,
      contentType: 'image/png',
      contentDisposition: 'attachment',
    });
    expect(rendered.fileName).toMatch(/^QR-.*\.png$/);

    expect(rendered.text).toContain('תאריך פתיחה: 06/12/2026 (06/12/2026 11:15)');
    expect(rendered.text).toContain('חברי קבוצה: דנה <כהן>, יואב לוי');
    expect(rendered.text).toContain('מורים מלווים: נועה מזרחי');
    expect(rendered.text).toContain('ימי האכלה: ראשון, שלישי, חמישי (כולל שבתות וחגים)');
    expect(rendered.text).toContain('ימי ניקוי: שני, חמישי');
    expect(rendered.text).toContain('https://lieluziahu.github.io/aquarium_app/#/aquariums/aq-coral-7/qr');
    expect(rendered.text).toContain('ארטמיה: 2 גרם');
  });
});
