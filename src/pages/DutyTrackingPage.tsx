import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Search,
  Sun,
  Thermometer,
  Users,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  canQuickLogCareWithoutQr,
  canReportIssue,
  getAquariumDailyFeedingsCount,
  isCleaningCareLog,
  isWeekendOrHolidayAquarium,
  logCareAction,
  subscribeAllAquariums,
  subscribeCareLogsByDate,
  subscribeOpenIssues,
  subscribeUsers,
} from '../services';
import type { Aquarium, CareLog, IssueReport, User } from '../types/models';
import {
  formatIsraelDateWithDay,
  formatIsraelTime,
  getIsraelDateKey,
} from '../utils/israelTime';
import {
  AquariumThumbnail,
  CareStatusBadge,
  EmptyState,
  ErrorAlert,
  HolidayBadge,
  IssueStatusBadge,
  LoadingSpinner,
  LocationBadge,
  PhotoLightboxModal,
  PurposeBadge,
  ReportIssueModal,
  TempCheckPromptModal,
  useToast,
} from '../components/common';

type StatusFilter = 'all' | 'pending' | 'done' | 'issues';
type ScopeFilter = 'all' | 'weekend' | 'holiday';

export function DutyTrackingPage() {
  const { userProfile, systemSettings } = useAuth();
  const { showToast } = useToast();
  const todayKey = getIsraelDateKey();

  const [aquariums, setAquariums] = useState<Aquarium[]>([]);
  const [todayLogs, setTodayLogs] = useState<CareLog[]>([]);
  const [openIssues, setOpenIssues] = useState<IssueReport[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [assignedOnly, setAssignedOnly] = useState(false);
  const [loggingById, setLoggingById] = useState<Record<string, boolean>>({});
  const [reportAquarium, setReportAquarium] = useState<Aquarium | null>(null);

  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);
  const [tempPromptAquarium, setTempPromptAquarium] = useState<Aquarium | null>(null);

  const submitQuickLogCare = async (aq: Aquarium, temperatureC?: number) => {
    if (!userProfile || loggingById[aq.id]) return;
    setLoggingById((prev) => ({ ...prev, [aq.id]: true }));
    const target = getAquariumDailyFeedingsCount(aq);
    try {
      const result = await logCareAction(
        {
          aquarium_id: aq.id,
          action_type: aq.action_type,
          date_key: todayKey,
          ...(temperatureC !== undefined ? { temperature_c: temperatureC } : {}),
        },
        userProfile,
        aq
      );
      if (result.alreadyLoggedToday) {
        showToast(
          `כבר הושלמה פעולת ${aq.action_type} להיום באקווריום ${aq.code_or_name}`,
          'warning'
        );
      } else if (result.queuedOffline) {
        showToast(
          `אין קליטה — תיעוד ${aq.code_or_name} נשמר במכשיר ויסתנכרן אוטומטית`,
          'warning'
        );
      } else if (target > 1) {
        showToast(
          `תועדה ${aq.action_type} (${result.completedCountToday ?? 1}/${target}) באקווריום ${aq.code_or_name}`,
          'success'
        );
      } else {
        showToast(
          `תועדה ${aq.action_type} באקווריום ${aq.code_or_name} בהצלחה!`,
          'success'
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'שגיאה בתיעוד הפעולה. נסו שוב.',
        'error'
      );
    } finally {
      setLoggingById((prev) => ({ ...prev, [aq.id]: false }));
      setTempPromptAquarium((prev) => (prev?.id === aq.id ? null : prev));
    }
  };

  const handleQuickLogCare = (aq: Aquarium) => {
    if (!userProfile || loggingById[aq.id]) return;
    if (aq.requires_temp_check) {
      setTempPromptAquarium(aq);
      return;
    }
    void submitQuickLogCare(aq);
  };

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

    const unsubLogs = subscribeCareLogsByDate(
      todayKey,
      (logs) => setTodayLogs(logs),
      (err) => setError(err.message)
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
  }, [todayKey]);

  const usersById = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const logsByAquarium = useMemo(() => {
    const map = new Map<string, CareLog[]>();
    for (const log of todayLogs) {
      if (isCleaningCareLog(log)) continue;
      const list = map.get(log.aquarium_id) ?? [];
      list.push(log);
      map.set(log.aquarium_id, list);
    }
    return map;
  }, [todayLogs]);

  const openIssuesByAquarium = useMemo(() => {
    const map = new Map<string, IssueReport[]>();
    for (const issue of openIssues) {
      const list = map.get(issue.aquarium_id) ?? [];
      list.push(issue);
      map.set(issue.aquarium_id, list);
    }
    return map;
  }, [openIssues]);

  // All active aquariums that need weekend (Fri/Sat) or holiday care
  const dutyAquariums = useMemo(
    () =>
      aquariums.filter(
        (aq) => aq.status === 'active' && isWeekendOrHolidayAquarium(aq)
      ),
    [aquariums]
  );

  const availableLocations = useMemo(() => {
    const set = new Set<string>(systemSettings.locations ?? []);
    dutyAquariums.forEach((aq) => {
      if (aq.location?.trim()) set.add(aq.location.trim());
    });
    return Array.from(set);
  }, [systemSettings.locations, dutyAquariums]);

  const roomScopedAquariums = useMemo(() => {
    if (locationFilter === 'all') return dutyAquariums;
    return dutyAquariums.filter(
      (aq) => (aq.location?.trim() ?? '') === locationFilter
    );
  }, [dutyAquariums, locationFilter]);

  const summary = useMemo(() => {
    const total = roomScopedAquariums.length;
    let done = 0;
    let openIssuesTotal = 0;
    let assignedCount = 0;
    const myUid = userProfile?.uid ?? '';
    for (const aq of roomScopedAquariums) {
      const target = getAquariumDailyFeedingsCount(aq);
      if ((logsByAquarium.get(aq.id)?.length ?? 0) >= target) done += 1;
      openIssuesTotal += openIssuesByAquarium.get(aq.id)?.length ?? 0;
      if (
        myUid &&
        (aq.lead_student_id === myUid ||
          aq.member_ids.includes(myUid) ||
          (aq.teacher_ids ?? []).includes(myUid))
      ) {
        assignedCount += 1;
      }
    }
    return {
      total,
      done,
      pending: total - done,
      openIssues: openIssuesTotal,
      assignedCount,
    };
  }, [roomScopedAquariums, logsByAquarium, openIssuesByAquarium, userProfile?.uid]);

  const filteredAquariums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const myUid = userProfile?.uid ?? '';
    return roomScopedAquariums.filter((aq) => {
      if (assignedOnly && myUid) {
        const isAssignedToMe =
          aq.lead_student_id === myUid ||
          aq.member_ids.includes(myUid) ||
          (aq.teacher_ids ?? []).includes(myUid);
        if (!isAssignedToMe) return false;
      }

      const isDone =
        (logsByAquarium.get(aq.id)?.length ?? 0) >=
        getAquariumDailyFeedingsCount(aq);
      const hasOpenIssues = (openIssuesByAquarium.get(aq.id)?.length ?? 0) > 0;
      if (statusFilter === 'done' && !isDone) return false;
      if (statusFilter === 'pending' && isDone) return false;
      if (statusFilter === 'issues' && !hasOpenIssues) return false;

      const hasWeekend =
        aq.schedule_days.includes(5) || aq.schedule_days.includes(6);
      const hasHoliday = Boolean(aq.needs_holiday_care);
      if (scopeFilter === 'weekend' && !hasWeekend) return false;
      if (scopeFilter === 'holiday' && !hasHoliday) return false;

      if (!q) return true;
      const leadName = usersById.get(aq.lead_student_id)?.display_name ?? '';
      const haystack = [
        aq.code_or_name,
        aq.description,
        aq.location ?? '',
        aq.purpose,
        aq.action_type,
        leadName,
        ...(aq.feeding_plan ?? []).map((f) => `${f.food} ${f.amount}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    roomScopedAquariums,
    logsByAquarium,
    statusFilter,
    scopeFilter,
    searchQuery,
    usersById,
  ]);

  return (
    <div dir="rtl" className="space-y-6 text-right">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              תורנות סופ״ש וחגים
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900 ring-1 ring-inset ring-amber-200">
              <Sun className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              זמן אמת
            </span>
          </div>
          <p className="mt-1 text-sm font-medium text-teal-800">
            {formatIsraelDateWithDay(todayKey)} • כל האקווריומים הדורשים האכלה
            בסופי שבוע ובחגים
          </p>
        </div>
      </div>

      {/* KPI Summary Filter Buttons */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('all');
            setAssignedOnly(false);
          }}
          className={`card p-4 text-right transition hover:shadow-md cursor-pointer ${
            statusFilter === 'all' && !assignedOnly
              ? 'ring-2 ring-teal-600 border-teal-400'
              : ''
          }`}
        >
          <div className="text-xs font-semibold text-slate-500">סה״כ לתורנות</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-slate-900">
              {summary.total}
            </span>
            <Sun className="h-5 w-5 text-amber-600" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((prev) => (prev === 'done' ? 'all' : 'done'))}
          className={`card p-4 text-right border-emerald-200/80 bg-emerald-50/30 transition hover:shadow-md cursor-pointer ${
            statusFilter === 'done' ? 'ring-2 ring-emerald-600 border-emerald-500' : ''
          }`}
        >
          <div className="text-xs font-semibold text-emerald-800">טופלו היום</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-emerald-700">
              {summary.done}
            </span>
            <CheckCircle2
              className="h-5 w-5 text-emerald-600"
              aria-hidden="true"
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'pending' ? 'all' : 'pending'))
          }
          className={`card p-4 text-right border-amber-200/80 bg-amber-50/30 transition hover:shadow-md cursor-pointer ${
            statusFilter === 'pending' ? 'ring-2 ring-amber-500 border-amber-500' : ''
          }`}
        >
          <div className="text-xs font-semibold text-amber-900">
            ממתינים להאכלה
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-amber-700">
              {summary.pending}
            </span>
            <Clock className="h-5 w-5 text-amber-600" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'issues' ? 'all' : 'issues'))
          }
          className={`card p-4 text-right transition hover:shadow-md cursor-pointer ${
            summary.openIssues > 0 ? 'border-rose-300 bg-rose-50/50' : ''
          } ${
            statusFilter === 'issues' ? 'ring-2 ring-rose-600 border-rose-500' : ''
          }`}
        >
          <div
            className={`text-xs font-semibold ${
              summary.openIssues > 0 ? 'text-rose-800' : 'text-slate-500'
            }`}
          >
            תקלות פתוחות
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span
              className={`text-3xl font-extrabold ${
                summary.openIssues > 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {summary.openIssues}
            </span>
            <AlertTriangle
              className={`h-5 w-5 ${
                summary.openIssues > 0 ? 'text-rose-600' : 'text-slate-300'
              }`}
              aria-hidden="true"
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setAssignedOnly((prev) => !prev)}
          className={`card p-4 text-right border-indigo-200/80 bg-indigo-50/30 transition hover:shadow-md cursor-pointer col-span-2 lg:col-span-1 ${
            assignedOnly ? 'ring-2 ring-indigo-600 border-indigo-500 bg-indigo-50/70' : ''
          }`}
        >
          <div className="text-xs font-semibold text-indigo-900">
            משויכים אליי
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-indigo-700">
              {summary.assignedCount}
            </span>
            <Users className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          </div>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="card p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש לפי אקווריום, מיקום, מזון או אחראי..."
              aria-label="חיפוש באקווריומי תורנות"
              className="input-field pr-10"
            />
          </div>

          <div className="relative md:col-span-3">
            <MapPin
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-700"
              aria-hidden="true"
            />
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="סינון לפי מיקום או חדר"
              className="input-field pr-9"
            >
              <option value="all">כל המיקומים</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <div
              role="group"
              aria-label="סינון לפי סטטוס ביצוע היום"
              className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
            >
              {(
                [
                  { id: 'all', label: 'הכל' },
                  { id: 'pending', label: 'ממתינים היום' },
                  { id: 'done', label: 'בוצעו היום' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg px-2 py-2 text-xs font-bold transition ${
                    statusFilter === tab.id
                      ? 'bg-white text-teal-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scope Chips */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
          <span className="text-xs font-bold text-slate-500">סינון תורנות:</span>
          {(
            [
              { id: 'all', label: 'הכל (סופ״ש וחגים)' },
              { id: 'weekend', label: 'שישי-שבת' },
              { id: 'holiday', label: 'חגים' },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setScopeFilter(chip.id)}
              aria-pressed={scopeFilter === chip.id}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                scopeFilter === chip.id
                  ? 'border-amber-500 bg-amber-500 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorAlert title="שגיאה בטעינת רשימת התורנות" message={error} />}

      {loading ? (
        <LoadingSpinner label="טוען את רשימת התורנות לסופ״ש וחגים..." />
      ) : filteredAquariums.length === 0 ? (
        <EmptyState
          icon={<Sun className="h-6 w-6" aria-hidden="true" />}
          title={
            dutyAquariums.length === 0
              ? 'אין כרגע אקווריומים משויכים לתורנות סופ״ש או חגים'
              : 'לא נמצאו אקווריומים התואמים לסינון'
          }
          description={
            dutyAquariums.length === 0
              ? 'אקווריומים עם ימי האכלה בשישי או בשבת, או שמסומנים כ"כולל שבתות וחגים", יופיעו כאן אוטומטית.'
              : 'נסו לנקות את מילות החיפוש או לשנות את מסנן המיקום והסטטוס.'
          }
          action={
            dutyAquariums.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setLocationFilter('all');
                  setStatusFilter('all');
                  setScopeFilter('all');
                }}
                className="btn-secondary"
              >
                איפוס סינון
              </button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredAquariums.map((aq) => {
            const aqLogs = logsByAquarium.get(aq.id) ?? [];
            const latestLog = aqLogs[0] ?? null;
            const dailyTarget = getAquariumDailyFeedingsCount(aq);
            const completedCount = aqLogs.length;
            const isDone = completedCount >= dailyTarget;
            const userCanQuickLog = canQuickLogCareWithoutQr(userProfile, aq);
            const userCanReport = canReportIssue(userProfile, aq);
            const isLoggingThis = Boolean(loggingById[aq.id]);
            const aqIssues = openIssuesByAquarium.get(aq.id) ?? [];
            const leadName =
              usersById.get(aq.lead_student_id)?.display_name ?? 'לא שויך';
            const hasFriday = aq.schedule_days.includes(5);
            const hasSaturday = aq.schedule_days.includes(6);

            return (
              <article
                key={aq.id}
                className={`card flex flex-col justify-between overflow-hidden transition hover:shadow-md ${
                  aqIssues.length > 0
                    ? 'border-rose-300 ring-1 ring-rose-100'
                    : isDone
                      ? 'border-emerald-200'
                      : 'border-amber-200/90'
                }`}
              >
                <div className="p-5 space-y-3.5">
                  {/* Top Thumbnail, Title & Today's Care Status */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <AquariumThumbnail
                        photoUrl={aq.photo_data_url}
                        name={aq.code_or_name}
                        size="md"
                        onClick={
                          aq.photo_data_url
                            ? () =>
                                setLightboxPhoto({
                                  url: aq.photo_data_url!,
                                  title: aq.code_or_name,
                                  subtitle: aq.location?.trim() || undefined,
                                })
                            : undefined
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/aquariums/${aq.id}`}
                          className="block break-words text-base sm:text-lg font-extrabold leading-snug text-slate-900 transition hover:text-teal-700"
                        >
                          {aq.code_or_name}
                        </Link>
                        {aq.description && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                            {aq.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <CareStatusBadge
                      done={isDone}
                      actionType={aq.action_type}
                      completedCount={completedCount}
                      dailyTarget={dailyTarget}
                    />
                  </div>

                  {/* Badges Row: Room, Purpose, Friday/Saturday/Holidays */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <LocationBadge location={aq.location} />
                    {aq.purpose && <PurposeBadge purpose={aq.purpose} />}
                    {aq.requires_temp_check && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                        <Thermometer className="h-3 w-3" aria-hidden="true" />
                        דרושה בדיקת טמפרטורה
                      </span>
                    )}
                    {dailyTarget > 1 && (
                      <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                        {dailyTarget} האכלות ביום
                      </span>
                    )}
                    {hasFriday && (
                      <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                        שישי
                      </span>
                    )}
                    {hasSaturday && (
                      <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                        שבת
                      </span>
                    )}
                    {aq.needs_holiday_care && (
                      <HolidayBadge label="כולל שבתות וחגים" />
                    )}
                  </div>

                  {/* Today's Execution Info */}
                  {isDone && latestLog ? (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-900">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>
                        {dailyTarget > 1
                          ? `הושלמו ${completedCount}/${dailyTarget} היום (אחרונה ע״י ${latestLog.user_display_name}${
                              latestLog.performed_at
                                ? ` בשעה ${formatIsraelTime(latestLog.performed_at)}`
                                : ''
                            })`
                          : `בוצע היום ע״י ${latestLog.user_display_name}${
                              latestLog.performed_at
                                ? ` בשעה ${formatIsraelTime(latestLog.performed_at)}`
                                : ''
                            }`}
                      </span>
                    </div>
                  ) : completedCount > 0 && latestLog ? (
                    <div className="flex items-center gap-2 rounded-xl border border-cyan-200 bg-cyan-50/70 px-3 py-2 text-xs font-bold text-cyan-900">
                      <Clock
                        className="h-4 w-4 shrink-0 text-cyan-700"
                        aria-hidden="true"
                      />
                      <span>
                        בוצעו {completedCount} מתוך {dailyTarget} היום — נותרו
                        עוד {dailyTarget - completedCount}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-bold text-amber-900">
                      <Clock
                        className="h-4 w-4 shrink-0 text-amber-600"
                        aria-hidden="true"
                      />
                      <span>ממתין להאכלה / {aq.action_type} להיום</span>
                    </div>
                  )}

                  {/* Inline Feeding Plan ("מה האקווריום אוכל") */}
                  <div className="rounded-2xl border border-cyan-200/90 bg-cyan-50/40 p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-teal-900">
                      <Utensils className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      <span>מה האקווריום אוכל</span>
                    </div>

                    {aq.feeding_plan && aq.feeding_plan.length > 0 ? (
                      <ul className="space-y-1.5">
                        {aq.feeding_plan.map((item, idx) => (
                          <li
                            key={`${item.food}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs shadow-sm"
                          >
                            <span className="font-bold text-slate-900">
                              {item.food}
                            </span>
                            <span className="shrink-0 rounded-full bg-teal-50 px-2 py-0.5 font-extrabold text-teal-800">
                              {item.amount}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">
                        לא הוגדר תפריט האכלה מפורט
                      </p>
                    )}
                  </div>

                  {/* Open Malfunctions + Photo Preview */}
                  {aqIssues.length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50/70 p-2.5">
                      {aqIssues.map((issue) => (
                        <div key={issue.id} className="space-y-1.5">
                          <IssueStatusBadge
                            status={issue.status}
                            description={issue.description}
                          />
                          {issue.photo_data_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxPhoto({
                                  url: issue.photo_data_url!,
                                  title: `${aq.code_or_name} • ${issue.description}`,
                                  subtitle: `דווח ע״י ${issue.reported_by_name}`,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white p-1 pl-2 text-[11px] font-bold text-rose-800 hover:bg-rose-100"
                            >
                              <img
                                src={issue.photo_data_url}
                                alt={`צילום תקלה: ${issue.description}`}
                                className="h-8 w-8 rounded object-cover"
                              />
                              <Camera className="h-3 w-3" aria-hidden="true" />
                              צפייה בצילום
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Lead Student Metadata */}
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Users className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                      אחראי:
                    </span>
                    <span className="font-bold text-slate-700">{leadName}</span>
                  </div>
                </div>

                {/* Primary 1-Tap Action Footer (Direct confirm without QR + Link to details) */}
                <div className="space-y-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3">
                  {userCanQuickLog && !isDone && (
                    <button
                      type="button"
                      onClick={() => void handleQuickLogCare(aq)}
                      disabled={isLoggingThis}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60 active:scale-[0.99]"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isLoggingThis
                          ? 'מתעד פעולה...'
                          : dailyTarget > 1
                            ? `אישור ${aq.action_type} (${completedCount + 1}/${dailyTarget})`
                            : `אישור ${aq.action_type}`}
                      </span>
                    </button>
                  )}

                  {userCanQuickLog && isDone && (
                    <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-2 text-xs font-extrabold text-emerald-800">
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>
                        {dailyTarget > 1
                          ? `בוצעו ${dailyTarget}/${dailyTarget} היום`
                          : 'בוצע היום'}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/aquariums/${aq.id}`}
                      className="btn-secondary flex-1 py-2 text-xs"
                    >
                      <span>פתיחת אקווריום</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>

                    {userCanReport && (
                      <button
                        type="button"
                        onClick={() => setReportAquarium(aq)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 transition hover:bg-rose-100"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        דיווח תקלה
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <TempCheckPromptModal
        aquarium={tempPromptAquarium}
        submitting={Boolean(tempPromptAquarium && loggingById[tempPromptAquarium.id])}
        onClose={() => setTempPromptAquarium(null)}
        onConfirm={(tempC) => {
          if (tempPromptAquarium) {
            return submitQuickLogCare(tempPromptAquarium, tempC);
          }
        }}
      />

      <ReportIssueModal
        isOpen={Boolean(reportAquarium)}
        onClose={() => setReportAquarium(null)}
        aquarium={reportAquarium}
      />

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
