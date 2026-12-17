import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Fish,
  History,
  Lock,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  RotateCcw,
  Sparkles,
  Sun,
  Thermometer,
  Trash2,
  UserCheck,
  Users,
  Utensils,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  canCloseAquarium,
  canEditAquarium,
  canEditFeedingPlan,
  canLogCare,
  canManageIssues,
  canReopenAquarium,
  canReportIssue,
  closeAquarium,
  getAquariumDailyFeedingsCount,
  isAquariumLead,
  isCleaningCareLog,
  logCareAction,
  logCleaningAction,
  MAX_FEEDING_PLAN_ITEMS,
  normalizeFeedingPlan,
  reopenAquarium,
  resolveAquariumMembers,
  subscribeAquarium,
  subscribeCareLogsForAquariumOnDate,
  subscribeIssuesForAquarium,
  subscribeUsers,
  updateAquariumFeedingPlan,
  updateIssueStatus,
} from '../services';
import type {
  Aquarium,
  CareLog,
  FeedingPlanItem,
  IssueReport,
  IssueStatus,
  User,
} from '../types/models';
import {
  formatIsraelDateTime,
  formatIsraelDateWithDay,
  formatIsraelTime,
  formatScheduleDaysHebrew,
  formatWeeklyFrequencyHebrew,
  getIsraelDateKey,
  isScheduledForDate,
} from '../utils/israelTime';
import {
  evaluateTemperatureRange,
  formatTempRangeLabel,
} from '../utils/tempRange';
import { buildIssueWhatsAppUrl } from '../utils/whatsappShare';
import {
  AquariumStatusBadge,
  AquariumThumbnail,
  buildAquariumQrUrl,
  CareStatusBadge,
  ErrorAlert,
  HolidayBadge,
  IssueStatusBadge,
  LoadingSpinner,
  LocationBadge,
  Modal,
  PhotoLightboxModal,
  PurposeBadge,
  ReportIssueModal,
  useToast,
} from '../components/common';

export function AquariumDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { userProfile, systemSettings, isTeacherOrAdmin } = useAuth();
  const { showToast } = useToast();

  const [aquarium, setAquarium] = useState<Aquarium | null>(null);
  const [todayLogs, setTodayLogs] = useState<CareLog[]>([]);
  const [allIssues, setAllIssues] = useState<IssueReport[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Treatment confirmation state
  const [careNote, setCareNote] = useState('');
  const [temperatureInput, setTemperatureInput] = useState('');
  const [loggingCare, setLoggingCare] = useState(false);
  const [careError, setCareError] = useState<string | null>(null);
  const [extraLogModalOpen, setExtraLogModalOpen] = useState(false);

  // Separate daily cleaning confirmation state
  const [cleaningNote, setCleaningNote] = useState('');
  const [loggingCleaning, setLoggingCleaning] = useState(false);
  const [cleaningError, setCleaningError] = useState<string | null>(null);

  // Independent malfunction report modal state
  const [reportModalOpen, setReportModalOpen] = useState(false);

  // Photo lightbox modal state
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  // Close / reopen aquarium modal state
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closingAquarium, setClosingAquarium] = useState(false);
  const [reopeningAquarium, setReopeningAquarium] = useState(false);

  // Teacher/Admin quick issue status modal
  const [editingIssue, setEditingIssue] = useState<IssueReport | null>(null);
  const [nextIssueStatus, setNextIssueStatus] = useState<IssueStatus>('resolved');
  const [resolutionNote, setResolutionNote] = useState('');
  const [savingIssueStatus, setSavingIssueStatus] = useState(false);

  // Teacher/Admin inline feeding plan edit modal
  const [feedingModalOpen, setFeedingModalOpen] = useState(false);
  const [draftFeedingRows, setDraftFeedingRows] = useState<FeedingPlanItem[]>([]);
  const [feedingModalError, setFeedingModalError] = useState<string | null>(null);
  const [savingFeedingPlan, setSavingFeedingPlan] = useState(false);

  const todayKey = getIsraelDateKey();

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);

    const unsubAq = subscribeAquarium(
      id,
      (aq) => {
        setAquarium(aq);
        setLoading(false);
      },
      (err) => {
        setLoadError(err.message);
        setLoading(false);
      }
    );

    const unsubLogs = subscribeCareLogsForAquariumOnDate(id, todayKey, (logs) =>
      setTodayLogs(logs)
    );

    const unsubIssues = subscribeIssuesForAquarium(id, (issues) =>
      setAllIssues(issues)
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
  }, [id, todayKey]);

  const activeIssues = useMemo(
    () =>
      allIssues.filter(
        (issue) => issue.status === 'open' || issue.status === 'in_progress'
      ),
    [allIssues]
  );

  const members = useMemo(
    () => (aquarium ? resolveAquariumMembers(aquarium, users) : []),
    [aquarium, users]
  );

  const leadMember = useMemo(
    () => members.find((m) => m.is_lead) ?? null,
    [members]
  );

  const otherMembers = useMemo(
    () => members.filter((m) => !m.is_lead),
    [members]
  );

  const assignedTeachers = useMemo(() => {
    const ids = aquarium?.teacher_ids ?? [];
    if (ids.length === 0) return [];
    const byId = new Map(users.map((u) => [u.uid, u]));
    return ids.map((uid) => ({
      uid,
      display_name: byId.get(uid)?.display_name ?? 'מורה מלווה',
    }));
  }, [aquarium?.teacher_ids, users]);

  const scheduledToday = useMemo(
    () =>
      aquarium ? isScheduledForDate(aquarium.schedule_days, todayKey) : false,
    [aquarium, todayKey]
  );

  const cleaningScheduledToday = useMemo(
    () =>
      aquarium
        ? isScheduledForDate(aquarium.cleaning_days ?? [], todayKey)
        : false,
    [aquarium, todayKey]
  );

  const dailyTarget = useMemo(
    () => (aquarium ? getAquariumDailyFeedingsCount(aquarium) : 1),
    [aquarium]
  );

  const todayFeedingLogs = useMemo(
    () => todayLogs.filter((log) => !isCleaningCareLog(log)),
    [todayLogs]
  );

  const todayCleaningLog = useMemo(
    () => todayLogs.find((log) => isCleaningCareLog(log)) ?? null,
    [todayLogs]
  );

  const completedTodayCount = todayFeedingLogs.length;
  const latestTodayLog = todayFeedingLogs[0] ?? null;
  const allDoneToday = completedTodayCount >= dailyTarget;
  const partiallyDoneToday =
    completedTodayCount > 0 && completedTodayCount < dailyTarget;

  const tempRangeLabel = useMemo(
    () =>
      aquarium
        ? formatTempRangeLabel(aquarium.temp_min_c, aquarium.temp_max_c)
        : '',
    [aquarium]
  );

  const liveTempStatus = useMemo(() => {
    if (!aquarium?.requires_temp_check) return null;
    const trimmed = temperatureInput.trim().replace(',', '.');
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return null;
    return evaluateTemperatureRange(num, aquarium);
  }, [aquarium, temperatureInput]);

  const userCanDuplicate = useMemo(() => {
    if (!aquarium || !userProfile) return false;
    return isTeacherOrAdmin || isAquariumLead(aquarium, userProfile.uid);
  }, [aquarium, userProfile, isTeacherOrAdmin]);

  const userCanLog = useMemo(
    () => (aquarium ? canLogCare(userProfile, aquarium) : false),
    [userProfile, aquarium]
  );

  const userCanReport = useMemo(
    () => (aquarium ? canReportIssue(userProfile, aquarium) : false),
    [userProfile, aquarium]
  );

  const userCanEdit = useMemo(
    () =>
      aquarium ? canEditAquarium(userProfile, aquarium, systemSettings) : false,
    [userProfile, aquarium, systemSettings]
  );

  const userCanClose = useMemo(
    () => (aquarium ? canCloseAquarium(userProfile, aquarium) : false),
    [userProfile, aquarium]
  );

  const userCanReopen = useMemo(
    () => (aquarium ? canReopenAquarium(userProfile, aquarium) : false),
    [userProfile, aquarium]
  );

  const userCanManageIssues = useMemo(
    () => canManageIssues(userProfile),
    [userProfile]
  );

  const userCanEditFeeding = useMemo(
    () => (aquarium ? canEditFeedingPlan(userProfile, aquarium) : false),
    [userProfile, aquarium]
  );

  const openFeedingModal = () => {
    if (!aquarium) return;
    const current = aquarium.feeding_plan ?? [];
    setDraftFeedingRows(
      current.length > 0
        ? current.map((item) => ({ ...item }))
        : [{ food: '', amount: '' }]
    );
    setFeedingModalError(null);
    setFeedingModalOpen(true);
  };

  const handleSaveFeedingPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aquarium || !userProfile || savingFeedingPlan) return;
    setFeedingModalError(null);

    let normalized: FeedingPlanItem[];
    try {
      normalized = normalizeFeedingPlan(draftFeedingRows);
    } catch (err) {
      setFeedingModalError(
        err instanceof Error
          ? err.message
          : 'בכל שורה בתפריט ההאכלה יש להזין גם מזון וגם כמות.'
      );
      return;
    }

    setSavingFeedingPlan(true);
    try {
      await updateAquariumFeedingPlan(aquarium.id, normalized, userProfile);
      setFeedingModalOpen(false);
      showToast('תפריט ההאכלה עודכן בהצלחה', 'success');
    } catch (err) {
      setFeedingModalError(
        err instanceof Error ? err.message : 'שגיאה בעדכון תפריט ההאכלה.'
      );
    } finally {
      setSavingFeedingPlan(false);
    }
  };

  const handleConfirmCare = useCallback(
    async (allowAdditionalToday = false) => {
      if (!aquarium || !userProfile || loggingCare) return;
      setCareError(null);

      let parsedTemp: number | null = null;
      if (aquarium.requires_temp_check) {
        const trimmedTemp = temperatureInput.trim().replace(',', '.');
        if (!trimmedTemp) {
          setCareError('נא למלא את הטמפרטורה במיכל (°C) לפני אישור ההאכלה.');
          return;
        }
        const num = Number(trimmedTemp);
        if (!Number.isFinite(num) || num < -10 || num > 60) {
          setCareError('יש להזין ערך טמפרטורה תקין במעלות צלזיוס (לדוגמה 24.5).');
          return;
        }
        parsedTemp = Math.round(num * 10) / 10;
      }

      setLoggingCare(true);

      try {
        const result = await logCareAction(
          {
            aquarium_id: aquarium.id,
            action_type: aquarium.action_type,
            temperature_c: parsedTemp,
            note: careNote.trim() || null,
            date_key: todayKey,
            allowAdditionalToday,
            ...(allowAdditionalToday
              ? { idempotencyKey: `${Date.now()}` }
              : {}),
          },
          userProfile,
          aquarium
        );

        if (result.alreadyLoggedToday) {
          const existingTime = formatIsraelTime(result.log.performed_at);
          showToast(
            dailyTarget > 1
              ? `הושלמו כל ${dailyTarget} ההאכלות להיום (אחרונה ע״י ${result.log.user_display_name}${
                  existingTime ? ` בשעה ${existingTime}` : ''
                })`
              : `כבר בוצעה ${result.log.action_type} היום על ידי ${result.log.user_display_name}${
                  existingTime ? ` בשעה ${existingTime}` : ''
                }`,
            'warning'
          );
        } else {
          setCareNote('');
          setTemperatureInput('');
          setExtraLogModalOpen(false);
          const nextDone = result.completedCountToday ?? completedTodayCount + 1;
          const savedTempStatus =
            parsedTemp !== null
              ? evaluateTemperatureRange(parsedTemp, aquarium)
              : null;
          if (result.queuedOffline) {
            showToast(
              'אין קליטה — תיעוד הפעולה נשמר במכשיר ויסתנכרן אוטומטית עם חזרת החיבור',
              'warning'
            );
          } else if (savedTempStatus?.outOfRange) {
            showToast(
              `אזהרה: חריגת טמפרטורה (${parsedTemp}°C${
                tempRangeLabel ? ` • טווח תקין: ${tempRangeLabel}` : ''
              })! נשלחה התראה מיידית למורים ולמנהלים.`,
              'error'
            );
          } else if (dailyTarget > 1) {
            showToast(
              `תועדה פעולת ${aquarium.action_type} (${nextDone}/${dailyTarget})${
                parsedTemp !== null ? ` • ${parsedTemp}°C` : ''
              } בהצלחה!`,
              'success'
            );
          } else {
            showToast(
              `בוצעה ותועדה פעולת ${aquarium.action_type}${
                parsedTemp !== null ? ` (${parsedTemp}°C)` : ''
              } בהצלחה!`,
              'success'
            );
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'שגיאה בשמירת תיעוד הפעולה. נסו שוב.';
        setCareError(msg);
      } finally {
        setLoggingCare(false);
      }
    },
    [
      aquarium,
      userProfile,
      loggingCare,
      careNote,
      temperatureInput,
      todayKey,
      dailyTarget,
      completedTodayCount,
      tempRangeLabel,
      showToast,
    ]
  );

  const handleConfirmCleaning = useCallback(async () => {
    if (!aquarium || !userProfile || loggingCleaning) return;
    setCleaningError(null);
    setLoggingCleaning(true);
    try {
      const result = await logCleaningAction(
        aquarium,
        userProfile,
        cleaningNote.trim() || null,
        todayKey
      );
      if (result.alreadyLoggedToday) {
        const existingTime = formatIsraelTime(result.log.performed_at);
        showToast(
          `ניקוי כבר בוצע היום ע״י ${result.log.user_display_name}${
            existingTime ? ` בשעה ${existingTime}` : ''
          }`,
          'warning'
        );
      } else {
        setCleaningNote('');
        if (result.queuedOffline) {
          showToast(
            'אין קליטה — תיעוד הניקוי נשמר במכשיר ויסתנכרן אוטומטית עם חזרת החיבור',
            'warning'
          );
        } else {
          showToast('ניקוי האקווריום תועד בהצלחה!', 'success');
        }
      }
    } catch (err) {
      setCleaningError(
        err instanceof Error
          ? err.message
          : 'שגיאה בשמירת תיעוד הניקוי. נסו שוב.'
      );
    } finally {
      setLoggingCleaning(false);
    }
  }, [aquarium, userProfile, loggingCleaning, cleaningNote, todayKey, showToast]);

  const handleCloseAquarium = async () => {
    if (!aquarium || !userProfile || closingAquarium) return;
    setClosingAquarium(true);
    try {
      await closeAquarium(aquarium.id, userProfile);
      setCloseModalOpen(false);
      showToast('האקווריום הועבר לסטטוס "לא פעיל". ההיסטוריה נשמרה לצפייה בלבד.', 'info');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בעדכון סטטוס האקווריום.';
      showToast(msg, 'error');
    } finally {
      setClosingAquarium(false);
    }
  };

  const handleReopenAquarium = async () => {
    if (!aquarium || !userProfile || reopeningAquarium) return;
    setReopeningAquarium(true);
    try {
      await reopenAquarium(aquarium.id, userProfile);
      showToast('האקווריום הוחזר לסטטוס "פעיל" בהצלחה', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בהפעלת האקווריום מחדש.';
      showToast(msg, 'error');
    } finally {
      setReopeningAquarium(false);
    }
  };

  const openIssueResolutionModal = (issue: IssueReport) => {
    setEditingIssue(issue);
    setNextIssueStatus(issue.status === 'open' ? 'resolved' : issue.status);
    setResolutionNote(issue.resolution_note ?? '');
  };

  const handleSaveIssueStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIssue || !userProfile || savingIssueStatus) return;

    setSavingIssueStatus(true);
    try {
      await updateIssueStatus(
        editingIssue.id,
        {
          status: nextIssueStatus,
          resolution_note: resolutionNote.trim() || null,
        },
        userProfile
      );
      setEditingIssue(null);
      showToast('סטטוס התקלה עודכן בהצלחה', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בעדכון סטטוס התקלה.';
      showToast(msg, 'error');
    } finally {
      setSavingIssueStatus(false);
    }
  };

  if (!userProfile) return null;

  if (loading) {
    return <LoadingSpinner fullPage label="טוען את פרטי האקווריום..." />;
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorAlert title="לא ניתן לטעון את האקווריום" message={loadError} />
        <Link to="/aquariums" className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    );
  }

  if (!aquarium) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorAlert
          title="האקווריום לא נמצא"
          message="הקישור או קוד ה-QR שנסרק אינו תואם לאקווריום קיים במערכת."
        />
        <Link to="/aquariums" className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    );
  }

  const latestLogTime = latestTodayLog
    ? formatIsraelTime(latestTodayLog.performed_at)
    : '';

  return (
    <div dir="rtl" className="mx-auto max-w-3xl space-y-5 text-right">
      {/* Top Breadcrumb & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/aquariums"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-900"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          לכל האקווריומים
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {aquarium.status === 'active' && userCanReport && (
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 shadow-sm transition hover:bg-rose-100"
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              דיווח תקלה
            </button>
          )}
          <Link
            to={`/aquariums/${aquarium.id}/qr`}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            הדפסת QR
          </Link>
          <Link
            to={`/aquariums/${aquarium.id}/history`}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <History className="h-4 w-4" aria-hidden="true" />
            היסטוריה
          </Link>
          {userCanEdit && (
            <Link
              to={`/aquariums/${aquarium.id}/edit`}
              className="btn-secondary px-3 py-2 text-xs"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              עריכה
            </Link>
          )}
          {userCanDuplicate && (
            <Link
              to={`/aquariums/new?duplicateFrom=${aquarium.id}`}
              className="btn-secondary px-3 py-2 text-xs"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              שכפול אקווריום
            </Link>
          )}
        </div>
      </div>

      {/* Aquarium Hero Header Card */}
      <section className="card overflow-hidden">
        <div className="bg-gradient-to-l from-teal-800 via-teal-700 to-cyan-700 px-5 py-5 text-white sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-4">
              <AquariumThumbnail
                photoUrl={aquarium.photo_data_url}
                name={aquarium.code_or_name}
                size="lg"
                onClick={
                  aquarium.photo_data_url
                    ? () =>
                        setLightboxPhoto({
                          url: aquarium.photo_data_url!,
                          title: `תמונת האקווריום: ${aquarium.code_or_name}`,
                          subtitle: aquarium.location?.trim() || undefined,
                        })
                    : undefined
                }
                className="border-white/30 ring-2 ring-white/25"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-teal-50">
                    <Fish className="h-3.5 w-3.5" aria-hidden="true" />
                    {aquarium.purpose || 'אקווריום'}
                  </span>
                  {aquarium.location?.trim() && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-teal-50">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {aquarium.location}
                    </span>
                  )}
                  {aquarium.needs_holiday_care && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 px-2.5 py-0.5 text-xs font-bold text-amber-100 ring-1 ring-inset ring-amber-300/40">
                      <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                      כולל שבתות וחגים
                    </span>
                  )}
                  {aquarium.requires_temp_check && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-400/25 px-2.5 py-0.5 text-xs font-bold text-rose-50 ring-1 ring-inset ring-rose-300/40">
                      <Thermometer className="h-3.5 w-3.5" aria-hidden="true" />
                      מיכל שדורש בדיקת טמפרטורה
                    </span>
                  )}
                  {dailyTarget > 1 && (
                    <span className="inline-flex items-center rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold text-white">
                      {dailyTarget} האכלות ביום
                    </span>
                  )}
                  <span className="text-xs text-teal-100">
                    {formatIsraelDateWithDay(todayKey)}
                  </span>
                </div>
                <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {aquarium.code_or_name}
                </h1>
                {aquarium.description && (
                  <p className="mt-1 text-sm text-teal-50/90">
                    {aquarium.description}
                  </p>
                )}
              </div>
            </div>
            <AquariumStatusBadge status={aquarium.status} />
          </div>
        </div>

        {/* Independent Status Strip: Treatment Status & Active Malfunctions Side-by-Side */}
        {aquarium.status === 'active' && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/90 px-5 py-3.5 sm:px-6">
            <span className="text-xs font-bold text-slate-500">סטטוס היום:</span>

            {/* Independent Treatment Status Badge */}
            {completedTodayCount > 0 || scheduledToday ? (
              <CareStatusBadge
                done={allDoneToday}
                actionType={aquarium.action_type}
                completedCount={completedTodayCount}
                dailyTarget={dailyTarget}
              />
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-600">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                לא מתוכנן להיום
              </span>
            )}

            {/* Independent Malfunction Badges (never overwritten by treatment status!) */}
            {activeIssues.map((issue) => (
              <IssueStatusBadge
                key={issue.id}
                status={issue.status}
                description={issue.description}
              />
            ))}
          </div>
        )}

        {/* Quick Metadata Summary */}
        <div className="grid grid-cols-1 gap-3 p-5 text-sm sm:grid-cols-2 lg:grid-cols-4 sm:px-6">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-500">
              פעולה נדרשת
            </div>
            <div className="mt-0.5 font-extrabold text-teal-900">
              {aquarium.action_type}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-500">
              ימי האכלה
            </div>
            <div className="mt-0.5 font-bold text-slate-800">
              {formatScheduleDaysHebrew(aquarium.schedule_days, true)}
            </div>
            <div className="text-xs text-slate-500">
              {formatWeeklyFrequencyHebrew(aquarium.schedule_days)}
              {aquarium.needs_holiday_care ? ' • כולל שבתות וחגים' : ''}
            </div>
          </div>

          <div className="rounded-xl bg-sky-50/70 p-3">
            <div className="text-xs font-semibold text-sky-700">
              ימי ניקוי
            </div>
            <div className="mt-0.5 font-bold text-slate-800">
              {aquarium.cleaning_days && aquarium.cleaning_days.length > 0
                ? formatScheduleDaysHebrew(aquarium.cleaning_days, true)
                : 'לא הוגדרו'}
            </div>
            {aquarium.cleaning_days && aquarium.cleaning_days.length > 0 && (
              <div className="text-xs text-sky-800/80">
                {formatWeeklyFrequencyHebrew(aquarium.cleaning_days)}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-500">
              תלמיד אחראי
            </div>
            <div className="mt-0.5 font-bold text-slate-800">
              {leadMember?.display_name ?? 'לא שויך'}
            </div>
            {otherMembers.length > 0 && (
              <div className="text-xs text-slate-500">
                +{otherMembers.length} חברי קבוצה נוספים
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CLOSED AQUARIUM NOTICE */}
      {aquarium.status === 'closed' ? (
        <section
          role="status"
          className="rounded-3xl border-2 border-slate-300 bg-slate-100 p-6 text-right shadow-sm space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-200 text-slate-700">
              <Archive className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                פעילות האקווריום הסתיימה / האקווריום סגור
              </h2>
              {aquarium.closed_at && (
                <p className="mt-1 text-xs font-semibold text-slate-600">
                  נסגר בתאריך {formatIsraelDateTime(aquarium.closed_at)}
                </p>
              )}
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                לא ניתן לתעד האכלות, טיפולים או דיווחי תקלות באקווריום סגור.
                להתחלת ניסוי או פעילות חדשה באותו מיכל פיזי, יש ליצור רשומת
                אקווריום חדשה ולהדפיס קוד QR חדש כדי לשמור על הפרדה מלאה בין
                היסטוריות הניסויים.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {userCanReopen && (
              <button
                type="button"
                disabled={reopeningAquarium}
                onClick={() => void handleReopenAquarium()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {reopeningAquarium ? 'מפעיל...' : 'הפוך לפעיל'}
              </button>
            )}
            <Link
              to={`/aquariums/${aquarium.id}/history`}
              className="btn-primary py-3 px-5"
            >
              <History className="h-4 w-4" aria-hidden="true" />
              צפייה בהיסטוריית טיפולים (קריאה בלבד)
            </Link>
            <Link
              to={`/aquariums/new?duplicateFrom=${aquarium.id}`}
              className="btn-secondary py-3 px-5"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              שכפול אקווריום
            </Link>
            <Link to="/aquariums/new" className="btn-secondary py-3 px-5">
              <Plus className="h-4 w-4" aria-hidden="true" />
              יצירת אקווריום חדש
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* PARTIAL MULTI-FEEDING PROGRESS BANNER */}
          {partiallyDoneToday && (
            <div
              role="status"
              className="rounded-2xl border-2 border-cyan-300 bg-cyan-50 p-4 sm:p-5 text-cyan-950 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-200/80 text-cyan-900">
                  <Clock className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h2 className="text-base font-extrabold text-cyan-950">
                    בוצעו {completedTodayCount} מתוך {dailyTarget} האכלות היום —
                    נותרו עוד {dailyTarget - completedTodayCount}
                  </h2>
                  <ul className="space-y-1 text-xs text-cyan-900">
                    {todayFeedingLogs.map((log, idx) => {
                      const t = formatIsraelTime(log.performed_at);
                      return (
                        <li key={log.id}>
                          • האכלה {todayFeedingLogs.length - idx}: ע״י{' '}
                          <span className="font-bold">{log.user_display_name}</span>
                          {t ? ` בשעה ${t}` : ''}
                          {typeof log.temperature_c === 'number'
                            ? ` • ${log.temperature_c}°C`
                            : ''}
                          {log.note ? ` (${log.note})` : ''}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* DOUBLE-FEEDING PREVENTION BANNER (ALL TARGET FEEDINGS COMPLETED TODAY) */}
          {allDoneToday && latestTodayLog && (
            <div
              role="alert"
              className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 sm:p-5 text-amber-950 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-200/80 text-amber-800">
                  <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="text-base font-extrabold text-amber-950">
                    {dailyTarget > 1
                      ? `הושלמו כל ${dailyTarget} ההאכלות להיום (אחרונה ע״י ${latestTodayLog.user_display_name}${
                          latestLogTime ? ` בשעה ${latestLogTime}` : ''
                        })`
                      : `כבר בוצעה ${latestTodayLog.action_type} היום על ידי ${latestTodayLog.user_display_name}${
                          latestLogTime ? ` בשעה ${latestLogTime}` : ''
                        }`}
                  </h2>
                  <p className="text-xs leading-relaxed text-amber-900">
                    סטטוס הטיפול משותף לכל חברי הקבוצה והמורים — אין צורך לבצע{' '}
                    {aquarium.action_type} נוספת היום כדי למנוע האכלת יתר או טיפול כפול.
                  </p>
                  {typeof latestTodayLog.temperature_c === 'number' && (() => {
                    const latestTempStatus = evaluateTemperatureRange(
                      latestTodayLog.temperature_c,
                      aquarium
                    );
                    return (
                      <p
                        className={`mt-1 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold ${
                          latestTempStatus.outOfRange
                            ? 'border-rose-400 bg-rose-600 text-white'
                            : 'border-rose-200 bg-white text-rose-800'
                        }`}
                      >
                        <Thermometer
                          className={`h-3.5 w-3.5 ${
                            latestTempStatus.outOfRange ? 'text-white' : 'text-rose-600'
                          }`}
                          aria-hidden="true"
                        />
                        <span>
                          טמפרטורה שנמדדה: {latestTodayLog.temperature_c}°C
                          {latestTempStatus.outOfRange ? ' (חריגה!)' : ''}
                        </span>
                      </p>
                    );
                  })()}
                  {latestTodayLog.note && (
                    <p className="mt-2 rounded-xl bg-white/75 px-3 py-2 text-xs font-medium text-amber-950">
                      <span className="font-bold">הערה שצורפה: </span>
                      {latestTodayLog.note}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* UNAUTHORIZED STUDENT NOTICE */}
          {!userCanLog && !userCanReport && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-slate-700 shadow-sm"
            >
              <Lock
                className="mt-0.5 h-5 w-5 shrink-0 text-slate-400"
                aria-hidden="true"
              />
              <div className="text-sm leading-relaxed">
                <h2 className="font-bold text-slate-900">
                  מצב צפייה בלבד — אינך משויך לקבוצה
                </h2>
                <p className="mt-1 text-slate-600">
                  רק חברי הקבוצה המשויכים לאקווריום זה, מורים ומנהלי מערכת יכולים
                  לתעד האכלות, טיפולים או לדווח על תקלות.
                </p>
              </div>
            </div>
          )}

          {/* FEEDING PLAN CARD (WHAT THIS AQUARIUM EATS) */}
          <section className="card border-cyan-200/90 bg-gradient-to-l from-cyan-50/50 to-white p-5 sm:p-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
                  <Utensils className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    מה האקווריום אוכל (תפריט האכלה)
                  </h2>
                  <p className="text-xs text-slate-500">
                    מזון וכמות נדרשת בכל האכלה
                  </p>
                </div>
              </div>

              {userCanEditFeeding && (
                <button
                  type="button"
                  onClick={openFeedingModal}
                  className="btn-secondary px-3 py-1.5 text-xs font-bold"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  עריכת תפריט
                </button>
              )}
            </div>

            {aquarium.feeding_plan && aquarium.feeding_plan.length > 0 ? (
              <ul className="space-y-2">
                {aquarium.feeding_plan.map((item, idx) => (
                  <li
                    key={`${item.food}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-100 bg-white px-4 py-3 shadow-sm"
                  >
                    <span className="text-sm font-extrabold text-slate-900">
                      {item.food}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-extrabold text-teal-900">
                      {item.amount}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-3 text-xs font-medium text-slate-500">
                לא הוגדר תפריט האכלה לאקווריום זה.
                {userCanEditFeeding &&
                  ' לחצו על "עריכת תפריט" כדי להוסיף מזון וכמות.'}
              </p>
            )}
          </section>

          {/* PRIMARY 1-TAP TREATMENT CONFIRMATION CARD */}
          {userCanLog && (
            <section className="card border-teal-200 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    אישור {aquarium.action_type} להיום
                  </h2>
                  <p className="text-xs text-slate-500">
                    סריקת קוד ה-QR אינה מתעדת פעולה אוטומטית — יש ללחוץ על כפתור
                    האישור לאחר ביצוע הפעולה בפועל.
                  </p>
                </div>
                {!scheduledToday && !allDoneToday && (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                    יום לא מתוכנן
                  </span>
                )}
              </div>

              {careError && (
                <ErrorAlert
                  title="לא ניתן היה לשמור את התיעוד"
                  message={careError}
                  onRetry={() => void handleConfirmCare(false)}
                  retryLabel="נסה שוב"
                />
              )}

              {!allDoneToday ? (
                <div className="space-y-3.5">
                  {aquarium.requires_temp_check && (
                    <div
                      className={`rounded-2xl border-2 p-4 space-y-2 transition ${
                        liveTempStatus?.outOfRange
                          ? 'border-rose-500 bg-rose-100/80 ring-2 ring-rose-300'
                          : 'border-rose-200 bg-rose-50/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="care-temperature"
                          className="flex items-center gap-1.5 text-sm font-extrabold text-rose-950"
                        >
                          <Thermometer className="h-4 w-4 text-rose-600" aria-hidden="true" />
                          <span>נא למלא את הטמפרטורה במיכל</span>
                          <span className="text-rose-600">*</span>
                        </label>
                        {tempRangeLabel && (
                          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                            טווח תקין: {tempRangeLabel}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="care-temperature"
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          min="-10"
                          max="60"
                          required
                          value={temperatureInput}
                          onChange={(e) => {
                            setTemperatureInput(e.target.value);
                            if (careError) setCareError(null);
                          }}
                          placeholder="לדוגמה: 24.5"
                          disabled={loggingCare}
                          dir="ltr"
                          className={`input-field pl-12 text-left font-bold text-base ${
                            liveTempStatus?.outOfRange
                              ? 'border-rose-500 bg-white text-rose-900 focus:border-rose-600 focus:ring-rose-500/30'
                              : ''
                          }`}
                        />
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-rose-700">
                          °C
                        </span>
                      </div>
                      {liveTempStatus?.outOfRange && (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-xl bg-rose-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm"
                        >
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            חריגת טמפרטורה! (
                            {liveTempStatus.direction === 'low'
                              ? 'נמוכה מהטווח התקין'
                              : 'גבוהה מהטווח התקין'}
                            ) תישלח התראה מיידית למורים ולמנהלים
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label htmlFor="care-note" className="label-field">
                      הערה אופציונלית
                    </label>
                    <input
                      id="care-note"
                      type="text"
                      value={careNote}
                      onChange={(e) => setCareNote(e.target.value)}
                      placeholder="הוספת הערה קצרה (לא חובה)..."
                      disabled={loggingCare}
                      className="input-field"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleConfirmCare(false)}
                    disabled={
                      loggingCare ||
                      (Boolean(aquarium.requires_temp_check) &&
                        !temperatureInput.trim())
                    }
                    className="flex min-h-[58px] w-full items-center justify-center gap-2.5 rounded-2xl bg-teal-700 px-6 py-4 text-lg font-extrabold text-white shadow-md transition hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-teal-500/30 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.99]"
                  >
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                    <span>
                      {loggingCare
                        ? 'שומר תיעוד...'
                        : dailyTarget > 1
                          ? `אישור ${aquarium.action_type} (${completedTodayCount + 1} מתוך ${dailyTarget})`
                          : `אישור ${aquarium.action_type}`}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled
                    className="flex min-h-[54px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-5 py-3.5 text-base font-extrabold text-emerald-800"
                  >
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    <span>
                      {dailyTarget > 1
                        ? `הושלמו כל ${dailyTarget} ההאכלות להיום`
                        : `בוצעה ${aquarium.action_type} להיום`}
                    </span>
                  </button>

                  {isTeacherOrAdmin && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setExtraLogModalOpen(true)}
                        className="text-xs font-semibold text-teal-700 underline underline-offset-4 hover:text-teal-900"
                      >
                        תיעוד פעולה נוספת חריגה להיום (מורה / מנהל)
                      </button>
                    </div>
                  )}
                </div>
              )}

              {userCanReport && (
                <div className="border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(true)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-rose-200 bg-rose-50/80 px-5 py-3 text-sm font-extrabold text-rose-800 transition hover:border-rose-300 hover:bg-rose-100 active:scale-[0.99]"
                  >
                    <AlertTriangle className="h-5 w-5 text-rose-600" aria-hidden="true" />
                    <span>דיווח תקלה</span>
                  </button>
                </div>
              )}
            </section>
          )}

          {/* SEPARATE 1-TAP CLEANING CONFIRMATION CARD (ALWAYS AVAILABLE FOR AUTHORIZED USERS) */}
          {userCanLog && (
            <section className="card border-sky-200 bg-sky-50/30 p-5 sm:p-6 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      ניקוי האקווריום
                    </h2>
                    <p className="text-xs text-slate-500">
                      {(aquarium.cleaning_days?.length ?? 0) > 0
                        ? `ימי ניקוי: ${formatScheduleDaysHebrew(aquarium.cleaning_days ?? [], true)}`
                        : 'ניתן לתעד ניקוי בכל עת'}
                    </p>
                  </div>
                </div>
                {todayCleaningLog ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ניקוי בוצע היום
                  </span>
                ) : cleaningScheduledToday ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-100 px-3 py-1 text-xs font-extrabold text-sky-900">
                    מתוכנן ניקוי להיום
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                    זמין לניקוי בכל עת
                  </span>
                )}
              </div>

              {cleaningError && (
                <ErrorAlert
                  title="לא ניתן היה לשמור את תיעוד הניקוי"
                  message={cleaningError}
                  onRetry={() => void handleConfirmCleaning()}
                  retryLabel="נסה שוב"
                />
              )}

              {todayCleaningLog ? (
                <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-sm text-emerald-950">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <p className="font-extrabold">
                      ניקוי בוצע היום ע״י {todayCleaningLog.user_display_name}
                      {formatIsraelTime(todayCleaningLog.performed_at)
                        ? ` בשעה ${formatIsraelTime(todayCleaningLog.performed_at)}`
                        : ''}
                    </p>
                    {todayCleaningLog.note && (
                      <p className="text-xs text-emerald-900">
                        <span className="font-bold">הערה: </span>
                        {todayCleaningLog.note}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="cleaning-note" className="label-field text-xs">
                      הערת ניקוי (אופציונלי)
                    </label>
                    <input
                      id="cleaning-note"
                      type="text"
                      value={cleaningNote}
                      onChange={(e) => setCleaningNote(e.target.value)}
                      placeholder="לדוגמה: שאיבת רפש, החלפת 20% מים, ניקוי פילטר..."
                      disabled={loggingCleaning}
                      className="input-field bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleConfirmCleaning()}
                    disabled={loggingCleaning}
                    className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 px-5 py-3 text-base font-extrabold text-white shadow-sm transition hover:bg-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-500/30 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99]"
                  >
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                    <span>
                      {loggingCleaning ? 'שומר תיעוד ניקוי...' : 'אישור ניקוי'}
                    </span>
                  </button>
                </div>
              )}
            </section>
          )}

          {/* ACTIVE MALFUNCTIONS SECTION */}
          {activeIssues.length > 0 && (
            <section className="card border-rose-200 bg-rose-50/40 p-5 sm:p-6 space-y-3">
              <div className="flex items-center gap-2 text-rose-900">
                <AlertTriangle className="h-5 w-5 text-rose-600" aria-hidden="true" />
                <h2 className="text-base font-extrabold">
                  תקלות פתוחות באקווריום ({activeIssues.length})
                </h2>
              </div>

              <div className="space-y-2.5">
                {activeIssues.map((issue) => (
                  <div
                    key={issue.id}
                    className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <IssueStatusBadge status={issue.status} />
                        <span className="text-sm font-extrabold text-slate-900">
                          {issue.description}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>דווח ע״י {issue.reported_by_name}</span>
                        {issue.reported_at && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatIsraelDateTime(issue.reported_at)}
                          </span>
                        )}
                      </div>
                      {issue.resolution_note && (
                        <p className="text-xs text-slate-600">
                          <span className="font-semibold">הערת טיפול: </span>
                          {issue.resolution_note}
                        </p>
                      )}
                      {issue.photo_data_url && (
                        <div className="pt-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxPhoto({
                                url: issue.photo_data_url!,
                                title: `צילום תקלה: ${issue.description}`,
                                subtitle: `דווח ע״י ${issue.reported_by_name}${
                                  issue.reported_at
                                    ? ` • ${formatIsraelDateTime(issue.reported_at)}`
                                    : ''
                                }`,
                              })
                            }
                            className="group inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/50 p-1.5 pr-2 transition hover:border-rose-400"
                          >
                            <img
                              src={issue.photo_data_url}
                              alt={`צילום תקלה: ${issue.description}`}
                              className="h-12 w-12 rounded-lg object-cover shadow-sm"
                            />
                            <span className="inline-flex items-center gap-1 pl-2 text-xs font-bold text-rose-800 group-hover:underline">
                              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                              צפייה בצילום
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        שיתוף ב-WhatsApp
                      </a>
                      {userCanManageIssues && (
                        <button
                          type="button"
                          onClick={() => openIssueResolutionModal(issue)}
                          className="btn-secondary py-2 text-xs"
                        >
                          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                          עדכון / סגירת תקלה
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* INDEPENDENT MALFUNCTION REPORT CARD (COMPLETELY DECOUPLED FROM TREATMENT!) */}
          {userCanReport && (
            <section className="card border-rose-200/80 p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      דיווח על תקלה
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-500">
                      נתקלתם בבעיה באוויר, במים, במשאבה או בדגים? דווחו באופן
                      מיידי עם תיאור חופשי וצילום — ההודעה תישלח למורים ולמנהלי
                      המערכת.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(true)}
                  className="btn-danger shrink-0 py-3 px-5 text-sm"
                >
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>דיווח תקלה</span>
                </button>
              </div>
            </section>
          )}
        </>
      )}

      {/* FULL DETAILS & GROUP MEMBERS CARD */}
      <section className="card p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-extrabold text-slate-900 border-b border-slate-100 pb-2.5">
          פרטי אקווריום וקבוצה
        </h2>

        <dl className="space-y-3 text-sm">
          {aquarium.contents && (
            <div>
              <dt className="text-xs font-bold text-slate-500">תכולה</dt>
              <dd className="mt-1 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-slate-800 leading-relaxed">
                {aquarium.contents}
              </dd>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <dt className="text-xs font-bold text-slate-500">ייעוד:</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <PurposeBadge purpose={aquarium.purpose || 'כללי'} />
              <LocationBadge location={aquarium.location} />
              {aquarium.needs_holiday_care && (
                <HolidayBadge label="כולל שבתות וחגים" />
              )}
            </dd>
          </div>

          <div>
            <dt className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <Users className="h-4 w-4 text-teal-600" aria-hidden="true" />
              צוות האקווריום ({members.length})
            </dt>
            <dd className="flex flex-wrap gap-2">
              {members.map((member) => (
                <span
                  key={member.uid}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                    member.is_lead
                      ? 'border-teal-300 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>{member.display_name}</span>
                  {member.is_lead && (
                    <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[10px] text-white">
                      אחראי
                    </span>
                  )}
                </span>
              ))}
            </dd>
          </div>

          {assignedTeachers.length > 0 && (
            <div>
              <dt className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500">
                <UserCheck className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                מורים מלווים ({assignedTeachers.length})
              </dt>
              <dd className="flex flex-wrap gap-2">
                {assignedTeachers.map((teacher) => (
                  <span
                    key={teacher.uid}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-900"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                    <span>{teacher.display_name}</span>
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>

        {/* Close Aquarium Danger Footer (Admin, Teacher, or Lead Student ONLY) */}
        {userCanClose && (
          <div className="border-t border-slate-100 pt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              סיימתם את הניסוי או הפעילות באקווריום זה? ניתן לסגור אותו ולשמור את
              ההיסטוריה.
            </p>
            <button
              type="button"
              onClick={() => setCloseModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
            >
              <Archive className="h-4 w-4" aria-hidden="true" />
              סגירת אקווריום
            </button>
          </div>
        )}
      </section>

      {/* Close Aquarium Confirmation Modal */}
      <Modal
        isOpen={closeModalOpen}
        onClose={() => !closingAquarium && setCloseModalOpen(false)}
        title="סגירת אקווריום"
        subtitle={aquarium.code_or_name}
        footer={
          <>
            <button
              type="button"
              onClick={() => setCloseModalOpen(false)}
              disabled={closingAquarium}
              className="btn-secondary"
            >
              ביטול
            </button>
            <button
              type="button"
              onClick={() => void handleCloseAquarium()}
              disabled={closingAquarium}
              className="btn-danger"
            >
              {closingAquarium ? 'סוגר אקווריום...' : 'אישור סגירת אקווריום'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm leading-relaxed text-slate-700">
          <p className="font-bold text-slate-900">
            האם לסגור את האקווריום &quot;{aquarium.code_or_name}&quot;?
          </p>
          <ul className="list-disc space-y-1.5 pr-5 text-slate-600">
            <li>האקווריום יוסר מיידית מלוח המעקב היומי והטיפולים המתוכננים.</li>
            <li>כל היסטוריית הטיפולים והתקלות תישמר לצפייה בלבד.</li>
            <li>
              סריקת קוד ה-QR הישן תציג הודעה כי פעילות האקווריום הסתיימה ותמנע תיעודים חדשים.
            </li>
            <li>
              להתחלת ניסוי חדש באותו מיכל פיזי יש ליצור רשומת אקווריום חדשה עם קוד QR חדש.
            </li>
          </ul>
        </div>
      </Modal>

      {/* Teacher/Admin Extra Care Log Confirmation Modal */}
      <Modal
        isOpen={extraLogModalOpen}
        onClose={() => !loggingCare && setExtraLogModalOpen(false)}
        title="תיעוד פעולה נוספת להיום"
        subtitle={aquarium.code_or_name}
        footer={
          <>
            <button
              type="button"
              onClick={() => setExtraLogModalOpen(false)}
              disabled={loggingCare}
              className="btn-secondary"
            >
              ביטול
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmCare(true)}
              disabled={loggingCare}
              className="btn-primary"
            >
              {loggingCare ? 'מתעד...' : `אישור ${aquarium.action_type} נוספת`}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-slate-700">
          <p>
            שימו לב: כבר קיים תיעוד של {aquarium.action_type} להיום. פעולה זו
            תוסיף רשומת טיפול חריגה נוספת לאותו יום.
          </p>
          <div>
            <label htmlFor="extra-care-note" className="label-field">
              סיבת הפעולה הנוספת (מומלץ)
            </label>
            <input
              id="extra-care-note"
              type="text"
              value={careNote}
              onChange={(e) => setCareNote(e.target.value)}
              placeholder="לדוגמה: האכלה נוספת בהנחיית מורה..."
              className="input-field"
            />
          </div>
        </div>
      </Modal>

      {/* Teacher/Admin Quick Issue Status Resolution Modal */}
      <Modal
        isOpen={Boolean(editingIssue)}
        onClose={() => !savingIssueStatus && setEditingIssue(null)}
        title="עדכון סטטוס תקלה"
        subtitle={editingIssue?.description}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingIssue(null)}
              disabled={savingIssueStatus}
              className="btn-secondary"
            >
              ביטול
            </button>
            <button
              type="submit"
              form="detail-issue-status-form"
              disabled={savingIssueStatus}
              className="btn-primary"
            >
              {savingIssueStatus ? 'שומר...' : 'שמירת עדכון'}
            </button>
          </>
        }
      >
        <form
          id="detail-issue-status-form"
          onSubmit={handleSaveIssueStatus}
          className="space-y-4"
        >
          <div>
            <label htmlFor="detail-issue-status" className="label-field">
              סטטוס תקלה
            </label>
            <select
              id="detail-issue-status"
              value={nextIssueStatus}
              onChange={(e) => setNextIssueStatus(e.target.value as IssueStatus)}
              className="input-field"
            >
              <option value="open">פתוחה</option>
              <option value="in_progress">בטיפול</option>
              <option value="resolved">טופלה</option>
            </select>
          </div>
          <div>
            <label htmlFor="detail-issue-note" className="label-field">
              הערת טיפול / פתרון
            </label>
            <textarea
              id="detail-issue-note"
              rows={3}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="לדוגמה: הוחלפה משאבת אוויר ונבדקה זרימת מים..."
              className="input-field resize-y"
            />
          </div>
        </form>
      </Modal>
      {/* Teacher/Admin Inline Feeding Plan Edit Modal */}
      <Modal
        isOpen={feedingModalOpen}
        onClose={() => !savingFeedingPlan && setFeedingModalOpen(false)}
        title="עריכת תפריט האכלה"
        subtitle={`${aquarium.code_or_name} • מזון וכמות בכל האכלה`}
        maxWidthClass="max-w-xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFeedingModalOpen(false)}
              disabled={savingFeedingPlan}
              className="btn-secondary"
            >
              ביטול
            </button>
            <button
              type="submit"
              form="detail-feeding-plan-form"
              disabled={savingFeedingPlan}
              className="btn-primary"
            >
              {savingFeedingPlan ? 'שומר תפריט...' : 'שמירת תפריט'}
            </button>
          </>
        }
      >
        <form
          id="detail-feeding-plan-form"
          onSubmit={handleSaveFeedingPlan}
          className="space-y-3.5"
        >
          {feedingModalError && (
            <ErrorAlert
              title="שגיאה בתפריט ההאכלה"
              message={feedingModalError}
            />
          )}

          {draftFeedingRows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500">
              התפריט ריק. לחצו על &quot;הוספת שורת מזון&quot; או שמרו כדי לנקות את התפריט.
            </p>
          ) : (
            <div className="space-y-2.5">
              {draftFeedingRows.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-6">
                    <label
                      htmlFor={`modal-food-${idx}`}
                      className="label-field text-xs"
                    >
                      מזון
                    </label>
                    <input
                      id={`modal-food-${idx}`}
                      type="text"
                      maxLength={120}
                      value={row.food}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftFeedingRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, food: val } : r
                          )
                        );
                      }}
                      placeholder="לדוגמה: כופתיות 2 מ״מ / ארטמיה"
                      disabled={savingFeedingPlan}
                      className="input-field py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label
                      htmlFor={`modal-amount-${idx}`}
                      className="label-field text-xs"
                    >
                      כמות
                    </label>
                    <input
                      id={`modal-amount-${idx}`}
                      type="text"
                      maxLength={80}
                      value={row.amount}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftFeedingRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, amount: val } : r
                          )
                        );
                      }}
                      placeholder="לדוגמה: כפית אחת / 2 גרם"
                      disabled={savingFeedingPlan}
                      className="input-field py-2 text-sm"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftFeedingRows((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      disabled={savingFeedingPlan}
                      aria-label="הסרת שורת מזון"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 transition hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (draftFeedingRows.length < MAX_FEEDING_PLAN_ITEMS) {
                setDraftFeedingRows((prev) => [
                  ...prev,
                  { food: '', amount: '' },
                ]);
              }
            }}
            disabled={
              savingFeedingPlan ||
              draftFeedingRows.length >= MAX_FEEDING_PLAN_ITEMS
            }
            className="btn-secondary w-full border-dashed border-teal-300 bg-teal-50/40 py-2 text-xs font-bold text-teal-900 hover:bg-teal-50 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            הוספת שורת מזון ({draftFeedingRows.length}/{MAX_FEEDING_PLAN_ITEMS})
          </button>
        </form>
      </Modal>

      {/* Reusable Malfunction Report Modal */}
      <ReportIssueModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        aquarium={aquarium}
      />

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
