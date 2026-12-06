import { describe, expect, it } from 'vitest';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_SYSTEM_SETTINGS,
  type Aquarium,
  type IssueReport,
  type SystemSettings,
  type User,
} from '../src/types/models';
import {
  canAccessAdminPortal,
  canAccessDailyTracking,
  canCloseAquarium,
  canDeleteAquarium,
  canEditAquarium,
  canEditOrDeleteCareLogs,
  canLogCare,
  canManageAquariumMembers,
  canManageIssues,
  canRemoveAquariumMembers,
  canReopenAquarium,
  canReportIssue,
  canViewAquarium,
  getUnscheduledAquariumsWithOpenIssues,
  resolveAquariumMembers,
  resolveInitialUserRole,
} from '../src/services/permissions';
import {
  InFlightActionGuard,
  buildDailyCareLogDocId,
  logCareAction,
} from '../src/services/careLogsService';
import { createIssueReport } from '../src/services/issuesService';
import { mergeWithDefaultSettings } from '../src/services/settingsService';
import { normalizeMemberIds, normalizeScheduleDays } from '../src/services/aquariumsService';

const adminUser: User = {
  uid: 'admin-1',
  display_name: 'מנהל ראשי',
  email: BOOTSTRAP_ADMIN_EMAIL,
  role: 'admin',
  is_active: true,
  created_at: null,
};

const teacherUser: User = {
  uid: 'teacher-1',
  display_name: 'מורה ימית',
  email: 'teacher@mevootyam.org.il',
  role: 'teacher',
  is_active: true,
  created_at: null,
};

const leadStudent: User = {
  uid: 'student-a',
  display_name: 'תלמיד א׳',
  email: 'student.a@mevootyam.org.il',
  role: 'student',
  is_active: true,
  created_at: null,
};

const groupMember: User = {
  uid: 'student-b',
  display_name: 'תלמיד ב׳',
  email: 'student.b@mevootyam.org.il',
  role: 'student',
  is_active: true,
  created_at: null,
};

const unassignedStudent: User = {
  uid: 'student-c',
  display_name: 'תלמיד ג׳',
  email: 'student.c@mevootyam.org.il',
  role: 'student',
  is_active: true,
  created_at: null,
};

const deactivatedUser: User = {
  ...groupMember,
  uid: 'student-disabled',
  is_active: false,
};

const activeTank: Aquarium = {
  id: 'aq-101',
  code_or_name: 'אקווריום 101',
  description: 'גידול דגי ים',
  purpose: 'ניסוי',
  contents: 'שושנונים ואצות',
  lead_student_id: leadStudent.uid,
  member_ids: [leadStudent.uid, groupMember.uid],
  schedule_days: [0, 2, 4], // Sun, Tue, Thu
  action_type: 'האכלה',
  status: 'active',
  created_at: null,
  closed_at: null,
};

const closedTank: Aquarium = {
  ...activeTank,
  id: 'aq-closed',
  code_or_name: 'אקווריום סגור',
  status: 'closed',
};

describe('RBAC permissions & bootstrap role resolution (Spec §§4, 5, 6, 10)', () => {
  it('auto-assigns admin to mevohaki@gmail.com and preapproved admins/teachers, defaulting others to student', () => {
    const customSettings: SystemSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      preapproved_admins: [BOOTSTRAP_ADMIN_EMAIL, 'rafi@mevootyam.org.il'],
      preapproved_teachers: ['morah@mevootyam.org.il'],
    };

    expect(resolveInitialUserRole('MEVOHAKI@GMAIL.COM ', customSettings)).toBe('admin');
    expect(resolveInitialUserRole('rafi@mevootyam.org.il', customSettings)).toBe('admin');
    expect(resolveInitialUserRole('morah@mevootyam.org.il', customSettings)).toBe('teacher');
    expect(resolveInitialUserRole('student@mevootyam.org.il', customSettings)).toBe('student');
    // mevohaki@gmail.com stays admin even if omitted from settings
    expect(
      resolveInitialUserRole('mevohaki@gmail.com', {
        preapproved_admins: [],
        preapproved_teachers: [],
      })
    ).toBe('admin');
  });

  it('enforces aquarium view permissions respecting students_view_all_aquariums setting', () => {
    const restricted: SystemSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      students_view_all_aquariums: false,
    };
    const openView: SystemSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      students_view_all_aquariums: true,
    };

    expect(canViewAquarium(adminUser, activeTank, restricted)).toBe(true);
    expect(canViewAquarium(teacherUser, activeTank, restricted)).toBe(true);
    expect(canViewAquarium(leadStudent, activeTank, restricted)).toBe(true);
    expect(canViewAquarium(groupMember, activeTank, restricted)).toBe(true);
    expect(canViewAquarium(unassignedStudent, activeTank, restricted)).toBe(false);
    expect(canViewAquarium(unassignedStudent, activeTank, openView)).toBe(true);
    expect(canViewAquarium(deactivatedUser, activeTank, openView)).toBe(false);
  });

  it('enforces care logging & independent issue reporting permissions and blocks closed tanks', () => {
    // Active tank
    expect(canLogCare(adminUser, activeTank)).toBe(true);
    expect(canLogCare(teacherUser, activeTank)).toBe(true);
    expect(canLogCare(leadStudent, activeTank)).toBe(true);
    expect(canLogCare(groupMember, activeTank)).toBe(true);
    expect(canLogCare(unassignedStudent, activeTank)).toBe(false);
    expect(canLogCare(deactivatedUser, activeTank)).toBe(false);

    expect(canReportIssue(adminUser, activeTank)).toBe(true);
    expect(canReportIssue(teacherUser, activeTank)).toBe(true);
    expect(canReportIssue(leadStudent, activeTank)).toBe(true);
    expect(canReportIssue(groupMember, activeTank)).toBe(true);
    expect(canReportIssue(unassignedStudent, activeTank)).toBe(false);

    // Closed tank blocks ALL roles from new routine logs & issue reports
    expect(canLogCare(adminUser, closedTank)).toBe(false);
    expect(canLogCare(teacherUser, closedTank)).toBe(false);
    expect(canLogCare(leadStudent, closedTank)).toBe(false);
    expect(canReportIssue(adminUser, closedTank)).toBe(false);
    expect(canReportIssue(leadStudent, closedTank)).toBe(false);
  });

  it('enforces edit, member-management, close, reopen, delete, daily-tracking, and admin-portal RBAC', () => {
    const memberEditOff: SystemSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      group_members_can_edit_aquarium: false,
      lead_student_can_remove_members: false,
    };
    const memberEditOn: SystemSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      group_members_can_edit_aquarium: true,
      lead_student_can_remove_members: true,
    };

    // Editing details
    expect(canEditAquarium(groupMember, activeTank, memberEditOff)).toBe(false);
    expect(canEditAquarium(groupMember, activeTank, memberEditOn)).toBe(true);
    expect(canEditAquarium(unassignedStudent, activeTank, memberEditOn)).toBe(false);
    expect(canEditAquarium(leadStudent, activeTank, memberEditOff)).toBe(true);
    expect(canEditAquarium(leadStudent, closedTank, memberEditOn)).toBe(false);
    expect(canEditAquarium(adminUser, closedTank, memberEditOff)).toBe(true);

    // Member management & removal toggle
    expect(canManageAquariumMembers(leadStudent, activeTank)).toBe(true);
    expect(canManageAquariumMembers(groupMember, activeTank)).toBe(false);
    expect(canRemoveAquariumMembers(leadStudent, activeTank, memberEditOff)).toBe(false);
    expect(canRemoveAquariumMembers(leadStudent, activeTank, memberEditOn)).toBe(true);
    expect(canRemoveAquariumMembers(teacherUser, activeTank, memberEditOff)).toBe(true);

    // Closing: Admin, Teacher, Lead Student ONLY — NEVER non-lead Group Member
    expect(canCloseAquarium(adminUser, activeTank)).toBe(true);
    expect(canCloseAquarium(teacherUser, activeTank)).toBe(true);
    expect(canCloseAquarium(leadStudent, activeTank)).toBe(true);
    expect(canCloseAquarium(groupMember, activeTank)).toBe(false);
    expect(canCloseAquarium(unassignedStudent, activeTank)).toBe(false);
    expect(canCloseAquarium(adminUser, closedTank)).toBe(false);

    // Reopen, delete, care-log audit, issue resolution, route access
    expect(canReopenAquarium(adminUser, closedTank)).toBe(true);
    expect(canReopenAquarium(teacherUser, closedTank)).toBe(false);
    expect(canReopenAquarium(leadStudent, closedTank)).toBe(false);

    expect(canDeleteAquarium(adminUser)).toBe(true);
    expect(canDeleteAquarium(teacherUser)).toBe(false);

    expect(canManageIssues(adminUser)).toBe(true);
    expect(canManageIssues(teacherUser)).toBe(true);
    expect(canManageIssues(leadStudent)).toBe(false);

    expect(canEditOrDeleteCareLogs(adminUser)).toBe(true);
    expect(canEditOrDeleteCareLogs(teacherUser)).toBe(false);

    expect(canAccessDailyTracking(adminUser)).toBe(true);
    expect(canAccessDailyTracking(teacherUser)).toBe(true);
    expect(canAccessDailyTracking(leadStudent)).toBe(false);

    expect(canAccessAdminPortal(adminUser)).toBe(true);
    expect(canAccessAdminPortal(teacherUser)).toBe(false);
    expect(canAccessAdminPortal(leadStudent)).toBe(false);
  });

  it('resolves aquarium members with Lead Student first and normalizes member/schedule lists', () => {
    const members = resolveAquariumMembers(activeTank, [
      groupMember,
      leadStudent,
      unassignedStudent,
    ]);
    expect(members.map((m) => m.uid)).toEqual([leadStudent.uid, groupMember.uid]);
    expect(members[0].is_lead).toBe(true);
    expect(members[1].is_lead).toBe(false);

    expect(normalizeMemberIds('lead-1', ['m-2', 'lead-1', 'm-2', ' '])).toEqual([
      'lead-1',
      'm-2',
    ]);
    expect(normalizeScheduleDays([4, 0, -1, 7, 2, 0, 2.5])).toEqual([0, 2, 4]);
  });

  it('always preserves mevohaki@gmail.com in merged system settings preapproved_admins', () => {
    const merged = mergeWithDefaultSettings({
      preapproved_admins: ['RAFI@mevootyam.org.il'],
      preapproved_teachers: ['rafi@mevootyam.org.il', 'teacher@mevootyam.org.il'],
    });
    expect(merged.preapproved_admins).toContain(BOOTSTRAP_ADMIN_EMAIL);
    expect(merged.preapproved_admins).toContain('rafi@mevootyam.org.il');
    // Admin email should not duplicate in preapproved_teachers
    expect(merged.preapproved_teachers).toEqual(['teacher@mevootyam.org.il']);
  });
});

describe('Business logic guards: double-submit, closed tank, and unscheduled open issues', () => {
  it('generates deterministic daily care log IDs and coalesces concurrent double-taps', async () => {
    expect(buildDailyCareLogDocId('aq-101', '2026-12-06')).toBe('aq-101__2026-12-06');

    const guard = new InFlightActionGuard();
    let invocations = 0;

    const slowWrite = () =>
      new Promise<string>((resolve) => {
        invocations += 1;
        setTimeout(() => resolve(`ok-${invocations}`), 25);
      });

    const [r1, r2, r3] = await Promise.all([
      guard.runOnce('aq-101:2026-12-06:primary', slowWrite),
      guard.runOnce('aq-101:2026-12-06:primary', slowWrite),
      guard.runOnce('aq-101:2026-12-06:primary', slowWrite),
    ]);

    expect(invocations).toBe(1);
    expect(r1).toBe('ok-1');
    expect(r2).toBe('ok-1');
    expect(r3).toBe('ok-1');
    expect(guard.has('aq-101:2026-12-06:primary')).toBe(false);

    // Subsequent call after completion runs cleanly
    const r4 = await guard.runOnce('aq-101:2026-12-06:primary', slowWrite);
    expect(invocations).toBe(2);
    expect(r4).toBe('ok-2');
  });

  it('rejects care logging & issue reporting on closed tanks or by unassigned students with Hebrew errors', async () => {
    await expect(
      logCareAction({ aquarium_id: closedTank.id, action_type: 'האכלה' }, adminUser, closedTank)
    ).rejects.toThrow(/אקווריום סגור/);

    await expect(
      logCareAction(
        { aquarium_id: activeTank.id, action_type: 'האכלה' },
        unassignedStudent,
        activeTank
      )
    ).rejects.toThrow(/אין לך הרשאה/);

    await expect(
      createIssueReport(
        { aquarium_id: closedTank.id, description: 'אין אוויר' },
        adminUser,
        closedTank
      )
    ).rejects.toThrow(/אקווריום סגור/);

    await expect(
      createIssueReport(
        { aquarium_id: activeTank.id, description: 'אין אוויר' },
        unassignedStudent,
        activeTank
      )
    ).rejects.toThrow(/אין לך הרשאה/);

    await expect(
      createIssueReport(
        { aquarium_id: activeTank.id, description: '   ' },
        groupMember,
        activeTank
      )
    ).rejects.toThrow(/תיאור תקלה/);
  });

  it('detects active unscheduled aquariums with open or in_progress malfunctions (Spec §6.4)', () => {
    // 2026-12-07 is Monday (day 1)
    const mondayDateKey = '2026-12-07';
    const scheduledMondayTank: Aquarium = {
      ...activeTank,
      id: 'aq-mon',
      code_or_name: 'אקווריום מתוכנן לשני',
      schedule_days: [1],
    };
    const unscheduledOpenIssueTank: Aquarium = {
      ...activeTank,
      id: 'aq-unsched-1',
      code_or_name: 'אקווריום לא מתוכנן א׳',
      schedule_days: [0, 2, 4], // Not Monday
    };
    const unscheduledInProgressTank: Aquarium = {
      ...activeTank,
      id: 'aq-unsched-2',
      code_or_name: 'אקווריום לא מתוכנן ב׳',
      schedule_days: [3, 5],
    };
    const unscheduledResolvedOnlyTank: Aquarium = {
      ...activeTank,
      id: 'aq-unsched-resolved',
      code_or_name: 'אקווריום תקלה טופלה',
      schedule_days: [0],
    };

    const issues: IssueReport[] = [
      {
        id: 'iss-1',
        aquarium_id: scheduledMondayTank.id,
        reported_by_user_id: groupMember.uid,
        reported_by_name: groupMember.display_name,
        description: 'אין אוויר',
        reported_at: null,
        status: 'open',
        resolved_by_user_id: null,
        resolved_at: null,
        resolution_note: null,
      },
      {
        id: 'iss-2',
        aquarium_id: unscheduledOpenIssueTank.id,
        reported_by_user_id: groupMember.uid,
        reported_by_name: groupMember.display_name,
        description: 'המשאבה לא עובדת',
        reported_at: null,
        status: 'open',
        resolved_by_user_id: null,
        resolved_at: null,
        resolution_note: null,
      },
      {
        id: 'iss-3',
        aquarium_id: unscheduledInProgressTank.id,
        reported_by_user_id: leadStudent.uid,
        reported_by_name: leadStudent.display_name,
        description: 'אין מים',
        reported_at: null,
        status: 'in_progress',
        resolved_by_user_id: null,
        resolved_at: null,
        resolution_note: null,
      },
      {
        id: 'iss-4',
        aquarium_id: unscheduledResolvedOnlyTank.id,
        reported_by_user_id: leadStudent.uid,
        reported_by_name: leadStudent.display_name,
        description: 'אין אוויר',
        reported_at: null,
        status: 'resolved',
        resolved_by_user_id: teacherUser.uid,
        resolved_at: null,
        resolution_note: 'תוקן',
      },
      {
        id: 'iss-5',
        aquarium_id: closedTank.id,
        reported_by_user_id: leadStudent.uid,
        reported_by_name: leadStudent.display_name,
        description: 'תקלה ישנה',
        reported_at: null,
        status: 'open',
        resolved_by_user_id: null,
        resolved_at: null,
        resolution_note: null,
      },
    ];

    const unscheduled = getUnscheduledAquariumsWithOpenIssues(
      [
        scheduledMondayTank,
        unscheduledOpenIssueTank,
        unscheduledInProgressTank,
        unscheduledResolvedOnlyTank,
        closedTank,
      ],
      issues,
      mondayDateKey
    );

    expect(unscheduled.map((g) => g.aquarium.id)).toEqual([
      unscheduledOpenIssueTank.id,
      unscheduledInProgressTank.id,
    ]);
    expect(unscheduled[0].issues[0].description).toBe('המשאבה לא עובדת');
    expect(unscheduled[1].issues[0].status).toBe('in_progress');
  });
});
