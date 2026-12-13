import {
  BOOTSTRAP_ADMIN_EMAILS,
  DEFAULT_SYSTEM_SETTINGS,
  MAX_DAILY_FEEDINGS,
  type Aquarium,
  type AquariumMember,
  type IssueReport,
  type SystemSettings,
  type UnscheduledAquariumIssueGroup,
  type User,
  type UserRole,
} from '../types/models';
import { isScheduledForDate } from '../utils/israelTime';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeEmailList(emails: string[] | undefined | null): string[] {
  if (!Array.isArray(emails)) return [];
  return Array.from(
    new Set(
      emails
        .map((e) => (typeof e === 'string' ? normalizeEmail(e) : ''))
        .filter((e) => e.length > 0)
    )
  );
}

/** Israel weekend days: Friday (5) and Saturday (6) */
export const WEEKEND_DAYS = [5, 6] as const;

export function isWeekendOrHolidayAquarium(
  aquarium: Pick<Aquarium, 'schedule_days' | 'needs_holiday_care'>
): boolean {
  return Boolean(
    aquarium.needs_holiday_care ||
      (Array.isArray(aquarium.schedule_days) &&
        (aquarium.schedule_days.includes(5) ||
          aquarium.schedule_days.includes(6)))
  );
}

export function isBootstrapAdminEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length > 0 && BOOTSTRAP_ADMIN_EMAILS.includes(normalized);
}

export type PreapprovedRoleSettings = Pick<
  SystemSettings,
  'preapproved_admins' | 'preapproved_teachers'
> & {
  preapproved_duty?: string[];
};

/**
 * Resolves the initial role assigned to a user upon first sign-in.
 */
export function resolveInitialUserRole(
  email: string,
  settings?: PreapprovedRoleSettings | null
): UserRole {
  const normalized = normalizeEmail(email);
  if (!normalized) return 'student';

  if (isBootstrapAdminEmail(normalized)) {
    return 'admin';
  }

  const admins = normalizeEmailList(
    settings?.preapproved_admins ?? DEFAULT_SYSTEM_SETTINGS.preapproved_admins
  );
  if (admins.includes(normalized)) {
    return 'admin';
  }

  const teachers = normalizeEmailList(
    settings?.preapproved_teachers ?? DEFAULT_SYSTEM_SETTINGS.preapproved_teachers
  );
  if (teachers.includes(normalized)) {
    return 'teacher';
  }

  const duty = normalizeEmailList(
    settings?.preapproved_duty ?? DEFAULT_SYSTEM_SETTINGS.preapproved_duty
  );
  if (duty.includes(normalized)) {
    return 'duty';
  }

  return 'student';
}

/**
 * Computes the effective upgraded role for an existing user profile on sign-in.
 * Only elevates (never demotes) when email is a bootstrap admin or listed in preapproved lists.
 */
export function resolveEffectiveUpgradeRole(
  currentRole: UserRole,
  email: string,
  settings?: PreapprovedRoleSettings | null
): UserRole {
  const normalized = normalizeEmail(email);
  if (!normalized) return currentRole;

  const admins = normalizeEmailList(
    settings?.preapproved_admins ?? DEFAULT_SYSTEM_SETTINGS.preapproved_admins
  );
  if (isBootstrapAdminEmail(normalized) || admins.includes(normalized)) {
    return 'admin';
  }

  if (currentRole === 'student' || currentRole === 'duty') {
    const teachers = normalizeEmailList(
      settings?.preapproved_teachers ?? DEFAULT_SYSTEM_SETTINGS.preapproved_teachers
    );
    if (teachers.includes(normalized)) {
      return 'teacher';
    }
  }

  if (currentRole === 'student') {
    const duty = normalizeEmailList(
      settings?.preapproved_duty ?? DEFAULT_SYSTEM_SETTINGS.preapproved_duty
    );
    if (duty.includes(normalized)) {
      return 'duty';
    }
  }

  return currentRole;
}

export function isActiveUser(user: User | null | undefined): user is User {
  return Boolean(user && user.is_active);
}

export function isAquariumLead(
  aquarium: Pick<Aquarium, 'lead_student_id'>,
  uid: string
): boolean {
  return Boolean(uid && aquarium.lead_student_id === uid);
}

export function isAquariumMember(
  aquarium: Pick<Aquarium, 'lead_student_id' | 'member_ids'>,
  uid: string
): boolean {
  if (!uid) return false;
  return (
    aquarium.lead_student_id === uid ||
    (Array.isArray(aquarium.member_ids) && aquarium.member_ids.includes(uid))
  );
}

export function canViewAquarium(
  user: User | null | undefined,
  aquarium: Aquarium,
  settings: SystemSettings = DEFAULT_SYSTEM_SETTINGS
): boolean {
  if (!isActiveUser(user)) return false;
  if (user.role === 'admin' || user.role === 'teacher') return true;
  if (user.role === 'duty' && isWeekendOrHolidayAquarium(aquarium)) return true;
  if (settings.students_view_all_aquariums) return true;
  return isAquariumMember(aquarium, user.uid);
}

export function canCreateAquarium(user: User | null | undefined): boolean {
  return isActiveUser(user);
}

export function canEditAquarium(
  user: User | null | undefined,
  aquarium: Aquarium,
  settings: SystemSettings = DEFAULT_SYSTEM_SETTINGS
): boolean {
  if (!isActiveUser(user)) return false;
  if (user.role === 'admin') return true;
  if (aquarium.status !== 'active') return false;
  if (user.role === 'teacher') return true;
  if (isAquariumLead(aquarium, user.uid)) return true;
  if (settings.group_members_can_edit_aquarium && isAquariumMember(aquarium, user.uid)) {
    return true;
  }
  return false;
}

export function canManageAquariumMembers(
  user: User | null | undefined,
  aquarium: Aquarium
): boolean {
  if (!isActiveUser(user)) return false;
  if (user.role === 'admin') return true;
  if (aquarium.status !== 'active') return false;
  if (user.role === 'teacher') return true;
  return isAquariumLead(aquarium, user.uid);
}

export function canRemoveAquariumMembers(
  user: User | null | undefined,
  aquarium: Aquarium,
  settings: SystemSettings = DEFAULT_SYSTEM_SETTINGS
): boolean {
  if (!isActiveUser(user)) return false;
  if (user.role === 'admin') return true;
  if (aquarium.status !== 'active') return false;
  if (user.role === 'teacher') return true;
  if (isAquariumLead(aquarium, user.uid)) {
    return settings.lead_student_can_remove_members;
  }
  return false;
}

export function canCloseAquarium(
  user: User | null | undefined,
  aquarium: Aquarium
): boolean {
  if (!isActiveUser(user)) return false;
  if (aquarium.status !== 'active') return false;
  if (user.role === 'admin' || user.role === 'teacher') return true;
  return isAquariumLead(aquarium, user.uid);
}

export function canReopenAquarium(
  user: User | null | undefined,
  aquarium: Aquarium
): boolean {
  if (!isActiveUser(user)) return false;
  return (
    (user.role === 'admin' || user.role === 'teacher') &&
    aquarium.status === 'closed'
  );
}

export function canToggleAquariumActiveStatus(
  user: User | null | undefined
): boolean {
  return isActiveUser(user) && (user.role === 'admin' || user.role === 'teacher');
}

export function canEditTempCheckSetting(
  user: User | null | undefined
): boolean {
  return isActiveUser(user) && (user.role === 'admin' || user.role === 'teacher');
}

export function canDeleteAquarium(user: User | null | undefined): boolean {
  return isActiveUser(user) && user.role === 'admin';
}

export function canEditFeedingPlan(
  user: User | null | undefined,
  aquarium?: Pick<Aquarium, 'status'>
): boolean {
  if (!isActiveUser(user)) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'teacher') {
    return !aquarium || aquarium.status === 'active';
  }
  return false;
}

export function canEditDailyFeedingsCount(
  user: User | null | undefined
): boolean {
  return Boolean(
    isActiveUser(user) &&
      (user.role === 'admin' || isBootstrapAdminEmail(user.email))
  );
}

export function getAquariumDailyFeedingsCount(
  aquarium?: Pick<Aquarium, 'daily_feedings_count'> | null
): number {
  const raw = aquarium?.daily_feedings_count;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  const floored = Math.floor(raw);
  if (floored < 1) return 1;
  if (floored > MAX_DAILY_FEEDINGS) return MAX_DAILY_FEEDINGS;
  return floored;
}

export function canQuickLogCareWithoutQr(
  user: User | null | undefined,
  aquarium: Aquarium
): boolean {
  return Boolean(
    isActiveUser(user) &&
      (user.role === 'admin' ||
        user.role === 'teacher' ||
        user.role === 'duty') &&
      canLogCare(user, aquarium)
  );
}

export function canLogCare(
  user: User | null | undefined,
  aquarium: Aquarium
): boolean {
  if (!isActiveUser(user)) return false;
  if (aquarium.status !== 'active') return false;
  if (user.role === 'admin' || user.role === 'teacher') return true;
  if (user.role === 'duty' && isWeekendOrHolidayAquarium(aquarium)) return true;
  return isAquariumMember(aquarium, user.uid);
}

export function canReportIssue(
  user: User | null | undefined,
  aquarium: Aquarium
): boolean {
  if (!isActiveUser(user)) return false;
  if (aquarium.status !== 'active') return false;
  if (user.role === 'admin' || user.role === 'teacher') return true;
  if (user.role === 'duty' && isWeekendOrHolidayAquarium(aquarium)) return true;
  return isAquariumMember(aquarium, user.uid);
}

export function canAccessDutyView(user: User | null | undefined): boolean {
  return (
    isActiveUser(user) &&
    (user.role === 'duty' || user.role === 'teacher' || user.role === 'admin')
  );
}

export function canManageIssues(user: User | null | undefined): boolean {
  return isActiveUser(user) && (user.role === 'admin' || user.role === 'teacher');
}

export function canEditOrDeleteCareLogs(user: User | null | undefined): boolean {
  return isActiveUser(user) && user.role === 'admin';
}

export function canAccessDailyTracking(user: User | null | undefined): boolean {
  return isActiveUser(user) && (user.role === 'admin' || user.role === 'teacher');
}

export function canAccessAdminPortal(user: User | null | undefined): boolean {
  return isActiveUser(user) && user.role === 'admin';
}

/**
 * Resolves full AquariumMember objects (lead student first, then alphabetical in Hebrew).
 */
export function resolveAquariumMembers(
  aquarium: Pick<Aquarium, 'lead_student_id' | 'member_ids'>,
  usersSource: Map<string, User> | Record<string, User> | User[]
): AquariumMember[] {
  const map = new Map<string, User>();
  if (usersSource instanceof Map) {
    usersSource.forEach((u, k) => map.set(k, u));
  } else if (Array.isArray(usersSource)) {
    usersSource.forEach((u) => map.set(u.uid, u));
  } else {
    Object.entries(usersSource).forEach(([k, u]) => map.set(k, u));
  }

  const allIds = Array.from(
    new Set([aquarium.lead_student_id, ...(aquarium.member_ids ?? [])].filter(Boolean))
  );

  return allIds
    .map((uid): AquariumMember => {
      const found = map.get(uid);
      return {
        uid,
        display_name: found?.display_name ?? 'משתמש לא ידוע',
        email: found?.email ?? '',
        role: found?.role ?? 'student',
        is_active: found?.is_active ?? false,
        is_lead: uid === aquarium.lead_student_id,
      };
    })
    .sort((a, b) => {
      if (a.is_lead !== b.is_lead) return a.is_lead ? -1 : 1;
      return a.display_name.localeCompare(b.display_name, 'he');
    });
}

/**
 * Spec Section 6.4 Unscheduled Tank Malfunction Visibility Rule:
 * Returns active aquariums that are NOT scheduled for treatment on `dateKey`,
 * yet have at least one `open` or `in_progress` malfunction report.
 */
export function getUnscheduledAquariumsWithOpenIssues(
  aquariums: Aquarium[],
  issues: IssueReport[],
  dateKey: string
): UnscheduledAquariumIssueGroup[] {
  const activeIssuesByAquarium = new Map<string, IssueReport[]>();
  for (const issue of issues) {
    if (issue.status !== 'open' && issue.status !== 'in_progress') continue;
    const list = activeIssuesByAquarium.get(issue.aquarium_id) ?? [];
    list.push(issue);
    activeIssuesByAquarium.set(issue.aquarium_id, list);
  }

  const result: UnscheduledAquariumIssueGroup[] = [];
  for (const aquarium of aquariums) {
    if (aquarium.status !== 'active') continue;
    if (isScheduledForDate(aquarium.schedule_days, dateKey)) continue;
    const aqIssues = activeIssuesByAquarium.get(aquarium.id);
    if (aqIssues && aqIssues.length > 0) {
      result.push({ aquarium, issues: aqIssues });
    }
  }

  return result.sort((a, b) =>
    a.aquarium.code_or_name.localeCompare(b.aquarium.code_or_name, 'he')
  );
}
