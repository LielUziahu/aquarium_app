import { describe, expect, it } from 'vitest';
import {
  collectRelevantRecipientsForAquarium,
  collectTeacherAndAdminEmails,
  filterUnnotifiedIssues,
  formatIsraelDateTime,
  parseDataUrlPhoto,
  renderIssueAlertEmail,
} from '../scripts/issue-alerts.mjs';

describe('scripts/issue-alerts.mjs (automated malfunction report email notifier)', () => {
  it('filters strictly to open/in_progress issues with email_notified_at == null in chronological order', () => {
    const issues = [
      {
        id: 'iss-later',
        status: 'open',
        reported_at: new Date('2026-12-06T10:00:00Z'),
        email_notified_at: null,
      },
      {
        id: 'iss-already-sent',
        status: 'open',
        reported_at: new Date('2026-12-06T08:00:00Z'),
        email_notified_at: new Date('2026-12-06T08:05:00Z'),
      },
      {
        id: 'iss-resolved',
        status: 'resolved',
        reported_at: new Date('2026-12-06T07:00:00Z'),
        email_notified_at: null,
      },
      {
        id: 'iss-earlier-in-progress',
        status: 'in_progress',
        reported_at: new Date('2026-12-06T09:00:00Z'),
      },
    ];

    const pending = filterUnnotifiedIssues(issues);
    expect(pending.map((i) => i.id)).toEqual(['iss-earlier-in-progress', 'iss-later']);
  });

  it('collects unique active teacher and admin email recipients only', () => {
    const recipients = collectTeacherAndAdminEmails([
      { uid: 'a1', role: 'admin', is_active: true, email: 'Mevohaki@gmail.com' },
      { uid: 't1', role: 'teacher', is_active: true, email: 'teacher@mevootyam.org.il' },
      { uid: 't2', role: 'teacher', is_active: true, email: 'TEACHER@mevootyam.org.il' },
      { uid: 't-off', role: 'teacher', is_active: false, email: 'inactive@mevootyam.org.il' },
      { uid: 'd1', role: 'duty', is_active: true, email: 'duty@mevootyam.org.il' },
      { uid: 's1', role: 'student', is_active: true, email: 'student@mevootyam.org.il' },
    ]);

    expect(recipients).toEqual(['mevohaki@gmail.com', 'teacher@mevootyam.org.il']);
  });

  it('targets ONLY assigned active teachers + all active admins when teacher_ids is set, and falls back to all teachers + admins when empty', () => {
    const allUsers = [
      { uid: 'adm-1', role: 'admin', is_active: true, email: 'mevohaki@gmail.com' },
      { uid: 'adm-2', role: 'admin', is_active: true, email: 'rafaely@gmail.com' },
      { uid: 'tch-1', role: 'teacher', is_active: true, email: 'noa@mevootyam.org.il' },
      { uid: 'tch-2', role: 'teacher', is_active: true, email: 'avi@mevootyam.org.il' },
      { uid: 'tch-off', role: 'teacher', is_active: false, email: 'off@mevootyam.org.il' },
      { uid: 'stu-1', role: 'student', is_active: true, email: 'stu@mevootyam.org.il' },
    ];
    const usersById = new Map(allUsers.map((u) => [u.uid, u]));

    // Assigned teacher_ids -> emails ONLY tch-1 + active admins (excludes unassigned tch-2 and inactive tch-off)
    const targeted = collectRelevantRecipientsForAquarium(
      { id: 'aq-1', teacher_ids: ['tch-1', 'tch-off'] },
      usersById,
      allUsers
    );
    expect(targeted).toEqual([
      'mevohaki@gmail.com',
      'noa@mevootyam.org.il',
      'rafaely@gmail.com',
    ]);

    // Empty / unset teacher_ids -> fallback to ALL active teachers + active admins
    const fallbackEmpty = collectRelevantRecipientsForAquarium(
      { id: 'aq-2', teacher_ids: [] },
      usersById,
      allUsers
    );
    expect(fallbackEmpty).toEqual([
      'avi@mevootyam.org.il',
      'mevohaki@gmail.com',
      'noa@mevootyam.org.il',
      'rafaely@gmail.com',
    ]);

    const fallbackMissing = collectRelevantRecipientsForAquarium(
      { id: 'aq-3' },
      usersById,
      allUsers
    );
    expect(fallbackMissing).toEqual(fallbackEmpty);
  });

  it('parses valid raster photo data URLs into CID attachments and rejects non-raster data URLs', () => {
    const valid = parseDataUrlPhoto('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    expect(valid).not.toBeNull();
    expect(valid?.filename).toBe('issue-photo.jpg');
    expect(valid?.contentType).toBe('image/jpeg');
    expect(valid?.cid).toBe('issue-photo@mevootyam');
    expect(Buffer.isBuffer(valid?.content)).toBe(true);

    expect(parseDataUrlPhoto('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBeNull();
    expect(parseDataUrlPhoto(null)).toBeNull();
    expect(parseDataUrlPhoto('')).toBeNull();
  });

  it('renders XSS-safe Hebrew RTL alert email with Israel Time, CID photo attachment, and direct aquarium link', () => {
    expect(formatIsraelDateTime(new Date('2026-12-06T09:15:00Z'))).toBe('06/12/2026 11:15');

    const rendered = renderIssueAlertEmail({
      issue: {
        id: 'iss-1',
        aquarium_id: 'aq-42',
        reported_by_name: 'דנה <כהן>',
        description: 'נזילה חמורה <script>alert(1)</script> ליד המשאבה',
        reported_at: new Date('2026-12-06T09:15:00Z'), // 11:15 IST
        photo_data_url: 'data:image/png;base64,iVBORw0KGgo=',
      },
      aquarium: {
        id: 'aq-42',
        code_or_name: 'אקווריום "אלמוגים"',
        location: 'חדר אצות',
      },
      appUrl: 'https://lieluziahu.github.io/aquarium_app/',
    });

    expect(rendered.subject).toContain('דיווח תקלה חדש');
    expect(rendered.subject).toContain('אקווריום "אלמוגים"');
    expect(rendered.subject).toContain('חדר אצות');
    expect(rendered.subject).toContain('המגמה לחקלאות ימית');

    expect(rendered.html).toContain('lang="he" dir="rtl"');
    expect(rendered.html).toContain('המגמה לחקלאות ימית • מבואות ים');
    expect(rendered.html).not.toContain('מגמת חקלאות ימית');
    expect(rendered.html).toContain('06/12/2026 11:15');
    expect(rendered.html).toContain('דנה &lt;כהן&gt;');
    expect(rendered.html).toContain('נזילה חמורה &lt;script&gt;alert(1)&lt;/script&gt; ליד המשאבה');
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('src="cid:issue-photo@mevootyam"');
    expect(rendered.html).toContain('https://lieluziahu.github.io/aquarium_app/#/aquariums/aq-42');

    expect(rendered.attachments).toHaveLength(1);
    expect(rendered.attachments[0].filename).toBe('issue-photo.png');
    expect(rendered.attachments[0].contentType).toBe('image/png');
    expect(rendered.attachments[0].cid).toBe('issue-photo@mevootyam');

    expect(rendered.text).toContain('חדר אצות');
    expect(rendered.text).toContain('06/12/2026 11:15');
    expect(rendered.text).toContain('https://lieluziahu.github.io/aquarium_app/#/aquariums/aq-42');
  });
});
