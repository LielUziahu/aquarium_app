import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Edit3,
  Fish,
  History,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Thermometer,
  UserCheck,
  Users,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  canEditAquarium,
  canLogCare,
  canQuickLogCareWithoutQr,
  canReportIssue,
  getAquariumDailyFeedingsCount,
  isAquariumLead,
  isAquariumMember,
  isCleaningCareLog,
  logCareAction,
  logCleaningAction,
  subscribeAquariums,
  subscribeCareLogsByDateForUser,
  subscribeOpenIssuesForUser,
  subscribeUsers,
} from '../services';
import type { Aquarium, CareLog, IssueReport, User } from '../types/models';
import {
  formatScheduleDaysHebrew,
  formatWeeklyFrequencyHebrew,
  getIsraelDateKey,
  isScheduledForDate,
} from '../utils/israelTime';
import {
  AquariumStatusBadge,
  AquariumThumbnail,
  CareStatusBadge,
  EmptyState,
  ErrorAlert,
  HolidayBadge,
  IssueStatusBadge,
  LoadingSpinner,
  TempCheckPromptModal,
  LocationBadge,
  PhotoLightboxModal,
  PurposeBadge,
  ReportIssueModal,
  useToast,
} from '../components/common';

type StatusFilter = 'active' | 'closed' | 'all';

export function AquariumsListPage() {
  const { userProfile, systemSettings } = useAuth();
  const { showToast } = useToast();
  const [aquariums, setAquariums] = useState<Aquarium[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [openIssues, setOpenIssues] = useState<IssueReport[]>([]);
  const [todayLogs, setTodayLogs] = useState<CareLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [purposeFilter, setPurposeFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [assignedOnly, setAssignedOnly] = useState(false);
  const [loggingById, setLoggingById] = useState<Record<string, boolean>>({});
  const [cleaningById, setCleaningById] = useState<Record<string, boolean>>({});
  const [reportAquarium, setReportAquarium] = useState<Aquarium | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  const todayKey = getIsraelDateKey();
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
          `תועדה פעולת ${aq.action_type} באקווריום ${aq.code_or_name} בהצלחה!`,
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

  const handleQuickLogCleaning = async (aq: Aquarium) => {
    if (!userProfile || cleaningById[aq.id]) return;
    setCleaningById((prev) => ({ ...prev, [aq.id]: true }));
    try {
      const result = await logCleaningAction(aq, userProfile, null, todayKey);
      if (result.alreadyLoggedToday) {
        showToast(
          `ניקוי כבר בוצע היום באקווריום ${aq.code_or_name}`,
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

  useEffect(() => {
    if (!userProfile) return;
    setLoading(true);
    setError(null);

    const unsubAquariums = subscribeAquariums(
      { user: userProfile, settings: systemSettings, status: 'all' },
      (list) => {
        setAquariums(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubUsers = subscribeUsers(
      (userList) => setUsers(userList),
      () => {
        // Non-fatal if user names fail to resolve
      }
    );

    return () => {
      unsubAquariums();
      unsubUsers();
    };
  }, [userProfile, systemSettings]);

  const aquariumIdsKey = useMemo(
    () => aquariums.map((a) => a.id).sort().join(','),
    [aquariums]
  );

  useEffect(() => {
    if (!userProfile) return;
    const aquariumIds = aquariumIdsKey ? aquariumIdsKey.split(',') : [];

    const unsubIssues = subscribeOpenIssuesForUser(
      { user: userProfile, settings: systemSettings, aquariumIds },
      (issues) => setOpenIssues(issues)
    );

    const unsubLogs = subscribeCareLogsByDateForUser(
      { user: userProfile, settings: systemSettings, aquariumIds, dateKey: todayKey },
      (logs) => setTodayLogs(logs)
    );

    return () => {
      unsubIssues();
      unsubLogs();
    };
  }, [userProfile, systemSettings, aquariumIdsKey, todayKey]);

  const usersById = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const issuesByAquarium = useMemo(() => {
    const map = new Map<string, IssueReport[]>();
    for (const issue of openIssues) {
      const list = map.get(issue.aquarium_id) ?? [];
      list.push(issue);
      map.set(issue.aquarium_id, list);
    }
    return map;
  }, [openIssues]);

  const todayLogsByAquarium = useMemo(() => {
    const map = new Map<string, CareLog[]>();
    for (const log of todayLogs) {
      if (isCleaningCareLog(log)) continue;
      const list = map.get(log.aquarium_id) ?? [];
      list.push(log);
      map.set(log.aquarium_id, list);
    }
    return map;
  }, [todayLogs]);

  const todayCleaningByAquarium = useMemo(() => {
    const map = new Map<string, CareLog>();
    for (const log of todayLogs) {
      if (isCleaningCareLog(log) && !map.has(log.aquarium_id)) {
        map.set(log.aquarium_id, log);
      }
    }
    return map;
  }, [todayLogs]);

  const availablePurposes = useMemo(() => {
    const set = new Set<string>(systemSettings.purposes);
    aquariums.forEach((a) => {
      if (a.purpose.trim()) set.add(a.purpose.trim());
    });
    return Array.from(set);
  }, [systemSettings.purposes, aquariums]);

  const availableLocations = useMemo(() => {
    const set = new Set<string>(systemSettings.locations ?? []);
    aquariums.forEach((a) => {
      if (a.location?.trim()) set.add(a.location.trim());
    });
    return Array.from(set);
  }, [systemSettings.locations, aquariums]);

  const counts = useMemo(() => {
    let active = 0;
    let closed = 0;
    for (const aq of aquariums) {
      if (aq.status === 'active') active += 1;
      else closed += 1;
    }
    return { active, closed, all: aquariums.length };
  }, [aquariums]);

  const assignedToMeCount = useMemo(() => {
    const myUid = userProfile?.uid ?? '';
    if (!myUid) return 0;
    return aquariums.filter(
      (aq) =>
        (statusFilter === 'all' || aq.status === statusFilter) &&
        (aq.lead_student_id === myUid ||
          aq.member_ids.includes(myUid) ||
          (aq.teacher_ids ?? []).includes(myUid))
    ).length;
  }, [aquariums, statusFilter, userProfile?.uid]);

  const filteredAquariums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const myUid = userProfile?.uid ?? '';
    return aquariums.filter((aq) => {
      if (statusFilter !== 'all' && aq.status !== statusFilter) return false;
      if (assignedOnly && myUid) {
        const isAssignedToMe =
          aq.lead_student_id === myUid ||
          aq.member_ids.includes(myUid) ||
          (aq.teacher_ids ?? []).includes(myUid);
        if (!isAssignedToMe) return false;
      }
      if (purposeFilter !== 'all' && aq.purpose !== purposeFilter) return false;
      if (locationFilter !== 'all' && (aq.location?.trim() ?? '') !== locationFilter) {
        return false;
      }
      if (!q) return true;

      const leadName = usersById.get(aq.lead_student_id)?.display_name ?? '';
      const teacherNames = (aq.teacher_ids ?? [])
        .map((uid) => usersById.get(uid)?.display_name ?? '')
        .filter(Boolean);
      const haystack = [
        aq.code_or_name,
        aq.description,
        aq.contents,
        aq.purpose,
        aq.location ?? '',
        aq.action_type,
        ...(aq.feeding_plan ?? []).map((f) => `${f.food} ${f.amount}`),
        leadName,
        ...teacherNames,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    aquariums,
    statusFilter,
    assignedOnly,
    purposeFilter,
    locationFilter,
    searchQuery,
    usersById,
    userProfile?.uid,
  ]);

  if (!userProfile) return null;

  return (
    <div dir="rtl" className="space-y-6 text-right">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            רשימת אקווריומים
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {userProfile.role === 'student' && !systemSettings.students_view_all_aquariums
              ? 'האקווריומים שאליהם הנך משויך/ת במגמה לחקלאות ימית'
              : 'צפייה, ניהול ומעקב אחר כלל האקווריומים במערכת'}
          </p>
        </div>

        <Link
          to="/aquariums/new"
          className="btn-primary w-full py-3.5 px-5 text-base font-extrabold shadow-md sm:w-auto sm:py-3 sm:text-sm"
        >
          <Plus className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />
          הוספת אקווריום חדש
        </Link>
      </div>

      {/* Filters & Search Bar */}
      <div className="card p-4 space-y-3.5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Search Input */}
          <div className="relative md:col-span-4">
            <Search
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש לפי שם, מיקום, תכולה או אחראי..."
              aria-label="חיפוש אקווריומים"
              className="input-field pr-10"
            />
          </div>

          {/* Room / Location Filter */}
          <div className="md:col-span-3">
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="סינון לפי מיקום או חממה"
              className="input-field"
            >
              <option value="all">כל המיקומים</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          {/* Purpose Filter */}
          <div className="md:col-span-2">
            <select
              value={purposeFilter}
              onChange={(e) => setPurposeFilter(e.target.value)}
              aria-label="סינון לפי ייעוד"
              className="input-field"
            >
              <option value="all">כל הייעודים</option>
              {availablePurposes.map((purpose) => (
                <option key={purpose} value={purpose}>
                  {purpose}
                </option>
              ))}
            </select>
          </div>

          {/* Status Segmented Tabs */}
          <div className="md:col-span-3">
            <div
              role="group"
              aria-label="סינון לפי סטטוס"
              className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
            >
              {(
                [
                  { id: 'active', label: `פעילים (${counts.active})` },
                  { id: 'closed', label: `סגורים (${counts.closed})` },
                  { id: 'all', label: `הכל (${counts.all})` },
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

        {/* Quick "Assigned to Me" Filter Toggle (Students & Teachers) */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
          <button
            type="button"
            onClick={() => setAssignedOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              assignedOnly
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-900'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>משויכים אליי ({assignedToMeCount})</span>
          </button>
          {assignedOnly && (
            <button
              type="button"
              onClick={() => setAssignedOnly(false)}
              className="text-xs font-semibold text-slate-500 underline hover:text-slate-800"
            >
              הצג את כל האקווריומים
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && <ErrorAlert title="שגיאה בטעינת האקווריומים" message={error} />}

      {/* Content */}
      {loading ? (
        <LoadingSpinner label="טוען רשימת אקווריומים..." />
      ) : filteredAquariums.length === 0 ? (
        <EmptyState
          icon={<Fish className="h-6 w-6" aria-hidden="true" />}
          title={
            aquariums.length === 0
              ? 'עדיין אין אקווריומים להצגה'
              : 'לא נמצאו אקווריומים התואמים לסינון'
          }
          description={
            aquariums.length === 0
              ? 'צרו אקווריום חדש כדי להגדיר ימי טיפול, לשייך קבוצה ולהפיק קוד QR שיישלח אוטומטית למנהל המערכת להדפסה.'
              : 'נסו לשנות את מילות החיפוש או לעבור בין אקווריומים פעילים וסגורים.'
          }
          action={
            aquariums.length === 0 ? (
              <Link
                to="/aquariums/new"
                className="btn-primary py-3 px-6 text-base font-extrabold shadow-md"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                הוספת אקווריום חדש
              </Link>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPurposeFilter('all');
                    setLocationFilter('all');
                    setStatusFilter('all');
                  }}
                  className="btn-secondary"
                >
                  איפוס סינון
                </button>
                <Link to="/aquariums/new" className="btn-primary">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  הוספת אקווריום חדש
                </Link>
              </div>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredAquariums.map((aq) => {
            const leadUser = usersById.get(aq.lead_student_id);
            const aqOpenIssues = issuesByAquarium.get(aq.id) ?? [];
            const aqTodayLogs = todayLogsByAquarium.get(aq.id) ?? [];
            const dailyTarget = getAquariumDailyFeedingsCount(aq);
            const completedCount = aqTodayLogs.length;
            const scheduledToday =
              aq.status === 'active' && isScheduledForDate(aq.schedule_days, todayKey);
            const isDoneToday = completedCount >= dailyTarget;
            const userCanEdit = canEditAquarium(userProfile, aq, systemSettings);
            const userCanQuickLog = canQuickLogCareWithoutQr(userProfile, aq);
            const userCanReport = canReportIssue(userProfile, aq);
            const isLoggingThis = Boolean(loggingById[aq.id]);
            const isCleaningThis = Boolean(cleaningById[aq.id]);
            const todayCleaningLog = todayCleaningByAquarium.get(aq.id) ?? null;
            const userCanClean =
              aq.status === 'active' && canLogCare(userProfile, aq);
            const isLead = isAquariumLead(aq, userProfile.uid);
            const isMember = isAquariumMember(aq, userProfile.uid);

            return (
              <article
                key={aq.id}
                className={`card flex flex-col justify-between overflow-hidden transition hover:shadow-md ${
                  aqOpenIssues.length > 0
                    ? 'border-rose-300 ring-1 ring-rose-100'
                    : aq.status === 'closed'
                      ? 'opacity-85 bg-slate-50/60'
                      : 'hover:border-teal-300'
                }`}
              >
                <div className="p-5 space-y-3.5">
                  {/* Top Row: Thumbnail, Title & Status */}
                  <div className="flex items-start justify-between gap-3">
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
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                            {aq.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <AquariumStatusBadge status={aq.status} />
                  </div>

                  {/* Independent Status Badges: Purpose, Location, Role, Today's Care, Open Malfunctions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {aq.purpose && <PurposeBadge purpose={aq.purpose} />}
                    <LocationBadge location={aq.location} />
                    {aq.needs_holiday_care && (
                      <HolidayBadge label="כולל שבתות וחגים" />
                    )}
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

                    {userProfile.role === 'student' && (
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          isLead
                            ? 'border-teal-200 bg-teal-50 text-teal-800'
                            : isMember
                              ? 'border-sky-200 bg-sky-50 text-sky-800'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isLead
                          ? 'תלמיד אחראי'
                          : isMember
                            ? 'חבר בקבוצה'
                            : 'צפייה בלבד'}
                      </span>
                    )}

                    {aq.status === 'active' &&
                      (scheduledToday || completedCount > 0) && (
                        <CareStatusBadge
                          done={isDoneToday}
                          actionType={aq.action_type}
                          completedCount={completedCount}
                          dailyTarget={dailyTarget}
                        />
                      )}

                    {aqOpenIssues.length > 0 && (
                      <IssueStatusBadge
                        status={aqOpenIssues[0].status}
                        description={
                          aqOpenIssues.length === 1
                            ? aqOpenIssues[0].description
                            : `${aqOpenIssues.length} תקלות פתוחות`
                        }
                      />
                    )}
                  </div>

                  {/* Metadata Rows */}
                  <dl className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="inline-flex items-center gap-1.5 font-semibold text-slate-500">
                        <Users className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                        אחראי וקבוצה
                      </dt>
                      <dd className="truncate font-semibold text-slate-800">
                        {leadUser?.display_name ?? 'לא שויך'}
                        {aq.member_ids.length > 1 && (
                          <span className="mr-1 font-normal text-slate-500">
                            (+{aq.member_ids.length - 1})
                          </span>
                        )}
                      </dd>
                    </div>

                    {aq.teacher_ids && aq.teacher_ids.length > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <dt className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-500">
                          <UserCheck
                            className="h-3.5 w-3.5 text-indigo-600"
                            aria-hidden="true"
                          />
                          מורים מלווים
                        </dt>
                        <dd className="truncate font-semibold text-indigo-900">
                          {aq.teacher_ids
                            .map((uid) => usersById.get(uid)?.display_name ?? 'מורה')
                            .join(', ')}
                        </dd>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <dt className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-500">
                        <Calendar className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                        ימי האכלה
                      </dt>
                      <dd className="truncate font-medium text-slate-800">
                        {formatScheduleDaysHebrew(aq.schedule_days, true)}
                        {aq.needs_holiday_care && (
                          <span className="font-semibold text-amber-800">
                            {' '}• כולל שבתות וחגים
                          </span>
                        )}
                        {' • '}
                        <span className="text-slate-500">
                          {formatWeeklyFrequencyHebrew(aq.schedule_days)}
                        </span>
                      </dd>
                    </div>

                    {aq.cleaning_days && aq.cleaning_days.length > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <dt className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-500">
                          <Sparkles className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                          ימי ניקוי
                        </dt>
                        <dd className="truncate font-medium text-sky-900">
                          {formatScheduleDaysHebrew(aq.cleaning_days, true)} •{' '}
                          <span className="text-slate-500">
                            {formatWeeklyFrequencyHebrew(aq.cleaning_days)}
                          </span>
                        </dd>
                      </div>
                    )}

                    {aq.contents && (
                      <div className="flex items-start justify-between gap-2">
                        <dt className="shrink-0 font-semibold text-slate-500">תכולה</dt>
                        <dd className="line-clamp-1 text-right text-slate-700">
                          {aq.contents}
                        </dd>
                      </div>
                    )}

                    {aq.feeding_plan && aq.feeding_plan.length > 0 && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-cyan-50/70 px-2.5 py-1.5 text-cyan-950">
                        <dt className="inline-flex shrink-0 items-center gap-1 font-bold text-teal-800">
                          <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
                          תפריט
                        </dt>
                        <dd className="truncate font-semibold">
                          {aq.feeding_plan[0].food} ({aq.feeding_plan[0].amount})
                          {aq.feeding_plan.length > 1 && (
                            <span className="mr-1 font-bold text-teal-700">
                              +{aq.feeding_plan.length - 1}
                            </span>
                          )}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {aqOpenIssues.length > 0 && (
                    <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-rose-600"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        תקלה פעילה: {aqOpenIssues[0].description}
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Quick Actions Footer */}
                <div className="space-y-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3">
                  {userCanQuickLog && !isDoneToday && (
                    <button
                      type="button"
                      onClick={() => void handleQuickLogCare(aq)}
                      disabled={isLoggingThis}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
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

                  {userCanQuickLog && isDoneToday && (
                    <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-1.5 text-xs font-extrabold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      <span>
                        {dailyTarget > 1
                          ? `בוצעו ${dailyTarget}/${dailyTarget} היום`
                          : 'בוצע היום'}
                      </span>
                    </div>
                  )}

                  {userCanClean && !todayCleaningLog && (
                    <button
                      type="button"
                      onClick={() => void handleQuickLogCleaning(aq)}
                      disabled={isCleaningThis}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isCleaningThis ? 'מתעד ניקוי...' : 'אישור ניקוי'}</span>
                    </button>
                  )}

                  {userCanClean && todayCleaningLog && (
                    <div className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 py-1.5 text-xs font-extrabold text-sky-800">
                      <Sparkles className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                      <span>ניקוי בוצע היום</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to={`/aquariums/${aq.id}`}
                      className="btn-primary flex-1 py-2 text-xs"
                    >
                      פתיחת אקווריום
                    </Link>

                    {aq.status === 'active' && userCanReport && (
                      <button
                        type="button"
                        onClick={() => setReportAquarium(aq)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 transition hover:bg-rose-100"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        דיווח תקלה
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      <Link
                        to={`/aquariums/${aq.id}/qr`}
                        title="הדפסת תווית QR"
                        aria-label={`הדפסת QR עבור ${aq.code_or_name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
                      >
                        <QrCode className="h-4 w-4" aria-hidden="true" />
                      </Link>
                      <Link
                        to={`/aquariums/${aq.id}/history`}
                        title="היסטוריית טיפולים ותקלות"
                        aria-label={`היסטוריה עבור ${aq.code_or_name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
                      >
                        <History className="h-4 w-4" aria-hidden="true" />
                      </Link>
                      {userCanEdit && (
                        <Link
                          to={`/aquariums/${aq.id}/edit`}
                          title="עריכת פרטי אקווריום"
                          aria-label={`עריכת ${aq.code_or_name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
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
