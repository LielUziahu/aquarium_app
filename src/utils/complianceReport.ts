import {
  CLEANING_ACTION_TYPE,
  type Aquarium,
  type AquariumStatus,
  type CareLog,
  type IssueReport,
  type User,
} from '../types/models';
import {
  getAquariumDailyFeedingsCount,
  resolveAquariumMembers,
} from '../services/permissions';
import {
  getIsraelDateKey,
  isScheduledForDate,
  shiftIsraelDateKey,
  toJsDate,
} from './israelTime';

export type ComplianceWindowDays = 7 | 30;

export interface AquariumComplianceRow {
  aquariumId: string;
  codeOrName: string;
  location: string;
  purpose: string;
  actionType: string;
  status: AquariumStatus;
  leadStudentId: string;
  leadName: string;
  memberNames: string[];
  scheduleDays: number[];
  scheduledDaysCount: number;
  completedDaysCount: number;
  missedDaysCount: number;
  /** 0..100 integer, or null when scheduledDaysCount === 0 */
  completionRate: number | null;
  /** Consecutive missed scheduled days counting backward (excludes today if today is still pending) */
  currentMissedStreak: number;
  openIssuesCount: number;
  lastCareDateKey: string | null;
}

export interface ComplianceReportSummary {
  windowDays: ComplianceWindowDays;
  startDateKey: string;
  endDateKey: string;
  totalAquariums: number;
  /** Overall completion percentage (0..100 integer), or null if no scheduled days in window */
  averageCompletionRate: number | null;
  totalScheduled: number;
  totalCompleted: number;
  totalMissed: number;
  belowThresholdCount: number;
  totalOpenIssues: number;
}

export interface ComplianceReportResult {
  rows: AquariumComplianceRow[];
  summary: ComplianceReportSummary;
}

export interface BuildComplianceReportParams {
  aquariums: Aquarium[];
  careLogs: CareLog[];
  issues: IssueReport[];
  users: User[] | Map<string, User> | Record<string, User>;
  windowDays: ComplianceWindowDays;
  /** Defaults to today's Asia/Jerusalem date_key ('YYYY-MM-DD') */
  endDateKey?: string;
  /** Defaults to false (active aquariums only) */
  includeClosed?: boolean;
}

/**
 * Pure compliance calculator over a 7- or 30-day Asia/Jerusalem date window.
 * Never penalizes brand-new aquariums for scheduled days strictly before their created_at date.
 */
export function buildComplianceReport(
  params: BuildComplianceReportParams
): ComplianceReportResult {
  const {
    aquariums,
    careLogs,
    issues,
    users,
    windowDays,
    endDateKey,
    includeClosed = false,
  } = params;

  const todayKey = getIsraelDateKey();
  const resolvedEndDateKey = endDateKey?.trim() || todayKey;
  const startDateKey = shiftIsraelDateKey(resolvedEndDateKey, -(windowDays - 1));

  // Build ordered date keys [startDateKey .. resolvedEndDateKey]
  const windowDateKeys: string[] = [];
  for (let offset = 0; offset < windowDays; offset += 1) {
    windowDateKeys.push(shiftIsraelDateKey(startDateKey, offset));
  }

  // Index per-day feeding log counts & last care date per aquarium (ignoring cleaning logs)
  const logCountsByAquarium = new Map<string, Map<string, number>>();
  const lastCareByAquarium = new Map<string, string>();
  for (const log of careLogs) {
    if (!log.aquarium_id || !log.date_key) continue;
    const isCleaning =
      log.action_type === CLEANING_ACTION_TYPE || log.id.endsWith('__clean');
    if (isCleaning) continue;

    let dateCounts = logCountsByAquarium.get(log.aquarium_id);
    if (!dateCounts) {
      dateCounts = new Map<string, number>();
      logCountsByAquarium.set(log.aquarium_id, dateCounts);
    }
    dateCounts.set(log.date_key, (dateCounts.get(log.date_key) ?? 0) + 1);

    const prevLast = lastCareByAquarium.get(log.aquarium_id);
    if (!prevLast || log.date_key > prevLast) {
      lastCareByAquarium.set(log.aquarium_id, log.date_key);
    }
  }

  // Index active (open + in_progress) malfunction counts per aquarium
  const openIssuesByAquarium = new Map<string, number>();
  for (const issue of issues) {
    if (issue.status !== 'open' && issue.status !== 'in_progress') continue;
    openIssuesByAquarium.set(
      issue.aquarium_id,
      (openIssuesByAquarium.get(issue.aquarium_id) ?? 0) + 1
    );
  }

  const targetAquariums = includeClosed
    ? aquariums
    : aquariums.filter((aq) => aq.status === 'active');

  const rows: AquariumComplianceRow[] = targetAquariums.map((aquarium) => {
    const createdDate = toJsDate(aquarium.created_at);
    const createdDateKey = createdDate ? getIsraelDateKey(createdDate) : null;

    const scheduledKeys = windowDateKeys.filter((dk) => {
      if (createdDateKey && dk < createdDateKey) return false;
      return isScheduledForDate(aquarium.schedule_days, dk);
    });

    const dateCounts =
      logCountsByAquarium.get(aquarium.id) ?? new Map<string, number>();
    const dailyTarget = getAquariumDailyFeedingsCount(aquarium);
    const isDayCompleted = (dk: string): boolean =>
      (dateCounts.get(dk) ?? 0) >= dailyTarget;

    const scheduledDaysCount = scheduledKeys.length;
    const completedDaysCount = scheduledKeys.filter((dk) =>
      isDayCompleted(dk)
    ).length;
    const missedDaysCount = scheduledDaysCount - completedDaysCount;
    const completionRate =
      scheduledDaysCount === 0
        ? null
        : Math.round((completedDaysCount / scheduledDaysCount) * 100);

    // Count consecutive missed scheduled days walking backward.
    // Fair rule: if the newest scheduled date is today (day still in progress) and
    // it is not yet completed, don't penalize today in the missed streak; if today IS
    // completed, the missed streak resets to 0 immediately.
    let currentMissedStreak = 0;
    for (let i = scheduledKeys.length - 1; i >= 0; i -= 1) {
      const dk = scheduledKeys[i];
      const done = isDayCompleted(dk);
      if (done) {
        break;
      }
      if (dk === todayKey && resolvedEndDateKey === todayKey) {
        continue;
      }
      currentMissedStreak += 1;
    }

    const members = resolveAquariumMembers(aquarium, users);
    const lead = members.find((m) => m.is_lead);
    const leadName = lead?.display_name ?? 'לא שויך';
    const memberNames = members.map((m) => m.display_name);

    return {
      aquariumId: aquarium.id,
      codeOrName: aquarium.code_or_name,
      location: aquarium.location?.trim() ?? '',
      purpose: aquarium.purpose,
      actionType: aquarium.action_type,
      status: aquarium.status,
      leadStudentId: aquarium.lead_student_id,
      leadName,
      memberNames,
      scheduleDays: aquarium.schedule_days,
      scheduledDaysCount,
      completedDaysCount,
      missedDaysCount,
      completionRate,
      currentMissedStreak,
      openIssuesCount: openIssuesByAquarium.get(aquarium.id) ?? 0,
      lastCareDateKey: lastCareByAquarium.get(aquarium.id) ?? null,
    };
  });

  // Sort: lowest completion rate first (nulls last), then open issues desc, then Hebrew name.
  rows.sort((a, b) => {
    if (a.completionRate === null && b.completionRate !== null) return 1;
    if (a.completionRate !== null && b.completionRate === null) return -1;
    if (a.completionRate !== null && b.completionRate !== null && a.completionRate !== b.completionRate) {
      return a.completionRate - b.completionRate;
    }
    if (a.openIssuesCount !== b.openIssuesCount) {
      return b.openIssuesCount - a.openIssuesCount;
    }
    return a.codeOrName.localeCompare(b.codeOrName, 'he', { numeric: true });
  });

  let totalScheduled = 0;
  let totalCompleted = 0;
  let totalMissed = 0;
  let belowThresholdCount = 0;
  let totalOpenIssues = 0;

  for (const row of rows) {
    totalScheduled += row.scheduledDaysCount;
    totalCompleted += row.completedDaysCount;
    totalMissed += row.missedDaysCount;
    totalOpenIssues += row.openIssuesCount;
    if (row.completionRate !== null && row.completionRate < 80) {
      belowThresholdCount += 1;
    }
  }

  const averageCompletionRate =
    totalScheduled > 0
      ? Math.round((totalCompleted / totalScheduled) * 100)
      : null;

  return {
    rows,
    summary: {
      windowDays,
      startDateKey,
      endDateKey: resolvedEndDateKey,
      totalAquariums: rows.length,
      averageCompletionRate,
      totalScheduled,
      totalCompleted,
      totalMissed,
      belowThresholdCount,
      totalOpenIssues,
    },
  };
}
