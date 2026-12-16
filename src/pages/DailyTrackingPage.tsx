import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Search,
  Sparkles,
  Thermometer,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  canQuickLogCareWithoutQr,
  getAquariumDailyFeedingsCount,
  getUnscheduledAquariumsWithOpenIssues,
  isCleaningCareLog,
  logCareAction,
  logCleaningAction,
  resolveAquariumMembers,
  subscribeAllAquariums,
  subscribeCareLogsByDate,
  subscribeOpenIssues,
  subscribeUsers,
  updateIssueStatus,
} from '../services';
import type {
  Aquarium,
  CareLog,
  IssueReport,
  IssueStatus,
  User,
} from '../types/models';
import {
  formatIsraelDateTime,
  formatIsraelDateWithDay,
  formatIsraelTime,
  getIsraelDateKey,
  isScheduledForDate,
  shiftIsraelDateKey,
} from '../utils/israelTime';
import { evaluateTemperatureRange } from '../utils/tempRange';
import { buildIssueWhatsAppUrl } from '../utils/whatsappShare';
import {
  AquariumThumbnail,
  buildAquariumQrUrl,
  CareStatusBadge,
  EmptyState,
  ErrorAlert,
  IssueStatusBadge,
  LoadingSpinner,
  LocationBadge,
  Modal,
  PhotoLightboxModal,
  PurposeBadge,
  useToast,
} from '../components/common';

type TableFilter = 'all' | 'pending' | 'done' | 'issues';

export function DailyTrackingPage() {
  const { userProfile, systemSettings } = useAuth();
  const { showToast } = useToast();

  const todayKey = getIsraelDateKey();
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [locationFilter, setLocationFilter] = useState<string>('all');

  const [aquariums, setAquariums] = useState<Aquarium[]>([]);
  const [careLogs, setCareLogs] = useState<CareLog[]>([]);
  const [openIssues, setOpenIssues] = useState<IssueReport[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [tableFilter, setTableFilter] = useState<TableFilter>('all');
  const [onlyMySupervised, setOnlyMySupervised] = useState(false);

  // Photo lightbox modal state
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  // Quick issue resolution modal state
  const [selectedIssue, setSelectedIssue] = useState<{
    issue: IssueReport;
    aquariumName: string;
  } | null>(null);
  const [issueStatus, setIssueStatus] = useState<IssueStatus>('resolved');
  const [resolutionNote, setResolutionNote] = useState('');
  const [savingIssue, setSavingIssue] = useState(false);

  // Per-aquarium quick care & cleaning logging locks
  const [loggingById, setLoggingById] = useState<Record<string, boolean>>({});
  const [cleaningById, setCleaningById] = useState<Record<string, boolean>>({});

  const handleQuickLogCleaning = async (aq: Aquarium) => {
    if (!userProfile || cleaningById[aq.id]) return;
    setCleaningById((prev) => ({ ...prev, [aq.id]: true }));
    try {
      const result = await logCleaningAction(aq, userProfile, null, selectedDateKey);
      if (result.alreadyLoggedToday) {
        showToast(
          `ניקוי כבר בוצע בתאריך זה באקווריום ${aq.code_or_name}`,
          'warning'
        );
      } else if (result.queuedOffline) {
        showToast(
          `אין קליטה — תיעוד ניקוי ${aq.code_or_name} נשמר במכשיר ויסתנכרן אוטומטית`,
          'warning'
        );
      } else {
        showToast(`תועד ניקוי באקווריום ${aq.code_or_name} בהצלחה!`, 'success');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'שגיאה בתיעוד הניקוי. נסו שוב.',
        'error'
      );
    } finally {
      setCleaningById((prev) => ({ ...prev, [aq.id]: false }));
    }
  };

  const handleQuickLogCare = async (aq: Aquarium) => {
    if (!userProfile || loggingById[aq.id]) return;
    setLoggingById((prev) => ({ ...prev, [aq.id]: true }));
    const target = getAquariumDailyFeedingsCount(aq);
    try {
      const result = await logCareAction(
        {
          aquarium_id: aq.id,
          action_type: aq.action_type,
          date_key: selectedDateKey,
        },
        userProfile,
        aq
      );
      if (result.alreadyLoggedToday) {
        showToast(
          `כבר הושלמה פעולת ${aq.action_type} בתאריך זה באקווריום ${aq.code_or_name}`,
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
    }
  };

  // Subscribe to all aquariums, all open issues, and users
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

    const unsubIssues = subscribeOpenIssues(
      (list) => setOpenIssues(list),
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
      unsubIssues();
      unsubUsers();
    };
  }, []);

  // Subscribe to selected date's care logs in real time
  useEffect(() => {
    const unsubLogs = subscribeCareLogsByDate(
      selectedDateKey,
      (logs) => setCareLogs(logs),
      (err) => setError(err.message)
    );
    return () => unsubLogs();
  }, [selectedDateKey]);

  const usersById = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const logsByAquarium = useMemo(() => {
    const map = new Map<string, CareLog[]>();
    for (const log of careLogs) {
      if (isCleaningCareLog(log)) continue;
      const list = map.get(log.aquarium_id) ?? [];
      list.push(log);
      map.set(log.aquarium_id, list);
    }
    return map;
  }, [careLogs]);

  const cleaningLogByAquarium = useMemo(() => {
    const map = new Map<string, CareLog>();
    for (const log of careLogs) {
      if (!isCleaningCareLog(log)) continue;
      if (!map.has(log.aquarium_id)) {
        map.set(log.aquarium_id, log);
      }
    }
    return map;
  }, [careLogs]);

  const openIssuesByAquarium = useMemo(() => {
    const map = new Map<string, IssueReport[]>();
    for (const issue of openIssues) {
      const list = map.get(issue.aquarium_id) ?? [];
      list.push(issue);
      map.set(issue.aquarium_id, list);
    }
    return map;
  }, [openIssues]);

  const activeAquariums = useMemo(
    () => aquariums.filter((aq) => aq.status === 'active'),
    [aquariums]
  );

  const availableLocations = useMemo(() => {
    const set = new Set<string>(systemSettings.locations ?? []);
    activeAquariums.forEach((aq) => {
      if (aq.location?.trim()) set.add(aq.location.trim());
    });
    return Array.from(set);
  }, [systemSettings.locations, activeAquariums]);

  const hasAssignedAquariums = useMemo(() => {
    if (!userProfile) return false;
    return activeAquariums.some(
      (aq) =>
        Array.isArray(aq.teacher_ids) && aq.teacher_ids.includes(userProfile.uid)
    );
  }, [activeAquariums, userProfile]);

  const locationScopedAquariums = useMemo(() => {
    return activeAquariums.filter((aq) => {
      if (
        locationFilter !== 'all' &&
        (aq.location?.trim() ?? '') !== locationFilter
      ) {
        return false;
      }
      if (
        onlyMySupervised &&
        userProfile &&
        !(aq.teacher_ids ?? []).includes(userProfile.uid)
      ) {
        return false;
      }
      return true;
    });
  }, [activeAquariums, locationFilter, onlyMySupervised, userProfile]);

  // Active aquariums scheduled for selectedDateKey's Israel day-of-week (scoped by Room + My Supervised filters)
  const scheduledAquariums = useMemo(
    () =>
      locationScopedAquariums.filter((aq) =>
        isScheduledForDate(aq.schedule_days, selectedDateKey)
      ),
    [locationScopedAquariums, selectedDateKey]
  );

  // Spec Section 6.4: Active aquariums NOT scheduled for selectedDateKey that have open/in_progress issues
  const allUnscheduledWithOpenIssues = useMemo(
    () =>
      getUnscheduledAquariumsWithOpenIssues(
        aquariums,
        openIssues,
        selectedDateKey
      ),
    [aquariums, openIssues, selectedDateKey]
  );

  const unscheduledWithOpenIssues = useMemo(() => {
    return allUnscheduledWithOpenIssues.filter((group) => {
      if (
        locationFilter !== 'all' &&
        (group.aquarium.location?.trim() ?? '') !== locationFilter
      ) {
        return false;
      }
      if (
        onlyMySupervised &&
        userProfile &&
        !(group.aquarium.teacher_ids ?? []).includes(userProfile.uid)
      ) {
        return false;
      }
      return true;
    });
  }, [allUnscheduledWithOpenIssues, locationFilter, onlyMySupervised, userProfile]);

  // Active open issues across scoped active aquariums
  const scopedAquariumIdsSet = useMemo(
    () => new Set(locationScopedAquariums.map((a) => a.id)),
    [locationScopedAquariums]
  );

  const totalOpenIssuesOnActiveTanks = useMemo(
    () => openIssues.filter((i) => scopedAquariumIdsSet.has(i.aquarium_id)).length,
    [openIssues, scopedAquariumIdsSet]
  );

  const summary = useMemo(() => {
    const total = scheduledAquariums.length;
    let done = 0;
    for (const aq of scheduledAquariums) {
      const target = getAquariumDailyFeedingsCount(aq);
      if ((logsByAquarium.get(aq.id)?.length ?? 0) >= target) {
        done += 1;
      }
    }
    const pending = total - done;
    const rate = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, pending, rate };
  }, [scheduledAquariums, logsByAquarium]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scheduledAquariums.filter((aq) => {
      const aqLogs = logsByAquarium.get(aq.id) ?? [];
      const aqIssues = openIssuesByAquarium.get(aq.id) ?? [];
      const isDone = aqLogs.length >= getAquariumDailyFeedingsCount(aq);

      if (tableFilter === 'done' && !isDone) return false;
      if (tableFilter === 'pending' && isDone) return false;
      if (tableFilter === 'issues' && aqIssues.length === 0) return false;

      if (!q) return true;
      const members = resolveAquariumMembers(aq, usersById);
      const teacherNames = (aq.teacher_ids ?? [])
        .map((uid) => usersById.get(uid)?.display_name ?? '')
        .filter(Boolean);
      const haystack = [
        aq.code_or_name,
        aq.description,
        aq.location ?? '',
        aq.action_type,
        aq.purpose,
        ...members.map((m) => m.display_name),
        ...teacherNames,
        ...aqIssues.map((i) => i.description),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    scheduledAquariums,
    logsByAquarium,
    openIssuesByAquarium,
    tableFilter,
    searchQuery,
    usersById,
  ]);

  const openResolveModal = (issue: IssueReport, aquariumName: string) => {
    setSelectedIssue({ issue, aquariumName });
    setIssueStatus(issue.status === 'open' ? 'resolved' : issue.status);
    setResolutionNote(issue.resolution_note ?? '');
  };

  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssue || !userProfile || savingIssue) return;

    setSavingIssue(true);
    try {
      await updateIssueStatus(
        selectedIssue.issue.id,
        {
          status: issueStatus,
          resolution_note: resolutionNote.trim() || null,
        },
        userProfile
      );
      setSelectedIssue(null);
      showToast('סטטוס התקלה עודכן בהצלחה', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בעדכון סטטוס התקלה.';
      showToast(msg, 'error');
    } finally {
      setSavingIssue(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-6 text-right">
      {/* Header & Israel-Time Date Picker */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              טבלת מעקב יומי
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              זמן אמת
            </span>
          </div>
          <p className="mt-1 text-sm font-medium text-teal-800">
            {formatIsraelDateWithDay(selectedDateKey)}
            {selectedDateKey === todayKey && ' • היום'}
          </p>
        </div>

        {/* Room Filter + Date Picker Controls (Asia/Jerusalem) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px]">
            <MapPin
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-700"
              aria-hidden="true"
            />
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="סינון לפי מיקום או חדר"
              className="input-field py-2 pr-9 pl-3 text-sm font-semibold"
            >
              <option value="all">כל המיקומים / חדרים</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className="flex w-full min-w-0 max-w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full min-w-0 max-w-full overflow-hidden sm:w-auto">
              <Calendar
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-700"
                aria-hidden="true"
              />
              <input
                type="date"
                value={selectedDateKey}
                onChange={(e) => {
                  if (e.target.value) setSelectedDateKey(e.target.value);
                }}
                aria-label="בחירת תאריך למעקב יומי"
                className="input-field block w-full min-w-0 max-w-full box-border appearance-none py-2 pr-9 pl-3 text-sm font-semibold sm:w-auto"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                onClick={() =>
                  setSelectedDateKey((prev) => shiftIsraelDateKey(prev, -1))
                }
                aria-label="יום קודם"
                className="btn-secondary justify-center px-3 py-2 text-xs whitespace-nowrap"
              >
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                יום קודם
              </button>

              <button
                type="button"
                onClick={() =>
                  setSelectedDateKey((prev) => shiftIsraelDateKey(prev, 1))
                }
                aria-label="יום הבא"
                className="btn-secondary justify-center px-3 py-2 text-xs whitespace-nowrap"
              >
                יום הבא
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          {selectedDateKey !== todayKey && (
            <button
              type="button"
              onClick={() => setSelectedDateKey(todayKey)}
              className="btn-primary px-3.5 py-2 text-xs"
            >
              חזרה להיום
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <div className="text-xs font-semibold text-slate-500">
            מתוכננים לתאריך זה
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-slate-900">
              {summary.total}
            </span>
            <ClipboardCheck
              className="h-5 w-5 text-teal-600"
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="card p-4 border-emerald-200/80 bg-emerald-50/30">
          <div className="text-xs font-semibold text-emerald-800">בוצעו</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-emerald-700">
              {summary.done}
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
              {summary.rate}%
            </span>
          </div>
        </div>

        <div className="card p-4 border-amber-200/80 bg-amber-50/30">
          <div className="text-xs font-semibold text-amber-800">
            ממתינים לטיפול
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-amber-700">
              {summary.pending}
            </span>
            <Clock className="h-5 w-5 text-amber-600" aria-hidden="true" />
          </div>
        </div>

        <div
          className={`card p-4 ${
            totalOpenIssuesOnActiveTanks > 0
              ? 'border-rose-300 bg-rose-50/50'
              : ''
          }`}
        >
          <div
            className={`text-xs font-semibold ${
              totalOpenIssuesOnActiveTanks > 0
                ? 'text-rose-800'
                : 'text-slate-500'
            }`}
          >
            תקלות פתוחות (כלל האקווריומים)
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span
              className={`text-3xl font-extrabold ${
                totalOpenIssuesOnActiveTanks > 0
                  ? 'text-rose-600'
                  : 'text-emerald-700'
              }`}
            >
              {totalOpenIssuesOnActiveTanks}
            </span>
            <AlertTriangle
              className={`h-5 w-5 ${
                totalOpenIssuesOnActiveTanks > 0
                  ? 'text-rose-600'
                  : 'text-slate-300'
              }`}
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {error && <ErrorAlert title="שגיאה בטעינת נתוני המעקב" message={error} />}

      {/* PINNED UNSCHEDULED TANK OPEN MALFUNCTION BANNER (Spec Section 6.4) */}
      {unscheduledWithOpenIssues.length > 0 && (
        <section
          role="alert"
          aria-label="אקווריומים לא מתוכננים להיום עם תקלה פתוחה"
          className="rounded-2xl border-2 border-rose-400 bg-rose-50 p-4 sm:p-5 shadow-sm space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-rose-900">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-rose-950">
                  אקווריומים לא מתוכננים להיום עם תקלה פתוחה (
                  {unscheduledWithOpenIssues.length})
                </h2>
                <p className="text-xs text-rose-800">
                  אקווריומים אלו אינם מתוכננים לטיפול בתאריך הנבחר, אך קיימת בהם
                  תקלה פתוחה הדורשת התייחסות.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {unscheduledWithOpenIssues.map(({ aquarium, issues }) => {
              const leadName =
                usersById.get(aquarium.lead_student_id)?.display_name ??
                'לא שויך';
              return (
                <div
                  key={aquarium.id}
                  className="rounded-xl border border-rose-200 bg-white p-3.5 shadow-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <AquariumThumbnail
                        photoUrl={aquarium.photo_data_url}
                        name={aquarium.code_or_name}
                        size="sm"
                        onClick={
                          aquarium.photo_data_url
                            ? () =>
                                setLightboxPhoto({
                                  url: aquarium.photo_data_url!,
                                  title: aquarium.code_or_name,
                                  subtitle: aquarium.location?.trim() || undefined,
                                })
                            : undefined
                        }
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            to={`/aquariums/${aquarium.id}`}
                            className="text-sm font-extrabold text-slate-900 hover:text-teal-700"
                          >
                            {aquarium.code_or_name}
                          </Link>
                          <LocationBadge location={aquarium.location} />
                        </div>
                        <div className="text-xs text-slate-500">
                          אחראי: {leadName}
                          {aquarium.description ? ` • ${aquarium.description}` : ''}
                        </div>
                      </div>
                    </div>
                    <Link
                      to={`/aquariums/${aquarium.id}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-teal-50 hover:text-teal-800"
                    >
                      פתיחה
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>

                  <div className="space-y-2 border-t border-rose-100 pt-2">
                    {issues.map((issue) => (
                      <div
                        key={issue.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <IssueStatusBadge
                            status={issue.status}
                            description={issue.description}
                          />
                          <div className="text-[11px] text-slate-500">
                            דווח ע״י {issue.reported_by_name}
                            {issue.reported_at
                              ? ` • ${formatIsraelDateTime(issue.reported_at)}`
                              : ''}
                          </div>
                          {issue.photo_data_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxPhoto({
                                  url: issue.photo_data_url!,
                                  title: `${aquarium.code_or_name} • ${issue.description}`,
                                  subtitle: `דווח ע״י ${issue.reported_by_name}`,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/50 p-1 pl-2 text-[11px] font-bold text-rose-800 hover:bg-rose-100"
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
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={buildIssueWhatsAppUrl({
                              aquariumName: aquarium.code_or_name,
                              location: aquarium.location,
                              description: issue.description,
                              reportedByName: issue.reported_by_name,
                              aquariumUrl: buildAquariumQrUrl(aquarium.id),
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-emerald-700"
                          >
                            <MessageCircle className="h-3 w-3" aria-hidden="true" />
                            שיתוף ב-WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              openResolveModal(issue, aquarium.code_or_name)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-800 hover:bg-rose-100"
                          >
                            <Wrench className="h-3 w-3" aria-hidden="true" />
                            טיפול בתקלה
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search & Status Filter Toolbar */}
      <div className="card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="חיפוש לפי זיהוי אקווריום, תלמיד או תקלה..."
            aria-label="חיפוש בטבלת המעקב היומי"
            className="input-field pr-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasAssignedAquariums && (
            <button
              type="button"
              onClick={() => setOnlyMySupervised((prev) => !prev)}
              aria-pressed={onlyMySupervised}
              className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-bold transition ${
                onlyMySupervised
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-900 hover:border-indigo-400'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              האקווריומים שלי בלבד
            </button>
          )}

          <div
            role="group"
            aria-label="סינון שורות בטבלת המעקב"
            className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1"
          >
          {(
            [
              { id: 'all', label: 'הכל' },
              { id: 'pending', label: 'ממתינים' },
              { id: 'done', label: 'בוצעו' },
              { id: 'issues', label: 'עם תקלה' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTableFilter(tab.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                tableFilter === tab.id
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

      {/* Main Content: Real-time RTL 7-Column Tracking Table */}
      {loading ? (
        <LoadingSpinner label="טוען נתוני מעקב יומי..." />
      ) : scheduledAquariums.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6" aria-hidden="true" />}
          title="אין אקווריומים מתוכננים לתאריך זה"
          description="אף אקווריום פעיל אינו מתוכנן לטיפול ביום זה בשבוע. ניתן לבחור תאריך אחר או לנהל לוחות זמנים דרך רשימת האקווריומים."
          action={
            <Link to="/aquariums" className="btn-secondary">
              מעבר לרשימת האקווריומים
            </Link>
          }
        />
      ) : filteredRows.length === 0 ? (
        <EmptyState
          icon={<Search className="h-6 w-6" aria-hidden="true" />}
          title="לא נמצאו אקווריומים התואמים לסינון"
          description="נסו לנקות את שדה החיפוש או לשנות את מסנן הסטטוס."
          action={
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setTableFilter('all');
              }}
              className="btn-secondary"
            >
              הצג את כל המתוכננים
            </button>
          }
        />
      ) : (
        <>
          {/* Desktop 7-Column RTL Table (Spec Section 6.4 exact column order) */}
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-extrabold text-slate-600">
                    <th scope="col" className="px-4 py-3.5">
                      זיהוי אקווריום
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      תיאור קצר
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      אחראי / קבוצה
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      פעולה נדרשת
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      מצב ביצוע
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      מבצע ושעה
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      תקלות והערות
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((aq) => {
                    const aqLogs = logsByAquarium.get(aq.id) ?? [];
                    const latestLog = aqLogs[0] ?? null;
                    const cleaningLog = cleaningLogByAquarium.get(aq.id) ?? null;
                    const cleaningScheduled = isScheduledForDate(
                      aq.cleaning_days ?? [],
                      selectedDateKey
                    );
                    const isCleaningThis = Boolean(cleaningById[aq.id]);
                    const dailyTarget = getAquariumDailyFeedingsCount(aq);
                    const completedCount = aqLogs.length;
                    const isDone = completedCount >= dailyTarget;
                    const userCanQuickLog = canQuickLogCareWithoutQr(
                      userProfile,
                      aq
                    );
                    const isLoggingThis = Boolean(loggingById[aq.id]);
                    const aqIssues = openIssuesByAquarium.get(aq.id) ?? [];
                    const members = resolveAquariumMembers(aq, usersById);
                    const lead = members.find((m) => m.is_lead);
                    const extraMembers = members.filter((m) => !m.is_lead);
                    const latestTempStatus =
                      typeof latestLog?.temperature_c === 'number'
                        ? evaluateTemperatureRange(latestLog.temperature_c, aq)
                        : null;

                    return (
                      <tr
                        key={aq.id}
                        className={`transition hover:bg-teal-50/30 ${
                          aqIssues.length > 0
                            ? 'bg-rose-50/30'
                            : !isDone
                              ? 'bg-amber-50/15'
                              : 'bg-white'
                        }`}
                      >
                        {/* 1. זיהוי אקווריום */}
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-start gap-2.5">
                            <AquariumThumbnail
                              photoUrl={aq.photo_data_url}
                              name={aq.code_or_name}
                              size="sm"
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
                            <div className="min-w-0">
                              <Link
                                to={`/aquariums/${aq.id}`}
                                className="font-extrabold text-teal-800 hover:text-teal-950 hover:underline"
                              >
                                {aq.code_or_name}
                              </Link>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {aq.purpose && (
                                  <PurposeBadge purpose={aq.purpose} />
                                )}
                                <LocationBadge location={aq.location} />
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* 2. תיאור קצר */}
                        <td className="max-w-[200px] px-4 py-3.5 align-top text-xs text-slate-600">
                          {aq.description || '—'}
                        </td>

                        {/* 3. אחראי / קבוצה */}
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-bold text-slate-800">
                            {lead?.display_name ?? 'לא שויך'}
                          </div>
                          {extraMembers.length > 0 && (
                            <div className="mt-0.5 text-xs text-slate-500">
                              {extraMembers.map((m) => m.display_name).join(', ')}
                            </div>
                          )}
                          {aq.teacher_ids && aq.teacher_ids.length > 0 && (
                            <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                              <UserCheck
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                מלווה:{' '}
                                {aq.teacher_ids
                                  .map(
                                    (uid) =>
                                      usersById.get(uid)?.display_name ?? 'מורה'
                                  )
                                  .join(', ')}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* 4. פעולה נדרשת */}
                        <td className="px-4 py-3.5 align-top font-semibold text-slate-800">
                          <div>{aq.action_type}</div>
                          {dailyTarget > 1 && (
                            <div className="mt-0.5 text-[11px] font-bold text-indigo-700">
                              {dailyTarget} האכלות ביום
                            </div>
                          )}
                        </td>

                        {/* 5. מצב ביצוע (independent of malfunctions!) */}
                        <td className="px-4 py-3.5 align-top space-y-1.5">
                          <CareStatusBadge
                            done={isDone}
                            completedCount={completedCount}
                            dailyTarget={dailyTarget}
                          />
                          {userCanQuickLog && !isDone && (
                            <div>
                              <button
                                type="button"
                                onClick={() => void handleQuickLogCare(aq)}
                                disabled={isLoggingThis}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                              >
                                <CheckCircle2
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>
                                  {isLoggingThis
                                    ? 'מתעד...'
                                    : dailyTarget > 1
                                      ? `אישור ${aq.action_type} (${completedCount + 1}/${dailyTarget})`
                                      : `אישור ${aq.action_type}`}
                                </span>
                              </button>
                            </div>
                          )}

                          {(cleaningScheduled || cleaningLog) && (
                            <div className="pt-1 space-y-1 border-t border-slate-100">
                              {cleaningLog ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-900">
                                  <Sparkles className="h-3 w-3 text-sky-600" aria-hidden="true" />
                                  ניקוי בוצע
                                </span>
                              ) : (
                                <>
                                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                                    <Sparkles className="h-3 w-3 text-amber-600" aria-hidden="true" />
                                    ממתין לניקוי
                                  </span>
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() => void handleQuickLogCleaning(aq)}
                                      disabled={isCleaningThis}
                                      className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-extrabold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
                                    >
                                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                                      <span>
                                        {isCleaningThis ? 'מתעד...' : 'אישור ניקוי'}
                                      </span>
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </td>

                        {/* 6. מבצע ושעה */}
                        <td className="px-4 py-3.5 align-top">
                          {latestLog ? (
                            <div className="space-y-1">
                              <div>
                                <div className="font-bold text-slate-800">
                                  {latestLog.user_display_name}
                                </div>
                                <div className="mt-0.5 text-xs font-medium text-slate-500">
                                  {formatIsraelTime(latestLog.performed_at) ||
                                    'בוצע'}
                                  {completedCount > 1 &&
                                    ` (${completedCount} תיעודים)`}
                                </div>
                                {typeof latestLog.temperature_c === 'number' && (
                                  <span
                                    className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${
                                      latestTempStatus?.outOfRange
                                        ? 'border-rose-300 bg-rose-100 text-rose-900'
                                        : 'border-orange-200 bg-orange-50 text-orange-900'
                                    }`}
                                  >
                                    <Thermometer className="h-3 w-3" aria-hidden="true" />
                                    <span dir="ltr">{latestLog.temperature_c}°C</span>
                                    {latestTempStatus?.outOfRange && <span>חריגה!</span>}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <Link
                              to={`/aquariums/${aq.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 transition hover:bg-teal-100"
                            >
                              פתיחה
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          )}
                          {cleaningLog && (
                            <div className="mt-1.5 text-[11px] text-sky-800">
                              ניקוי: {cleaningLog.user_display_name}
                              {formatIsraelTime(cleaningLog.performed_at)
                                ? ` • ${formatIsraelTime(cleaningLog.performed_at)}`
                                : ''}
                            </div>
                          )}
                        </td>

                        {/* 7. תקלות והערות (independent badges + teacher quick resolve) */}
                        <td className="min-w-[210px] px-4 py-3.5 align-top space-y-2">
                          {aqIssues.map((issue) => (
                            <div
                              key={issue.id}
                              className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50/70 p-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <IssueStatusBadge
                                  status={issue.status}
                                  description={issue.description}
                                />
                                <div className="flex flex-wrap items-center gap-1">
                                  <a
                                    href={buildIssueWhatsAppUrl({
                                      aquariumName: aq.code_or_name,
                                      location: aq.location,
                                      description: issue.description,
                                      reportedByName: issue.reported_by_name,
                                      aquariumUrl: buildAquariumQrUrl(aq.id),
                                    })}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white shadow-sm hover:bg-emerald-700"
                                  >
                                    <MessageCircle className="h-3 w-3" aria-hidden="true" />
                                    שיתוף ב-WhatsApp
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openResolveModal(issue, aq.code_or_name)
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-rose-800 shadow-sm ring-1 ring-inset ring-rose-200 hover:bg-rose-100"
                                  >
                                    <Wrench className="h-3 w-3" aria-hidden="true" />
                                    טיפול
                                  </button>
                                </div>
                              </div>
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
                                  צילום
                                </button>
                              )}
                            </div>
                          ))}

                          {latestLog?.note && (
                            <div className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs text-slate-700">
                              <span className="font-bold text-slate-500">
                                הערה:{' '}
                              </span>
                              {latestLog.note}
                            </div>
                          )}

                          {aqIssues.length === 0 && !latestLog?.note && (
                            <span className="text-xs text-slate-400">
                              ללא תקלות או הערות
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Stacked Cards View */}
          <div className="space-y-3 md:hidden">
            {filteredRows.map((aq) => {
              const aqLogs = logsByAquarium.get(aq.id) ?? [];
              const latestLog = aqLogs[0] ?? null;
              const cleaningLog = cleaningLogByAquarium.get(aq.id) ?? null;
              const cleaningScheduled = isScheduledForDate(
                aq.cleaning_days ?? [],
                selectedDateKey
              );
              const isCleaningThis = Boolean(cleaningById[aq.id]);
              const dailyTarget = getAquariumDailyFeedingsCount(aq);
              const completedCount = aqLogs.length;
              const isDone = completedCount >= dailyTarget;
              const userCanQuickLog = canQuickLogCareWithoutQr(userProfile, aq);
              const isLoggingThis = Boolean(loggingById[aq.id]);
              const aqIssues = openIssuesByAquarium.get(aq.id) ?? [];
              const members = resolveAquariumMembers(aq, usersById);
              const lead = members.find((m) => m.is_lead);

              return (
                <article
                  key={aq.id}
                  className={`card p-4 space-y-3 ${
                    aqIssues.length > 0 ? 'border-rose-300' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <AquariumThumbnail
                        photoUrl={aq.photo_data_url}
                        name={aq.code_or_name}
                        size="sm"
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
                      <div className="min-w-0 space-y-1">
                        <Link
                          to={`/aquariums/${aq.id}`}
                          className="block truncate text-base font-extrabold text-teal-800"
                        >
                          {aq.code_or_name}
                        </Link>
                        <div className="flex flex-wrap gap-1">
                          <LocationBadge location={aq.location} />
                        </div>
                        {aq.description && (
                          <p className="text-xs text-slate-500">
                            {aq.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <CareStatusBadge
                      done={isDone}
                      completedCount={completedCount}
                      dailyTarget={dailyTarget}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <span className="text-slate-500">אחראי: </span>
                      <span className="font-bold text-slate-800">
                        {lead?.display_name ?? 'לא שויך'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">פעולה: </span>
                      <span className="font-bold text-slate-800">
                        {aq.action_type}
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-500">מבצע ושעה: </span>
                      <span className="font-bold text-slate-800">
                        {latestLog
                          ? `${latestLog.user_display_name} • ${formatIsraelTime(latestLog.performed_at)}`
                          : 'טרם בוצע'}
                      </span>
                    </div>
                    {aq.teacher_ids && aq.teacher_ids.length > 0 && (
                      <div className="col-span-2">
                        <span className="text-indigo-700 font-semibold">
                          מורים מלווים:{' '}
                        </span>
                        <span className="font-bold text-indigo-900">
                          {aq.teacher_ids
                            .map(
                              (uid) =>
                                usersById.get(uid)?.display_name ?? 'מורה'
                            )
                            .join(', ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {latestLog?.note && (
                    <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700">
                      <span className="font-bold">הערה: </span>
                      {latestLog.note}
                    </p>
                  )}

                  {(cleaningScheduled || cleaningLog) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs">
                      {cleaningLog ? (
                        <span className="inline-flex items-center gap-1 font-bold text-sky-900">
                          <Sparkles className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                          ניקוי בוצע ע״י {cleaningLog.user_display_name}
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 font-bold text-amber-900">
                            <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                            ממתין לניקוי
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleQuickLogCleaning(aq)}
                            disabled={isCleaningThis}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-extrabold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
                          >
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            <span>{isCleaningThis ? 'מתעד...' : 'אישור ניקוי'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {aqIssues.map((issue) => (
                    <div
                      key={issue.id}
                      className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <IssueStatusBadge
                          status={issue.status}
                          description={issue.description}
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={buildIssueWhatsAppUrl({
                              aquariumName: aq.code_or_name,
                              location: aq.location,
                              description: issue.description,
                              reportedByName: issue.reported_by_name,
                              aquariumUrl: buildAquariumQrUrl(aq.id),
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white"
                          >
                            <MessageCircle className="h-3 w-3" aria-hidden="true" />
                            שיתוף ב-WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() => openResolveModal(issue, aq.code_or_name)}
                            className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-rose-800 ring-1 ring-inset ring-rose-200"
                          >
                            עדכון תקלה
                          </button>
                        </div>
                      </div>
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
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white p-1 pl-2 text-xs font-bold text-rose-800"
                        >
                          <img
                            src={issue.photo_data_url}
                            alt={`צילום תקלה: ${issue.description}`}
                            className="h-9 w-9 rounded object-cover"
                          />
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          צפייה בצילום
                        </button>
                      )}
                    </div>
                  ))}

                  {userCanQuickLog && !isDone && (
                    <button
                      type="button"
                      onClick={() => void handleQuickLogCare(aq)}
                      disabled={isLoggingThis}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isLoggingThis
                          ? 'מתעד...'
                          : dailyTarget > 1
                            ? `אישור ${aq.action_type} (${completedCount + 1}/${dailyTarget})`
                            : `אישור ${aq.action_type}`}
                      </span>
                    </button>
                  )}

                  <Link
                    to={`/aquariums/${aq.id}`}
                    className="btn-secondary w-full py-2 text-xs"
                  >
                    {isDone ? 'צפייה בפרטי האקווריום' : 'פתיחת דף האקווריום'}
                  </Link>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Teacher/Admin Quick Issue Status Modal */}
      <Modal
        isOpen={Boolean(selectedIssue)}
        onClose={() => !savingIssue && setSelectedIssue(null)}
        title="טיפול בתקלה"
        subtitle={
          selectedIssue
            ? `${selectedIssue.aquariumName} • ${selectedIssue.issue.description}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setSelectedIssue(null)}
              disabled={savingIssue}
              className="btn-secondary"
            >
              ביטול
            </button>
            <button
              type="submit"
              form="daily-resolve-issue-form"
              disabled={savingIssue}
              className="btn-primary"
            >
              {savingIssue ? 'שומר עדכון...' : 'שמירת סטטוס'}
            </button>
          </>
        }
      >
        <form
          id="daily-resolve-issue-form"
          onSubmit={handleSaveIssue}
          className="space-y-4"
        >
          {selectedIssue && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
              <div>
                <span className="font-bold">תיאור התקלה: </span>
                {selectedIssue.issue.description}
              </div>
              <div>
                <span className="font-bold">מדווח: </span>
                {selectedIssue.issue.reported_by_name}
                {selectedIssue.issue.reported_at
                  ? ` (${formatIsraelDateTime(selectedIssue.issue.reported_at)})`
                  : ''}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="daily-issue-status" className="label-field">
              סטטוס חדש
            </label>
            <select
              id="daily-issue-status"
              value={issueStatus}
              onChange={(e) => setIssueStatus(e.target.value as IssueStatus)}
              className="input-field"
            >
              <option value="open">פתוחה</option>
              <option value="in_progress">בטיפול</option>
              <option value="resolved">טופלה</option>
            </select>
          </div>

          <div>
            <label htmlFor="daily-issue-note" className="label-field">
              הערת פתרון / טיפול
            </label>
            <textarea
              id="daily-issue-note"
              rows={3}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="פרטו מה בוצע לטיפול בתקלה..."
              className="input-field resize-y"
            />
          </div>
        </form>
      </Modal>
      {/* Full-size Photo Lightbox */}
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
