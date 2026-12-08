import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Fish,
  LayoutGrid,
  Shield,
  Sparkles,
  Thermometer,
  Users,
  Wrench,
} from 'lucide-react';
import type { Aquarium, CareLog, IssueReport, User } from '../../types/models';
import { getAquariumDailyFeedingsCount, isCleaningCareLog } from '../../services';
import { evaluateTemperatureRange } from '../../utils/tempRange';
import {
  formatIsraelDateTime,
  formatIsraelDateWithDay,
  formatIsraelTime,
  getIsraelDateKey,
  isScheduledForDate,
  toMillis,
} from '../../utils/israelTime';
import { EmptyState, IssueStatusBadge, PurposeBadge } from '../../components/common';
import type { AdminNavigationOptions, AdminTabId } from './adminTypes';

interface AdminOverviewTabProps {
  aquariums: Aquarium[];
  users: User[];
  careLogs: CareLog[];
  issues: IssueReport[];
  usersById: Record<string, User>;
  aquariumsById: Record<string, Aquarium>;
  onNavigateTab: (tab: AdminTabId, options?: AdminNavigationOptions) => void;
}

export function AdminOverviewTab({
  aquariums,
  users,
  careLogs,
  issues,
  usersById,
  aquariumsById,
  onNavigateTab,
}: AdminOverviewTabProps) {
  const todayKey = getIsraelDateKey();

  const stats = useMemo(() => {
    const activeAquariums = aquariums.filter((aq) => aq.status === 'active');
    const closedAquariumsCount = aquariums.length - activeAquariums.length;

    const scheduledToday = activeAquariums.filter((aq) =>
      isScheduledForDate(aq.schedule_days, todayKey)
    );

    const todayLogsCountByAquarium: Record<string, number> = {};
    for (const log of careLogs) {
      if (log.date_key === todayKey && !isCleaningCareLog(log)) {
        todayLogsCountByAquarium[log.aquarium_id] =
          (todayLogsCountByAquarium[log.aquarium_id] ?? 0) + 1;
      }
    }

    const completedScheduledToday = scheduledToday.filter(
      (aq) =>
        (todayLogsCountByAquarium[aq.id] ?? 0) >=
        getAquariumDailyFeedingsCount(aq)
    );
    const pendingScheduledToday = scheduledToday.filter(
      (aq) =>
        (todayLogsCountByAquarium[aq.id] ?? 0) <
        getAquariumDailyFeedingsCount(aq)
    );

    const completionRate =
      scheduledToday.length > 0
        ? Math.round((completedScheduledToday.length / scheduledToday.length) * 100)
        : 100;

    const openIssues = issues.filter((issue) => issue.status === 'open');
    const inProgressIssues = issues.filter((issue) => issue.status === 'in_progress');
    const unresolvedIssues = [...openIssues, ...inProgressIssues].sort(
      (a, b) => toMillis(b.reported_at) - toMillis(a.reported_at)
    );

    const activeUsers = users.filter((u) => u.is_active);
    const activeAdmins = activeUsers.filter((u) => u.role === 'admin').length;
    const activeTeachers = activeUsers.filter((u) => u.role === 'teacher').length;
    const activeDuty = activeUsers.filter((u) => u.role === 'duty').length;
    const activeStudents = activeUsers.filter((u) => u.role === 'student').length;
    const inactiveUsersCount = users.length - activeUsers.length;

    const recentCareLogs = [...careLogs]
      .sort((a, b) => toMillis(b.performed_at) - toMillis(a.performed_at))
      .slice(0, 10);

    return {
      activeAquariumsCount: activeAquariums.length,
      closedAquariumsCount,
      scheduledTodayCount: scheduledToday.length,
      completedScheduledCount: completedScheduledToday.length,
      pendingScheduledToday,
      todayLogsCountByAquarium,
      completionRate,
      openIssuesCount: openIssues.length,
      inProgressIssuesCount: inProgressIssues.length,
      unresolvedIssues,
      activeUsersCount: activeUsers.length,
      activeAdmins,
      activeTeachers,
      activeDuty,
      activeStudents,
      inactiveUsersCount,
      recentCareLogs,
    };
  }, [aquariums, users, careLogs, issues, todayKey]);

  return (
    <div dir="rtl" className="space-y-6 text-right">
      {/* Date context bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200/80 bg-gradient-to-l from-teal-50 via-cyan-50/70 to-white px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
          <p className="text-sm font-semibold text-teal-950">
            נתונים בזמן אמת • {formatIsraelDateWithDay(todayKey)} (שעון ישראל)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/board"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-200 bg-white px-3 py-1.5 text-xs font-bold text-cyan-900 shadow-sm transition hover:bg-cyan-50"
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            לוח חדרים
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            to="/duty"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 shadow-sm transition hover:bg-amber-50"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            תצוגת תורן סופ״ש וחגים
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            to="/compliance"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800 shadow-sm transition hover:bg-indigo-50"
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            דוח עמידה בטיפולים (7 / 30 יום)
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            to="/daily"
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-white px-3 py-1.5 text-xs font-bold text-teal-800 shadow-sm transition hover:bg-teal-50"
          >
            טבלת מעקב יומי
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {/* KPI 1: Active Aquariums */}
        <button
          type="button"
          onClick={() => onNavigateTab('aquariums')}
          className="card group flex flex-col justify-between p-5 text-right transition hover:border-teal-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-600">אקווריומים פעילים</span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 transition group-hover:bg-teal-100">
              <Fish className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-4">
            <p className="text-3xl font-extrabold text-slate-900">
              {stats.activeAquariumsCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              מתוכם {stats.scheduledTodayCount} מתוכננים להיום • {stats.closedAquariumsCount} סגורים
            </p>
          </div>
        </button>

        {/* KPI 2: Today's Completion Rate */}
        <div className="card flex flex-col justify-between p-5 text-right">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-600">אחוז ביצוע להיום</span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-4">
            <p className="text-3xl font-extrabold text-emerald-700">
              {stats.scheduledTodayCount > 0 ? `${stats.completionRate}%` : 'אין מתוכננים'}
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{
                  width: `${stats.scheduledTodayCount > 0 ? stats.completionRate : 0}%`,
                }}
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              בוצעו {stats.completedScheduledCount} מתוך {stats.scheduledTodayCount} אקווריומים
            </p>
          </div>
        </div>

        {/* KPI 3: Open / Unresolved Malfunctions */}
        <button
          type="button"
          onClick={() => onNavigateTab('logs', { logsSubTab: 'issues' })}
          className={`card group flex flex-col justify-between p-5 text-right transition hover:shadow-md ${
            stats.unresolvedIssues.length > 0
              ? 'border-rose-200 bg-rose-50/30 hover:border-rose-300'
              : 'hover:border-teal-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-600">תקלות פתוחות</span>
            <span
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                stats.unresolvedIssues.length > 0
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-4">
            <p
              className={`text-3xl font-extrabold ${
                stats.unresolvedIssues.length > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {stats.unresolvedIssues.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {stats.openIssuesCount} פתוחות • {stats.inProgressIssuesCount} בטיפול
            </p>
          </div>
        </button>

        {/* KPI 4: Pending Treatments Today */}
        <div className="card flex flex-col justify-between p-5 text-right">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-600">טיפולים ממתינים להיום</span>
            <span
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                stats.pendingScheduledToday.length > 0
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              <Clock className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-4">
            <p
              className={`text-3xl font-extrabold ${
                stats.pendingScheduledToday.length > 0
                  ? 'text-amber-700'
                  : 'text-emerald-700'
              }`}
            >
              {stats.pendingScheduledToday.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {stats.pendingScheduledToday.length === 0
                ? 'כל האקווריומים המתוכננים טופלו'
                : 'אקווריומים מתוכננים שטרם בוצע בהם טיפול'}
            </p>
          </div>
        </div>

        {/* KPI 5: Active Users by Role */}
        <button
          type="button"
          onClick={() => onNavigateTab('users')}
          className="card group flex flex-col justify-between p-5 text-right transition hover:border-indigo-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-600">משתמשים פעילים לפי תפקיד</span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 transition group-hover:bg-indigo-100">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-extrabold text-slate-900">
              {stats.activeUsersCount}{' '}
              <span className="text-xs font-medium text-slate-500">פעילים</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
              <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-indigo-800">
                מנהלים: {stats.activeAdmins}
              </span>
              <span className="rounded-lg bg-teal-50 px-2 py-0.5 text-teal-800">
                מורים: {stats.activeTeachers}
              </span>
              <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-amber-900">
                תורנים: {stats.activeDuty}
              </span>
              <span className="rounded-lg bg-sky-50 px-2 py-0.5 text-sky-800">
                תלמידים: {stats.activeStudents}
              </span>
            </div>
            {stats.inactiveUsersCount > 0 && (
              <p className="mt-1 text-[11px] text-slate-400">
                ({stats.inactiveUsersCount} מושבתים)
              </p>
            )}
          </div>
        </button>
      </div>

      {/* Pending scheduled aquariums today banner (if any) */}
      {stats.pendingScheduledToday.length > 0 && (
        <div className="card border-amber-200 bg-amber-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-700" aria-hidden="true" />
              <h3 className="text-sm font-bold text-amber-950">
                אקווריומים הממתינים לטיפול היום ({stats.pendingScheduledToday.length})
              </h3>
            </div>
            <Link
              to="/daily"
              className="text-xs font-bold text-amber-800 underline-offset-2 hover:underline"
            >
              מעבר לטבלת המעקב היומי
            </Link>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {stats.pendingScheduledToday.slice(0, 12).map((aq) => {
              const leadName = usersById[aq.lead_student_id]?.display_name || 'ללא אחראי';
              const dailyTarget = getAquariumDailyFeedingsCount(aq);
              const doneToday = stats.todayLogsCountByAquarium[aq.id] ?? 0;
              return (
                <Link
                  key={aq.id}
                  to={`/aquariums/${aq.id}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:border-amber-400 hover:bg-amber-50"
                >
                  <span className="font-bold text-slate-900">{aq.code_or_name}</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-teal-700">
                    {aq.action_type}
                    {dailyTarget > 1 ? ` (${doneToday}/${dailyTarget})` : ''}
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500">{leadName}</span>
                </Link>
              );
            })}
            {stats.pendingScheduledToday.length > 12 && (
              <span className="inline-flex items-center rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900">
                ועוד {stats.pendingScheduledToday.length - 12}...
              </span>
            )}
          </div>
        </div>
      )}

      {/* Two live feeds side by side */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Live Feed 1: Open / In-Progress Malfunctions */}
        <section className="card flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  תקלות פתוחות ובטיפול
                </h2>
                <p className="text-xs text-slate-500">
                  עדכון חי מכלל האקווריומים (כולל לא מתוכננים להיום)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('logs', { logsSubTab: 'issues' })}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-50"
            >
              כל התקלות
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 p-2">
            {stats.unresolvedIssues.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<CheckCircle2 className="h-6 w-6 text-emerald-600" aria-hidden="true" />}
                  title="אין תקלות פתוחות כרגע"
                  description="כל התקלות שדווחו טופלו ונסגרו. תקלות חדשות יופיעו כאן אוטומטית בזמן אמת."
                />
              </div>
            ) : (
              stats.unresolvedIssues.slice(0, 8).map((issue) => {
                const aq = aquariumsById[issue.aquarium_id];
                const isScheduledToday = aq
                  ? aq.status === 'active' && isScheduledForDate(aq.schedule_days, todayKey)
                  : false;

                return (
                  <div
                    key={issue.id}
                    className="flex flex-col gap-2.5 rounded-xl p-3.5 transition hover:bg-slate-50/90 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/aquariums/${issue.aquarium_id}`}
                          className="text-sm font-bold text-slate-900 hover:text-teal-700 hover:underline"
                        >
                          {aq?.code_or_name ?? issue.aquarium_id}
                        </Link>
                        {aq?.purpose && <PurposeBadge purpose={aq.purpose} />}
                        <IssueStatusBadge status={issue.status} />
                        {aq && !isScheduledToday && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                            לא מתוכנן להיום
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-800 leading-relaxed">
                        {issue.description}
                      </p>
                      <p className="text-xs text-slate-500">
                        דווח על ידי{' '}
                        <span className="font-semibold text-slate-700">
                          {issue.reported_by_name}
                        </span>{' '}
                        • {formatIsraelDateTime(issue.reported_at)}
                      </p>
                    </div>

                    <div className="shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateTab('logs', {
                            logsSubTab: 'issues',
                            issueId: issue.id,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700"
                      >
                        טפל בתקלה
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Live Feed 2: Recent Care Activity */}
        <section className="card flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
                <Activity className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  פעילות טיפולים אחרונה
                </h2>
                <p className="text-xs text-slate-500">
                  האכלות וטיפולים שתועדו לאחרונה במערכת
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('logs', { logsSubTab: 'care_logs' })}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-50"
            >
              ליומן המלא
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 p-2">
            {stats.recentCareLogs.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<Activity className="h-6 w-6 text-teal-600" aria-hidden="true" />}
                  title="טרם תועדה פעילות"
                  description="לאחר שתלמידים או מורים יסרקו קוד QR ויאשרו טיפול, הרשומות יופיעו כאן בזמן אמת."
                />
              </div>
            ) : (
              stats.recentCareLogs.map((log) => {
                const aq = aquariumsById[log.aquarium_id];
                const isToday = log.date_key === todayKey;
                const isCleaning = isCleaningCareLog(log);
                const hasTemp =
                  typeof log.temperature_c === 'number' &&
                  Number.isFinite(log.temperature_c);
                const tempStatus = hasTemp
                  ? evaluateTemperatureRange(log.temperature_c, aq)
                  : null;

                return (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 rounded-xl p-3.5 transition hover:bg-slate-50/90"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/aquariums/${log.aquarium_id}`}
                          className="text-sm font-bold text-slate-900 hover:text-teal-700 hover:underline"
                        >
                          {aq?.code_or_name ?? log.aquarium_id}
                        </Link>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                            isCleaning
                              ? 'border-cyan-200 bg-cyan-50 text-cyan-900'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {isCleaning && (
                            <Sparkles className="h-3 w-3 text-cyan-700" aria-hidden="true" />
                          )}
                          {log.action_type}
                        </span>
                        {hasTemp && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                              tempStatus?.outOfRange
                                ? 'border-rose-300 bg-rose-100 text-rose-900'
                                : 'border-teal-200 bg-teal-50 text-teal-900'
                            }`}
                          >
                            <Thermometer className="h-3 w-3" aria-hidden="true" />
                            <span dir="ltr">{log.temperature_c}°C</span>
                            {tempStatus?.outOfRange && <span>חריגה!</span>}
                          </span>
                        )}
                        {log.updated_by_admin_id && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                            <Shield className="h-3 w-3" aria-hidden="true" />
                            עודכן ע״י מנהל
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600">
                        בוצע על ידי{' '}
                        <span className="font-semibold text-slate-800">
                          {log.user_display_name}
                        </span>
                        {log.note && (
                          <>
                            {' '}
                            • <span className="text-slate-700">הערה: {log.note}</span>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="shrink-0 text-left">
                      <span
                        className={`inline-block rounded-lg px-2 py-1 text-xs font-semibold ${
                          isToday
                            ? 'bg-teal-50 text-teal-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isToday
                          ? `היום ${formatIsraelTime(log.performed_at)}`
                          : formatIsraelDateTime(log.performed_at)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
