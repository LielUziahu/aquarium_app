import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  History,
  MapPin,
  Search,
  TrendingDown,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  subscribeAllAquariums,
  subscribeAllCareLogs,
  subscribeOpenIssues,
  subscribeUsers,
} from '../services';
import type { Aquarium, CareLog, IssueReport, User } from '../types/models';
import {
  buildComplianceReport,
  type ComplianceWindowDays,
} from '../utils/complianceReport';
import { buildComplianceCsv, downloadCsv } from '../utils/csvExport';
import { formatIsraelShortDate, getIsraelDateKey } from '../utils/israelTime';
import {
  AquariumThumbnail,
  EmptyState,
  ErrorAlert,
  LoadingSpinner,
  LocationBadge,
  PhotoLightboxModal,
  PurposeBadge,
  useToast,
} from '../components/common';

function getProgressBarColor(rate: number | null): string {
  if (rate === null) return 'bg-slate-300';
  if (rate >= 90) return 'bg-emerald-500';
  if (rate >= 80) return 'bg-teal-600';
  if (rate >= 60) return 'bg-amber-500';
  return 'bg-rose-500';
}

function getRateBadgeClasses(rate: number | null): string {
  if (rate === null) {
    return 'border-slate-200 bg-slate-100 text-slate-600';
  }
  if (rate >= 90) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
  if (rate >= 80) {
    return 'border-teal-200 bg-teal-50 text-teal-800';
  }
  if (rate >= 60) {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  return 'border-rose-200 bg-rose-50 text-rose-800';
}

export function ComplianceReportPage() {
  const { systemSettings } = useAuth();
  const { showToast } = useToast();

  const [windowDays, setWindowDays] = useState<ComplianceWindowDays>(7);
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [onlyBelow80, setOnlyBelow80] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [aquariums, setAquariums] = useState<Aquarium[]>([]);
  const [careLogs, setCareLogs] = useState<CareLog[]>([]);
  const [openIssues, setOpenIssues] = useState<IssueReport[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  const todayKey = getIsraelDateKey();

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubAq = subscribeAllAquariums(
      (list) => {
        setAquariums(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubLogs = subscribeAllCareLogs(
      (logs) => setCareLogs(logs),
      (err) => setError(err.message),
      2000
    );

    const unsubIssues = subscribeOpenIssues(
      (issues) => setOpenIssues(issues),
      (err) => setError(err.message)
    );

    const unsubUsers = subscribeUsers(
      (list) => setUsers(list),
      () => {
        // Non-fatal
      }
    );

    return () => {
      unsubAq();
      unsubLogs();
      unsubIssues();
      unsubUsers();
    };
  }, []);

  const availableLocations = useMemo(() => {
    const set = new Set<string>(systemSettings.locations ?? []);
    aquariums.forEach((aq) => {
      if (aq.status === 'active' && aq.location?.trim()) {
        set.add(aq.location.trim());
      }
    });
    return Array.from(set);
  }, [systemSettings.locations, aquariums]);

  const aquariumsById = useMemo(() => {
    const map = new Map<string, Aquarium>();
    aquariums.forEach((aq) => map.set(aq.id, aq));
    return map;
  }, [aquariums]);

  const report = useMemo(
    () =>
      buildComplianceReport({
        aquariums,
        careLogs,
        issues: openIssues,
        users,
        windowDays,
        endDateKey: todayKey,
      }),
    [aquariums, careLogs, openIssues, users, windowDays, todayKey]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.rows.filter((row) => {
      if (locationFilter !== 'all' && row.location !== locationFilter) {
        return false;
      }
      if (
        onlyBelow80 &&
        (row.completionRate === null || row.completionRate >= 80)
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        row.codeOrName,
        row.location,
        row.purpose,
        row.leadName,
        ...row.memberNames,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [report.rows, locationFilter, onlyBelow80, searchQuery]);

  // Compute displayed KPI cards over the room-scoped rows (so filtering by room updates KPIs cleanly)
  const scopedSummary = useMemo(() => {
    const roomRows =
      locationFilter === 'all'
        ? report.rows
        : report.rows.filter((r) => r.location === locationFilter);

    let totalScheduled = 0;
    let totalCompleted = 0;
    let totalMissed = 0;
    let belowThresholdCount = 0;
    let totalOpenIssues = 0;

    for (const row of roomRows) {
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
      totalAquariums: roomRows.length,
      averageCompletionRate,
      totalScheduled,
      totalCompleted,
      totalMissed,
      belowThresholdCount,
      totalOpenIssues,
    };
  }, [report.rows, locationFilter]);

  const handleExportCsv = () => {
    if (filteredRows.length === 0) {
      showToast('אין שורות לייצוא בסינון הנוכחי', 'warning');
      return;
    }
    const csv = buildComplianceCsv(filteredRows, windowDays);
    downloadCsv(`דוח_עמידה_${windowDays}_ימים_${todayKey}.csv`, csv);
    showToast('דוח העמידה יוצא בהצלחה לקובץ CSV', 'success');
  };

  return (
    <div dir="rtl" className="space-y-6 text-right">
      {/* Header & Window Toggle + Export */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              דוח עמידה בטיפולים
            </h1>
            <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800 ring-1 ring-inset ring-teal-200">
              {windowDays === 7 ? 'שבועי' : 'חודשי'}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            טווח תאריכים: {formatIsraelShortDate(report.summary.startDateKey)} עד{' '}
            {formatIsraelShortDate(report.summary.endDateKey)} (לפי שעון ישראל)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="בחירת טווח ימים לדוח"
            className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/75 p-1"
          >
            <button
              type="button"
              onClick={() => setWindowDays(7)}
              className={`rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
                windowDays === 7
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 ימים אחרונים
            </button>
            <button
              type="button"
              onClick={() => setWindowDays(30)}
              className={`rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
                windowDays === 30
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              30 ימים אחרונים
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || filteredRows.length === 0}
            className="btn-primary py-2.5 px-4 text-xs"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            ייצוא דוח CSV
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4 border-teal-200/80 bg-teal-50/30">
          <div className="text-xs font-semibold text-teal-900">
            שיעור עמידה ממוצע
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-teal-800">
              {scopedSummary.averageCompletionRate !== null
                ? `${scopedSummary.averageCompletionRate}%`
                : '—'}
            </span>
            <BarChart3 className="h-5 w-5 text-teal-600" aria-hidden="true" />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            מתוך {scopedSummary.totalAquariums} אקווריומים פעילים
          </div>
        </div>

        <div className="card p-4">
          <div className="text-xs font-semibold text-slate-500">
            טיפולים שבוצעו / מתוכננים
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {scopedSummary.totalCompleted} / {scopedSummary.totalScheduled}
            </span>
            <CheckCircle2
              className="h-5 w-5 text-emerald-600"
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            הוחמצו: {scopedSummary.totalMissed} ימי טיפול
          </div>
        </div>

        <div
          className={`card p-4 ${
            scopedSummary.belowThresholdCount > 0
              ? 'border-amber-300 bg-amber-50/40'
              : ''
          }`}
        >
          <div className="text-xs font-semibold text-amber-900">
            מתחת ל-80% עמידה
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span
              className={`text-3xl font-extrabold ${
                scopedSummary.belowThresholdCount > 0
                  ? 'text-amber-700'
                  : 'text-emerald-700'
              }`}
            >
              {scopedSummary.belowThresholdCount}
            </span>
            <TrendingDown
              className={`h-5 w-5 ${
                scopedSummary.belowThresholdCount > 0
                  ? 'text-amber-600'
                  : 'text-slate-300'
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            דורשים תשומת לב ומעקב
          </div>
        </div>

        <div
          className={`card p-4 ${
            scopedSummary.totalOpenIssues > 0
              ? 'border-rose-300 bg-rose-50/40'
              : ''
          }`}
        >
          <div className="text-xs font-semibold text-rose-900">
            תקלות פתוחות כעת
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span
              className={`text-3xl font-extrabold ${
                scopedSummary.totalOpenIssues > 0
                  ? 'text-rose-600'
                  : 'text-emerald-700'
              }`}
            >
              {scopedSummary.totalOpenIssues}
            </span>
            <AlertTriangle
              className={`h-5 w-5 ${
                scopedSummary.totalOpenIssues > 0
                  ? 'text-rose-600'
                  : 'text-slate-300'
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            פתוחות או בטיפול
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row">
          <div className="relative flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש לפי אקווריום, מיקום או תלמיד..."
              aria-label="חיפוש בדוח עמידה"
              className="input-field pr-10"
            />
          </div>

          <div className="relative sm:w-56">
            <MapPin
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-700"
              aria-hidden="true"
            />
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="סינון דוח לפי מיקום או חדר"
              className="input-field pr-9"
            >
              <option value="all">כל המיקומים / חדרים</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOnlyBelow80((prev) => !prev)}
          aria-pressed={onlyBelow80}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border-2 px-4 py-2 text-xs font-bold transition ${
            onlyBelow80
              ? 'border-amber-500 bg-amber-500 text-white shadow-sm'
              : 'border-amber-200 bg-amber-50 text-amber-900 hover:border-amber-400'
          }`}
        >
          <TrendingDown className="h-4 w-4" aria-hidden="true" />
          מתחת ל-80% בלבד ({scopedSummary.belowThresholdCount})
        </button>
      </div>

      {error && <ErrorAlert title="שגיאה בטעינת דוח העמידה" message={error} />}

      {loading ? (
        <LoadingSpinner label="מחשב נתוני עמידה בטיפולים..." />
      ) : filteredRows.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
          title="אין נתונים להצגה בסינון הנוכחי"
          description={
            onlyBelow80
              ? 'כל האקווריומים בסינון הנוכחי עומדים ביעד של 80% ומעלה!'
              : 'נסו לנקות את מילות החיפוש או לשנות את סינון המיקום.'
          }
          action={
            (onlyBelow80 || locationFilter !== 'all' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setOnlyBelow80(false);
                  setLocationFilter('all');
                  setSearchQuery('');
                }}
                className="btn-secondary"
              >
                איפוס סינון
              </button>
            )
          }
        />
      ) : (
        <>
          {/* Desktop RTL Compliance Table */}
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-extrabold text-slate-600">
                    <th scope="col" className="px-4 py-3.5">
                      אקווריום ומיקום
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      אחראי / קבוצה
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      ימים מתוכננים
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      בוצעו
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      הוחמצו
                    </th>
                    <th scope="col" className="px-4 py-3.5 min-w-[180px]">
                      אחוז עמידה
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      רצף אי-ביצוע / תקלות
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      היסטוריה
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => {
                    const aq = aquariumsById.get(row.aquariumId);
                    const extraMembers = row.memberNames.filter(
                      (name) => name !== row.leadName
                    );
                    return (
                      <tr
                        key={row.aquariumId}
                        className={`transition hover:bg-teal-50/30 ${
                          row.completionRate !== null && row.completionRate < 80
                            ? 'bg-amber-50/20'
                            : 'bg-white'
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-start gap-3">
                            <AquariumThumbnail
                              photoUrl={aq?.photo_data_url}
                              name={row.codeOrName}
                              size="sm"
                              onClick={
                                aq?.photo_data_url
                                  ? () =>
                                      setLightboxPhoto({
                                        url: aq.photo_data_url!,
                                        title: row.codeOrName,
                                        subtitle: row.location || undefined,
                                      })
                                  : undefined
                              }
                            />
                            <div className="min-w-0">
                              <Link
                                to={`/aquariums/${row.aquariumId}`}
                                className="font-extrabold text-teal-800 hover:underline"
                              >
                                {row.codeOrName}
                              </Link>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                <LocationBadge location={row.location} />
                                {row.purpose && (
                                  <PurposeBadge purpose={row.purpose} />
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="font-bold text-slate-800">
                            {row.leadName}
                          </div>
                          {extraMembers.length > 0 && (
                            <div className="mt-0.5 text-xs text-slate-500">
                              {extraMembers.join(', ')}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top font-bold text-slate-700">
                          {row.scheduledDaysCount}
                        </td>

                        <td className="px-4 py-3.5 align-top font-bold text-emerald-700">
                          {row.completedDaysCount}
                        </td>

                        <td className="px-4 py-3.5 align-top font-bold text-rose-700">
                          {row.missedDaysCount}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {row.completionRate === null ? (
                            <span className="text-xs font-medium text-slate-400">
                              אין ימים מתוכננים
                            </span>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${getRateBadgeClasses(
                                    row.completionRate
                                  )}`}
                                >
                                  {row.completionRate}%
                                </span>
                                {row.lastCareDateKey && (
                                  <span className="text-[11px] text-slate-400">
                                    אחרון:{' '}
                                    {formatIsraelShortDate(row.lastCareDateKey)}
                                  </span>
                                )}
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className={`h-full rounded-full transition-all ${getProgressBarColor(
                                    row.completionRate
                                  )}`}
                                  style={{ width: `${row.completionRate}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top space-y-1.5">
                          {row.currentMissedStreak > 0 && (
                            <div>
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                                רצף החמצה: {row.currentMissedStreak} ימים
                              </span>
                            </div>
                          )}
                          {row.openIssuesCount > 0 && (
                            <div>
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                                <AlertTriangle
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                {row.openIssuesCount} תקלות פתוחות
                              </span>
                            </div>
                          )}
                          {row.currentMissedStreak === 0 &&
                            row.openIssuesCount === 0 && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                                <CheckCircle2
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                תקין
                              </span>
                            )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <Link
                            to={`/aquariums/${row.aquariumId}/history`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
                          >
                            <History className="h-3.5 w-3.5" aria-hidden="true" />
                            היסטוריה
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards View */}
          <div className="space-y-3 md:hidden">
            {filteredRows.map((row) => {
              const aq = aquariumsById.get(row.aquariumId);
              return (
                <article key={row.aquariumId} className="card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <AquariumThumbnail
                        photoUrl={aq?.photo_data_url}
                        name={row.codeOrName}
                        size="sm"
                        onClick={
                          aq?.photo_data_url
                            ? () =>
                                setLightboxPhoto({
                                  url: aq.photo_data_url!,
                                  title: row.codeOrName,
                                  subtitle: row.location || undefined,
                                })
                            : undefined
                        }
                      />
                      <div className="min-w-0 space-y-1">
                        <Link
                          to={`/aquariums/${row.aquariumId}`}
                          className="block truncate text-base font-extrabold text-teal-800"
                        >
                          {row.codeOrName}
                        </Link>
                        <div className="flex flex-wrap gap-1">
                          <LocationBadge location={row.location} />
                          {row.purpose && <PurposeBadge purpose={row.purpose} />}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${getRateBadgeClasses(
                        row.completionRate
                      )}`}
                    >
                      {row.completionRate !== null
                        ? `${row.completionRate}%`
                        : 'אין ימים'}
                    </span>
                  </div>

                {row.completionRate !== null && (
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${getProgressBarColor(
                        row.completionRate
                      )}`}
                      style={{ width: `${row.completionRate}%` }}
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                  <div>
                    <div className="text-slate-500">מתוכננים</div>
                    <div className="font-extrabold text-slate-900">
                      {row.scheduledDaysCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">בוצעו</div>
                    <div className="font-extrabold text-emerald-700">
                      {row.completedDaysCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">הוחמצו</div>
                    <div className="font-extrabold text-rose-700">
                      {row.missedDaysCount}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    אחראי: {row.leadName}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {row.currentMissedStreak > 0 && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">
                        רצף החמצה: {row.currentMissedStreak}
                      </span>
                    )}
                    {row.openIssuesCount > 0 && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 font-bold text-rose-800">
                        {row.openIssuesCount} תקלות
                      </span>
                    )}
                  </div>
                </div>

                <Link
                  to={`/aquariums/${row.aquariumId}/history`}
                  className="btn-secondary w-full py-2 text-xs"
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  צפייה בהיסטוריית האקווריום
                </Link>
              </article>
              );
            })}
          </div>
        </>
      )}

      <PhotoLightboxModal
        isOpen={Boolean(lightboxPhoto)}
        onClose={() => setLightboxPhoto(null)}
        photoUrl={lightboxPhoto?.url ?? null}
        title={lightboxPhoto?.title}
        subtitle={lightboxPhoto?.subtitle}
      />
    </div>
  );
}
