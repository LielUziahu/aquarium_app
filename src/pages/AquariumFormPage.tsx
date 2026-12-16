import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  Camera,
  Check,
  Copy,
  Info,
  Lock,
  Plus,
  Save,
  Search,
  Sparkles,
  Sun,
  Thermometer,
  Trash2,
  UserCheck,
  Users,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  canEditAquarium,
  canEditDailyFeedingsCount,
  canEditFeedingPlan,
  canManageAquariumMembers,
  canRemoveAquariumMembers,
  createAquarium,
  getAquariumById,
  getAquariumDailyFeedingsCount,
  MAX_AQUARIUM_TEACHERS,
  MAX_FEEDING_PLAN_ITEMS,
  normalizeFeedingPlan,
  subscribeAquarium,
  subscribeUsers,
  updateAquarium,
} from '../services';
import {
  DAILY_FEEDINGS_OPTIONS,
  DEFAULT_ACTION_TYPE,
  DEFAULT_AQUARIUM_PURPOSES,
  type Aquarium,
  type DayOfWeek,
  type FeedingPlanItem,
  type User,
} from '../types/models';
import {
  formatWeeklyFrequencyHebrew,
  HEBREW_DAYS,
} from '../utils/israelTime';
import { compressAquariumSquarePhoto } from '../utils/imageCompress';
import { MAX_ALLOWED_TEMP_C, MIN_ALLOWED_TEMP_C } from '../utils/tempRange';
import {
  AquariumThumbnail,
  ErrorAlert,
  LoadingSpinner,
  PhotoLightboxModal,
  RoleBadge,
  useToast,
} from '../components/common';

const DAY_INDICES = [0, 1, 2, 3, 4, 5, 6] as const;

export function AquariumFormPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const duplicateFromId = !id ? searchParams.get('duplicateFrom')?.trim() || null : null;
  const isEditMode = Boolean(id);
  const navigate = useNavigate();
  const { userProfile, systemSettings, isTeacherOrAdmin } = useAuth();
  const { showToast } = useToast();

  const [existingAquarium, setExistingAquarium] = useState<Aquarium | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [loadingAquarium, setLoadingAquarium] = useState<boolean>(
    isEditMode || Boolean(duplicateFromId)
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [duplicatedFromName, setDuplicatedFromName] = useState<string | null>(null);

  // Form fields
  const [codeOrName, setCodeOrName] = useState('');
  const [description, setDescription] = useState('');
  const [purpose, setPurpose] = useState<string>(
    systemSettings.purposes[0] ?? DEFAULT_AQUARIUM_PURPOSES[0]
  );
  const [location, setLocation] = useState('');
  const [contents, setContents] = useState('');
  const [leadStudentId, setLeadStudentId] = useState(userProfile?.uid ?? '');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  const [scheduleDays, setScheduleDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [cleaningDays, setCleaningDays] = useState<DayOfWeek[]>([]);
  const [needsHolidayCare, setNeedsHolidayCare] = useState<boolean>(false);
  const [requiresTempCheck, setRequiresTempCheck] = useState<boolean>(false);
  const [tempMinInput, setTempMinInput] = useState<string>('');
  const [tempMaxInput, setTempMaxInput] = useState<string>('');
  const [dailyFeedingsCount, setDailyFeedingsCount] = useState<number>(1);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoLightboxOpen, setPhotoLightboxOpen] = useState<boolean>(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [feedingPlanRows, setFeedingPlanRows] = useState<FeedingPlanItem[]>(() =>
    isEditMode ? [] : [{ food: '', amount: '' }]
  );

  const [memberSearch, setMemberSearch] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [formInitialized, setFormInitialized] = useState(!isEditMode);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Load registered users for lead/member selectors
  useEffect(() => {
    const unsub = subscribeUsers(
      (list) => setUsers(list),
      () => {
        // Non-fatal
      }
    );
    return () => unsub();
  }, []);

  // Load aquarium in edit mode OR prefill from ?duplicateFrom=<id> in create mode
  useEffect(() => {
    if (isEditMode && id) {
      setLoadingAquarium(true);
      setLoadError(null);

      const unsub = subscribeAquarium(
        id,
        (aq) => {
          setExistingAquarium(aq);
          setLoadingAquarium(false);
        },
        (err) => {
          setLoadError(err.message);
          setLoadingAquarium(false);
        }
      );

      return () => unsub();
    }

    if (!isEditMode && duplicateFromId) {
      let cancelled = false;
      setLoadingAquarium(true);
      setLoadError(null);

      void getAquariumById(duplicateFromId)
        .then((src) => {
          if (cancelled) return;
          if (!src) {
            showToast('האקווריום לשכפול לא נמצא — נפתח טופס חדש.', 'warning');
            setLoadingAquarium(false);
            return;
          }
          setCodeOrName(`${src.code_or_name} (חדש)`);
          setDescription(src.description);
          setPurpose(
            src.purpose ||
              systemSettings.purposes[0] ||
              DEFAULT_AQUARIUM_PURPOSES[0]
          );
          setLocation(src.location ?? '');
          setContents(src.contents);
          setSelectedTeacherIds(src.teacher_ids ?? []);
          setScheduleDays(
            src.schedule_days.length > 0 ? src.schedule_days : [0, 1, 2, 3, 4]
          );
          setCleaningDays(src.cleaning_days ?? []);
          setNeedsHolidayCare(Boolean(src.needs_holiday_care));
          if (isTeacherOrAdmin) {
            setRequiresTempCheck(Boolean(src.requires_temp_check));
            setTempMinInput(
              typeof src.temp_min_c === 'number' ? String(src.temp_min_c) : ''
            );
            setTempMaxInput(
              typeof src.temp_max_c === 'number' ? String(src.temp_max_c) : ''
            );
          }
          if (canEditDailyFeedingsCount(userProfile)) {
            setDailyFeedingsCount(getAquariumDailyFeedingsCount(src));
          }
          setPhotoDataUrl(src.photo_data_url ?? null);
          setFeedingPlanRows(
            src.feeding_plan && src.feeding_plan.length > 0
              ? src.feeding_plan.map((item) => ({ ...item }))
              : [{ food: '', amount: '' }]
          );
          setDuplicatedFromName(src.code_or_name);
          setLoadingAquarium(false);
        })
        .catch((err) => {
          if (cancelled) return;
          showToast(
            err instanceof Error
              ? err.message
              : 'לא ניתן לטעון את האקווריום לשכפול.',
            'warning'
          );
          setLoadingAquarium(false);
        });

      return () => {
        cancelled = true;
      };
    }

    setLoadingAquarium(false);
  }, [
    id,
    isEditMode,
    duplicateFromId,
    isTeacherOrAdmin,
    userProfile,
    systemSettings.purposes,
    showToast,
  ]);

  // Populate form once when existing aquarium loads
  useEffect(() => {
    if (isEditMode && existingAquarium && !formInitialized) {
      setCodeOrName(existingAquarium.code_or_name);
      setDescription(existingAquarium.description);
      setPurpose(
        existingAquarium.purpose ||
          systemSettings.purposes[0] ||
          DEFAULT_AQUARIUM_PURPOSES[0]
      );
      setLocation(existingAquarium.location ?? '');
      setContents(existingAquarium.contents);
      setLeadStudentId(existingAquarium.lead_student_id);
      setSelectedMemberIds(
        existingAquarium.member_ids.filter(
          (uid) => uid !== existingAquarium.lead_student_id
        )
      );
      setSelectedTeacherIds(existingAquarium.teacher_ids ?? []);
      setScheduleDays(existingAquarium.schedule_days);
      setCleaningDays(existingAquarium.cleaning_days ?? []);
      setNeedsHolidayCare(Boolean(existingAquarium.needs_holiday_care));
      setRequiresTempCheck(Boolean(existingAquarium.requires_temp_check));
      setTempMinInput(
        typeof existingAquarium.temp_min_c === 'number'
          ? String(existingAquarium.temp_min_c)
          : ''
      );
      setTempMaxInput(
        typeof existingAquarium.temp_max_c === 'number'
          ? String(existingAquarium.temp_max_c)
          : ''
      );
      setDailyFeedingsCount(getAquariumDailyFeedingsCount(existingAquarium));
      setPhotoDataUrl(existingAquarium.photo_data_url ?? null);
      setFeedingPlanRows(
        existingAquarium.feeding_plan && existingAquarium.feeding_plan.length > 0
          ? existingAquarium.feeding_plan.map((item) => ({ ...item }))
          : []
      );
      setFormInitialized(true);
    }
  }, [isEditMode, existingAquarium, formInitialized, systemSettings]);

  const activeUsers = useMemo(
    () => users.filter((u) => u.is_active),
    [users]
  );

  // Lead student selector is strictly limited to active students
  // (never 'admin' or 'duty' accounts); only a legacy non-admin/non-duty UID
  // may appear for teachers/admins when editing an existing aquarium.
  const leadStudentOptions = useMemo(() => {
    const students = activeUsers.filter((u) => u.role === 'student');
    const legacyLeadUid =
      isEditMode && isTeacherOrAdmin
        ? existingAquarium?.lead_student_id ?? null
        : null;
    if (legacyLeadUid && !students.some((u) => u.uid === legacyLeadUid)) {
      const legacyUser = users.find((u) => u.uid === legacyLeadUid);
      if (
        legacyUser &&
        legacyUser.role !== 'admin' &&
        legacyUser.role !== 'duty'
      ) {
        return [legacyUser, ...students];
      }
    }
    return students;
  }, [activeUsers, users, isEditMode, isTeacherOrAdmin, existingAquarium]);

  // Ensure default leadStudentId in create mode matches an available option
  useEffect(() => {
    if (isEditMode || !userProfile) return;
    if (isTeacherOrAdmin) {
      if (
        leadStudentOptions.length > 0 &&
        !leadStudentOptions.some((u) => u.uid === leadStudentId)
      ) {
        const defaultLead = leadStudentOptions[0].uid;
        setLeadStudentId(defaultLead);
        setSelectedMemberIds((prev) => prev.filter((uid) => uid !== defaultLead));
      }
    } else if (!leadStudentId) {
      setLeadStudentId(userProfile.uid);
    }
  }, [
    isEditMode,
    isTeacherOrAdmin,
    userProfile,
    leadStudentId,
    leadStudentOptions,
  ]);

  const purposeOptions = useMemo(() => {
    const set = new Set<string>([
      ...DEFAULT_AQUARIUM_PURPOSES,
      ...(systemSettings.purposes ?? []),
    ]);
    if (purpose.trim()) set.add(purpose.trim());
    return Array.from(set);
  }, [systemSettings.purposes, purpose]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>(systemSettings.locations ?? []);
    if (location.trim()) set.add(location.trim());
    return Array.from(set);
  }, [systemSettings.locations, location]);

  const canEdit = useMemo(() => {
    if (!userProfile) return false;
    if (!isEditMode) return true;
    if (!existingAquarium) return false;
    return canEditAquarium(userProfile, existingAquarium, systemSettings);
  }, [userProfile, isEditMode, existingAquarium, systemSettings]);

  const canManageMembers = useMemo(() => {
    if (!userProfile) return false;
    if (!isEditMode) return true;
    if (!existingAquarium) return false;
    return canManageAquariumMembers(userProfile, existingAquarium);
  }, [userProfile, isEditMode, existingAquarium]);

  const canRemoveExistingMembers = useMemo(() => {
    if (!userProfile) return false;
    if (!isEditMode) return true;
    if (!existingAquarium) return false;
    return canRemoveAquariumMembers(userProfile, existingAquarium, systemSettings);
  }, [userProfile, isEditMode, existingAquarium, systemSettings]);

  const userCanEditFeedingPlan = useMemo(() => {
    if (!userProfile) return false;
    if (!isEditMode) return true;
    if (!existingAquarium) return false;
    return canEditFeedingPlan(userProfile, existingAquarium);
  }, [userProfile, isEditMode, existingAquarium]);

  const userCanEditDailyFeedings = useMemo(
    () => canEditDailyFeedingsCount(userProfile),
    [userProfile]
  );

  const handleAquariumPhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setCompressingPhoto(true);
    try {
      const squareDataUrl = await compressAquariumSquarePhoto(file);
      setPhotoDataUrl(squareDataUrl);
      if (submitError) setSubmitError(null);
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'לא ניתן לעבד את התמונה שנבחרה. נסו תמונה אחרת.'
      );
    } finally {
      setCompressingPhoto(false);
      if (photoInputRef.current) {
        photoInputRef.current.value = '';
      }
    }
  };

  const handleAddFeedingRow = () => {
    if (!userCanEditFeedingPlan) return;
    if (feedingPlanRows.length >= MAX_FEEDING_PLAN_ITEMS) return;
    setFeedingPlanRows((prev) => [...prev, { food: '', amount: '' }]);
  };

  const handleUpdateFeedingRow = (
    index: number,
    field: keyof FeedingPlanItem,
    value: string
  ) => {
    setFeedingPlanRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveFeedingRow = (index: number) => {
    setFeedingPlanRows((prev) => prev.filter((_, i) => i !== index));
  };

  const originalMemberSet = useMemo(
    () => new Set(existingAquarium?.member_ids ?? []),
    [existingAquarium]
  );

  const candidateMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return activeUsers.filter((u) => {
      if (u.uid === leadStudentId) return false;
      // Standalone 'duty' (תורן) and 'admin' (מנהל מערכת) roles are NOT part of
      // student working groups and must never be shown to students in group pickers.
      if (u.role === 'duty' || u.role === 'admin') {
        return false;
      }
      const isStudent = u.role === 'student';
      const isLegacyAssigned =
        isEditMode && isTeacherOrAdmin && originalMemberSet.has(u.uid);
      if (!isStudent && !isLegacyAssigned) return false;
      if (!q) return true;
      return (
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [
    activeUsers,
    leadStudentId,
    isTeacherOrAdmin,
    isEditMode,
    originalMemberSet,
    memberSearch,
  ]);

  // Supervising teachers picker is strictly scoped to 'teacher' accounts
  // (system admins already automatically receive all malfunction alerts).
  const allActiveTeachers = useMemo(
    () => activeUsers.filter((u) => u.role === 'teacher'),
    [activeUsers]
  );

  const candidateTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return allActiveTeachers.filter((u) => {
      if (!q) return true;
      return (
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [allActiveTeachers, teacherSearch]);

  const toggleTeacher = (uid: string) => {
    if (!canManageMembers) return;
    setSelectedTeacherIds((prev) => {
      if (prev.includes(uid)) {
        return prev.filter((idItem) => idItem !== uid);
      }
      if (prev.length >= MAX_AQUARIUM_TEACHERS) {
        showToast(
          `ניתן לשייך עד ${MAX_AQUARIUM_TEACHERS} מורים מלווים לאקווריום`,
          'warning'
        );
        return prev;
      }
      return [...prev, uid];
    });
  };

  const toggleDay = (day: number) => {
    setScheduleDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day].sort((a, b) => a - b)
    );
  };

  const toggleCleaningDay = (day: DayOfWeek) => {
    setCleaningDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : ([...prev, day].sort((a, b) => a - b) as DayOfWeek[])
    );
  };

  const toggleMember = (uid: string) => {
    if (!canManageMembers) return;
    const isCurrentlySelected = selectedMemberIds.includes(uid);
    if (
      isCurrentlySelected &&
      isEditMode &&
      originalMemberSet.has(uid) &&
      !canRemoveExistingMembers
    ) {
      showToast('הגדרות המערכת אינן מאפשרות לתלמיד אחראי להסיר חברי קבוצה קיימים', 'warning');
      return;
    }

    setSelectedMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((m) => m !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSubmitError(null);

    const trimmedName = codeOrName.trim();
    if (!trimmedName) {
      setSubmitError('יש להזין שם או מזהה לאקווריום.');
      return;
    }

    if (!purpose.trim()) {
      setSubmitError('יש לבחור ייעוד לאקווריום.');
      return;
    }

    if (scheduleDays.length === 0) {
      setSubmitError('יש לבחור לפחות יום טיפול אחד בשבוע.');
      return;
    }

    if (!isEditMode && !photoDataUrl) {
      setSubmitError('יש לצלם או להעלות תמונה של האקווריום לפני השמירה.');
      return;
    }

    if (!isEditMode && !isTeacherOrAdmin && selectedTeacherIds.length === 0) {
      setSubmitError('יש לבחור לפחות מורה מלווה אחד לפני שמירת האקווריום.');
      return;
    }

    let normalizedFeedingPlan: FeedingPlanItem[] = [];
    if (userCanEditFeedingPlan) {
      try {
        normalizedFeedingPlan = normalizeFeedingPlan(feedingPlanRows);
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'בכל שורה בתפריט ההאכלה יש להזין גם מזון וגם כמות.'
        );
        return;
      }
    }

    let parsedTempMin: number | null = null;
    let parsedTempMax: number | null = null;
    if (isTeacherOrAdmin && requiresTempCheck) {
      const cleanMin = tempMinInput.trim().replace(',', '.');
      const cleanMax = tempMaxInput.trim().replace(',', '.');
      if (cleanMin) {
        const val = Number(cleanMin);
        if (!Number.isFinite(val) || val < MIN_ALLOWED_TEMP_C || val > MAX_ALLOWED_TEMP_C) {
          setSubmitError(
            `טמפרטורה מינימלית חייבת להיות בין ${MIN_ALLOWED_TEMP_C}°C ל-${MAX_ALLOWED_TEMP_C}°C.`
          );
          return;
        }
        parsedTempMin = Math.round(val * 10) / 10;
      }
      if (cleanMax) {
        const val = Number(cleanMax);
        if (!Number.isFinite(val) || val < MIN_ALLOWED_TEMP_C || val > MAX_ALLOWED_TEMP_C) {
          setSubmitError(
            `טמפרטורה מקסימלית חייבת להיות בין ${MIN_ALLOWED_TEMP_C}°C ל-${MAX_ALLOWED_TEMP_C}°C.`
          );
          return;
        }
        parsedTempMax = Math.round(val * 10) / 10;
      }
      if (
        parsedTempMin !== null &&
        parsedTempMax !== null &&
        parsedTempMin > parsedTempMax
      ) {
        setSubmitError(
          'טמפרטורה מינימלית לא יכולה להיות גבוהה מטמפרטורה מקסימלית.'
        );
        return;
      }
    }

    const effectiveLeadId = isTeacherOrAdmin
      ? leadStudentId || userProfile.uid
      : isEditMode && existingAquarium
        ? existingAquarium.lead_student_id
        : userProfile.uid;

    const finalMembers = Array.from(
      new Set([effectiveLeadId, ...selectedMemberIds].filter(Boolean))
    );

    setSubmitting(true);
    try {
      if (isEditMode && id && existingAquarium) {
        await updateAquarium(
          id,
          {
            code_or_name: trimmedName,
            description: description.trim(),
            purpose: purpose.trim(),
            location: location.trim(),
            contents: contents.trim(),
            schedule_days: scheduleDays,
            cleaning_days: cleaningDays,
            needs_holiday_care: needsHolidayCare,
            ...(isTeacherOrAdmin
              ? {
                  requires_temp_check: requiresTempCheck,
                  temp_min_c: requiresTempCheck ? parsedTempMin : null,
                  temp_max_c: requiresTempCheck ? parsedTempMax : null,
                }
              : {}),
            ...(photoDataUrl ? { photo_data_url: photoDataUrl } : {}),
            ...(userCanEditDailyFeedings
              ? { daily_feedings_count: dailyFeedingsCount }
              : {}),
            ...(userCanEditFeedingPlan
              ? { feeding_plan: normalizedFeedingPlan }
              : {}),
            ...(canManageMembers
              ? {
                  member_ids: finalMembers,
                  teacher_ids: selectedTeacherIds,
                  ...(isTeacherOrAdmin ? { lead_student_id: effectiveLeadId } : {}),
                }
              : {}),
          },
          userProfile,
          systemSettings
        );
        showToast('פרטי האקווריום עודכנו בהצלחה', 'success');
        navigate(`/aquariums/${id}`);
      } else {
        const created = await createAquarium(
          {
            code_or_name: trimmedName,
            description: description.trim(),
            purpose: purpose.trim(),
            location: location.trim(),
            contents: contents.trim(),
            lead_student_id: effectiveLeadId,
            member_ids: finalMembers,
            teacher_ids: selectedTeacherIds,
            schedule_days: scheduleDays,
            cleaning_days: cleaningDays,
            needs_holiday_care: needsHolidayCare,
            ...(isTeacherOrAdmin
              ? {
                  requires_temp_check: requiresTempCheck,
                  temp_min_c: requiresTempCheck ? parsedTempMin : null,
                  temp_max_c: requiresTempCheck ? parsedTempMax : null,
                }
              : {}),
            action_type: DEFAULT_ACTION_TYPE,
            feeding_plan: normalizedFeedingPlan,
            photo_data_url: photoDataUrl,
            ...(userCanEditDailyFeedings
              ? { daily_feedings_count: dailyFeedingsCount }
              : {}),
          },
          userProfile
        );
        showToast(
          'האקווריום נוצר בהצלחה! קוד ה-QR הופק ונשלח אוטומטית בדוא״ל למנהל המערכת להדפסה.',
          'success'
        );
        navigate(`/aquariums/${created.id}/qr?created=1`, { replace: true });
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בשמירת האקווריום. נסו שוב.';
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!userProfile) return null;

  if (loadingAquarium) {
    return <LoadingSpinner fullPage label="טוען פרטי אקווריום לעריכה..." />;
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <ErrorAlert title="שגיאה בטעינת האקווריום" message={loadError} />
        <Link to="/aquariums" className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    );
  }

  if (isEditMode && !existingAquarium) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <ErrorAlert
          title="האקווריום לא נמצא"
          message="לא נמצא אקווריום תואם למזהה המבוקש."
        />
        <Link to="/aquariums" className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    );
  }

  if (isEditMode && !canEdit) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <ErrorAlert
          title="אין הרשאת עריכה"
          message="אין לך הרשאה לערוך את פרטי אקווריום זה. רק תלמיד אחראי, מורה או מנהל מערכת (או חברי קבוצה אם הופעל בהגדרות) יכולים לערוך אקווריום פעיל."
        />
        <Link to={`/aquariums/${id}`} className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לדף האקווריום
        </Link>
      </div>
    );
  }

  const leadDisplayName =
    users.find((u) => u.uid === leadStudentId)?.display_name ??
    (leadStudentId === userProfile.uid ? userProfile.display_name : 'משתמש');

  return (
    <div dir="rtl" className="mx-auto max-w-3xl space-y-6 text-right">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={isEditMode && id ? `/aquariums/${id}` : '/aquariums'}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900"
          >
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            {isEditMode ? 'חזרה לדף האקווריום' : 'חזרה לרשימת האקווריומים'}
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            {isEditMode ? 'עריכת פרטי אקווריום' : 'יצירת אקווריום חדש'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isEditMode
              ? 'עדכון תיאור, תכולה, חברי קבוצה וימי טיפול. השינויים יחולו מיידית על לוח הטיפולים.'
              : 'הגדירו את פרטי האקווריום, חברי הקבוצה וימי הטיפול. מיד לאחר השמירה יופק קוד QR להדפסה ויישלח אוטומטית בדוא״ל למנהל המערכת.'}
          </p>
        </div>
      </div>

      {duplicatedFromName && !isEditMode && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-cyan-300 bg-cyan-50 p-4 text-sm text-cyan-950 shadow-sm"
        >
          <Copy
            className="mt-0.5 h-5 w-5 shrink-0 text-cyan-700"
            aria-hidden="true"
          />
          <div>
            <p className="font-extrabold">
              משכפל הגדרות מ-&ldquo;{duplicatedFromName}&rdquo; — ניתן לערוך כל שדה לפני שמירה
            </p>
            <p className="mt-0.5 text-xs text-cyan-900/80">
              מיד לאחר השמירה ייווצר אקווריום חדש עם קוד QR נפרד והיסטוריה נקייה.
            </p>
          </div>
        </div>
      )}

      {submitError && <ErrorAlert title="שגיאה בשמירת הטופס" message={submitError} />}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Basic Metadata */}
        <section className="card p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
            פרטים כלליים
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="aq-name" className="label-field">
                שם / מזהה אקווריום <span className="text-rose-600">*</span>
              </label>
              <input
                id="aq-name"
                type="text"
                required
                value={codeOrName}
                onChange={(e) => setCodeOrName(e.target.value)}
                placeholder="לדוגמה: אקווריום 12 - שוניות אלמוגים"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="aq-purpose" className="label-field">
                ייעוד <span className="text-rose-600">*</span>
              </label>
              <select
                id="aq-purpose"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="input-field"
              >
                {purposeOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="aq-location" className="label-field">
                מיקום / חממה
              </label>
              <select
                id="aq-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="input-field"
              >
                <option value="">ללא מיקום מוגדר</option>
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="aq-description" className="label-field">
                תיאור קצר
              </label>
              <input
                id="aq-description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="לדוגמה: מערכת מים מלוחים בחדר מעבדה ב׳"
                className="input-field"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="aq-contents" className="label-field">
                תכולה (דגים, יצורים ימיים, צמחייה או ציוד ניסוי)
              </label>
              <textarea
                id="aq-contents"
                rows={3}
                value={contents}
                onChange={(e) => setContents(e.target.value)}
                placeholder="לדוגמה: 8 דגי שושנון, 2 שושנות ים, אבני חיות ומשאבת חמצן"
                className="input-field resize-y"
              />
            </div>
          </div>
        </section>

        {/* Section 1B: Mandatory Square Aquarium Photo */}
        <section className="card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-teal-700" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">
                צילום האקווריום{' '}
                {!isEditMode && <span className="text-rose-600">*</span>}
              </h2>
            </div>
            {!isEditMode && (
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                שדה חובה
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-slate-600">
            {isEditMode
              ? 'התמונה נחתכת אוטומטית לריבוע ומוצגת בכל הרשימות לזיהוי מהיר של האקווריום.'
              : 'חובה — התמונה תוצג בכל הרשימות לזיהוי מהיר של האקווריום ותיחתך אוטומטית לריבוע.'}
          </p>

          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handleAquariumPhotoChange(e)}
            className="hidden"
            aria-label="צילום או העלאת תמונת אקווריום"
          />

          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <AquariumThumbnail
              photoUrl={photoDataUrl}
              name={codeOrName || 'אקווריום'}
              size="lg"
              onClick={photoDataUrl ? () => setPhotoLightboxOpen(true) : undefined}
            />

            <div className="flex-1 space-y-2">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={compressingPhoto || submitting}
                className="btn-secondary border-dashed border-teal-400 bg-teal-50/40 text-teal-900 hover:bg-teal-50"
              >
                <Camera className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>
                  {compressingPhoto
                    ? 'מעבד ודוחס תמונה...'
                    : photoDataUrl
                      ? 'החלפת תמונה'
                      : isEditMode
                        ? 'הוספת תמונה'
                        : 'צילום או העלאת תמונת אקווריום'}
                </span>
              </button>

              {photoDataUrl && (
                <p className="text-xs font-semibold text-emerald-700">
                  התמונה מוכנה לשמירה (לחצו על התמונה להגדלה)
                </p>
              )}

              {photoError && (
                <p role="alert" className="text-xs font-bold text-rose-700">
                  {photoError}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Section 2: Feeding Plan (Food & Amount) */}
        <section className="card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Utensils className="h-5 w-5 text-teal-700" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">
                תפריט האכלה (מזון וכמות)
              </h2>
            </div>
            {userCanEditFeedingPlan && (
              <span className="text-xs font-semibold text-slate-500">
                {feedingPlanRows.length}/{MAX_FEEDING_PLAN_ITEMS} שורות
              </span>
            )}
          </div>

          {!userCanEditFeedingPlan ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-950">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>עריכת תפריט ההאכלה זמינה למורים ולמנהלי מערכת בלבד.</span>
              </div>

              {feedingPlanRows.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
                  לא הוגדר תפריט האכלה לאקווריום זה
                </p>
              ) : (
                <ul className="space-y-2">
                  {feedingPlanRows.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                    >
                      <span className="font-bold text-slate-800">{item.food}</span>
                      <span className="rounded-full bg-teal-50 px-3 py-0.5 text-xs font-bold text-teal-800">
                        {item.amount}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                הגדירו מה האקווריום אוכל ומהי הכמות בכל האכלה. התפריט יוצג בבירור לכל התלמידים בעת סריקת ה-QR.
              </p>

              {feedingPlanRows.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
                  עדיין לא נוספו שורות מזון. לחצו על הכפתור למטה להוספה.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {feedingPlanRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="sm:col-span-6">
                        <label
                          htmlFor={`feeding-food-${idx}`}
                          className="label-field text-xs"
                        >
                          מזון
                        </label>
                        <input
                          id={`feeding-food-${idx}`}
                          type="text"
                          maxLength={120}
                          value={row.food}
                          onChange={(e) =>
                            handleUpdateFeedingRow(idx, 'food', e.target.value)
                          }
                          placeholder="לדוגמה: כופתיות 2 מ״מ / ארטמיה"
                          className="input-field py-2 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`feeding-amount-${idx}`}
                          className="label-field text-xs"
                        >
                          כמות
                        </label>
                        <input
                          id={`feeding-amount-${idx}`}
                          type="text"
                          maxLength={80}
                          value={row.amount}
                          onChange={(e) =>
                            handleUpdateFeedingRow(idx, 'amount', e.target.value)
                          }
                          placeholder="לדוגמה: כפית אחת / 2 גרם"
                          className="input-field py-2 text-sm"
                        />
                      </div>
                      <div className="flex justify-end sm:col-span-1">
                        <button
                          type="button"
                          onClick={() => handleRemoveFeedingRow(idx)}
                          aria-label="הסרת שורת מזון"
                          title="הסרת שורה"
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
                onClick={handleAddFeedingRow}
                disabled={feedingPlanRows.length >= MAX_FEEDING_PLAN_ITEMS}
                className="btn-secondary w-full border-dashed border-teal-300 bg-teal-50/40 py-2.5 text-xs font-bold text-teal-900 hover:bg-teal-50 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                הוספת שורת מזון
              </button>
            </div>
          )}
        </section>

        {/* Section 3: Feeding & Cleaning Schedule */}
        <section className="card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-teal-700" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">
                ימי האכלה בשבוע <span className="text-rose-600">*</span>
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setScheduleDays([0, 1, 2, 3, 4])}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-800"
              >
                ימי א׳–ה׳
              </button>
              <button
                type="button"
                onClick={() => setScheduleDays([0, 1, 2, 3, 4, 5, 6])}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-800"
              >
                כל השבוע
              </button>
              <button
                type="button"
                onClick={() => setScheduleDays([])}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                איפוס
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-7">
            {DAY_INDICES.map((dayIdx) => {
              const selected = scheduleDays.includes(dayIdx);
              return (
                <button
                  key={dayIdx}
                  type="button"
                  onClick={() => toggleDay(dayIdx)}
                  aria-pressed={selected}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-3 text-sm font-bold transition ${
                    selected
                      ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/50'
                  }`}
                >
                  {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  <span>{HEBREW_DAYS[dayIdx]}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-xl bg-teal-50/80 px-4 py-2.5 text-sm text-teal-900">
            <span className="font-semibold">תדירות האכלה שבועית:</span>
            <span className="font-extrabold">
              {formatWeeklyFrequencyHebrew(scheduleDays)}
            </span>
          </div>

          {/* Holiday & Weekend Duty Toggle */}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 transition hover:bg-amber-50">
            <input
              type="checkbox"
              checked={needsHolidayCare}
              onChange={(e) => setNeedsHolidayCare(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
            />
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-sm font-extrabold text-amber-950">
                <Sun className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <span>כולל שבתות וחגים</span>
              </div>
              <p className="text-xs leading-relaxed text-amber-900/80">
                דורש האכלה גם בשבתות ובחגים — אקווריומים המתוכננים לימי שישי או
                שבת, או שמסומנים כאן ככולל שבתות וחגים, יופיעו אוטומטית במסך
                התורנות של תורני הסופ״ש והחגים.
              </p>
            </div>
          </label>

          {/* Teacher & System Manager Only: Temperature Check Toggle & Safe Range */}
          {isTeacherOrAdmin && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 space-y-3">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={requiresTempCheck}
                  onChange={(e) => setRequiresTempCheck(e.target.checked)}
                  className="mt-0.5 h-5 w-5 rounded border-rose-400 text-rose-600 focus:ring-rose-500"
                />
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-extrabold text-rose-950">
                    <Thermometer className="h-4 w-4 text-rose-600" aria-hidden="true" />
                    <span>מיכל שדורש בדיקת טמפרטורה</span>
                  </div>
                  <p className="text-xs leading-relaxed text-rose-900/80">
                    כאשר מסומן, התלמידים יתבקשו להזין את הטמפרטורה במיכל (°C) בכל
                    תיעוד האכלה, הכיתוב יופיע על תווית ה-QR המודפסת, ונתוני הטמפרטורה
                    יישמרו לגרף ולייצוא מעקב.
                  </p>
                </div>
              </label>

              {requiresTempCheck && (
                <div className="grid grid-cols-1 gap-3 border-t border-rose-200/70 pt-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="aq-temp-min" className="label-field text-xs text-rose-950">
                      טמפרטורה מינימלית (°C)
                    </label>
                    <input
                      id="aq-temp-min"
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min={MIN_ALLOWED_TEMP_C}
                      max={MAX_ALLOWED_TEMP_C}
                      value={tempMinInput}
                      onChange={(e) => setTempMinInput(e.target.value)}
                      placeholder="לדוגמה: 24"
                      dir="ltr"
                      className="input-field bg-white text-left"
                    />
                  </div>
                  <div>
                    <label htmlFor="aq-temp-max" className="label-field text-xs text-rose-950">
                      טמפרטורה מקסימלית (°C)
                    </label>
                    <input
                      id="aq-temp-max"
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min={MIN_ALLOWED_TEMP_C}
                      max={MAX_ALLOWED_TEMP_C}
                      value={tempMaxInput}
                      onChange={(e) => setTempMaxInput(e.target.value)}
                      placeholder="לדוגמה: 26"
                      dir="ltr"
                      className="input-field bg-white text-left"
                    />
                  </div>
                  <p className="sm:col-span-2 text-xs text-rose-900/80">
                    אופציונלי — במידה ותוזן מדידה מחוץ לטווח התקין, תוצג אזהרה אדומה
                    ותישלח התראה מיידית למורים ולמנהלים.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Separate Cleaning Days Selector (Optional) */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-sky-600" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-900">
                  ימי ניקוי
                </h3>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                  אופציונלי
                </span>
              </div>

              {cleaningDays.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCleaningDays([])}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                >
                  איפוס ימי ניקוי
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-7">
              {DAY_INDICES.map((dayIdx) => {
                const selected = cleaningDays.includes(dayIdx);
                return (
                  <button
                    key={`clean-${dayIdx}`}
                    type="button"
                    onClick={() => toggleCleaningDay(dayIdx)}
                    aria-pressed={selected}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-3 text-sm font-bold transition ${
                      selected
                        ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50/50'
                    }`}
                  >
                    {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    <span>{HEBREW_DAYS[dayIdx]}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-xl bg-sky-50/80 px-4 py-2.5 text-sm text-sky-900">
              <span className="font-semibold">תדירות ניקוי שבועית:</span>
              <span className="font-extrabold">
                {cleaningDays.length === 0
                  ? 'לא הוגדרו ימי ניקוי'
                  : formatWeeklyFrequencyHebrew(cleaningDays)}
              </span>
            </div>
          </div>

          {/* Admin-only Daily Feedings Count Selector */}
          {userCanEditDailyFeedings && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-1.5">
              <label
                htmlFor="aq-daily-feedings"
                className="label-field text-indigo-950"
              >
                מספר האכלות ביום (מנהל בלבד)
              </label>
              <select
                id="aq-daily-feedings"
                value={dailyFeedingsCount}
                onChange={(e) => setDailyFeedingsCount(Number(e.target.value))}
                className="input-field"
              >
                {DAILY_FEEDINGS_OPTIONS.map((count) => (
                  <option key={count} value={count}>
                    {count === 1 ? 'פעם אחת ביום (1)' : `${count} פעמים ביום`}
                  </option>
                ))}
              </select>
              <p className="text-xs text-indigo-900/80">
                ברירת המחדל היא האכלה אחת ביום. עבור אקווריומים שדורשים יותר
                מהאכלה אחת ביום, יוצג מונה התקדמות יומי (לדוגמה 1/2).
              </p>
            </div>
          )}
        </section>

        {/* Section 3: Lead Student & Group Members */}
        <section className="card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Users className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">
              תלמיד אחראי וקבוצת עבודה
            </h2>
          </div>

          {/* Lead Student Field */}
          <div>
            <label htmlFor="aq-lead" className="label-field">
              תלמיד אחראי
            </label>
            {isTeacherOrAdmin ? (
              <select
                id="aq-lead"
                value={
                  leadStudentOptions.some((u) => u.uid === leadStudentId)
                    ? leadStudentId
                    : ''
                }
                onChange={(e) => {
                  const nextLead = e.target.value;
                  if (!nextLead) return;
                  setLeadStudentId(nextLead);
                  setSelectedMemberIds((prev) =>
                    prev.filter((uid) => uid !== nextLead)
                  );
                }}
                className="input-field"
              >
                {leadStudentOptions.length === 0 ? (
                  <option value="">אין תלמידים פעילים רשומים במערכת</option>
                ) : (
                  <>
                    {!leadStudentOptions.some((u) => u.uid === leadStudentId) && (
                      <option value="">בחרו תלמיד אחראי...</option>
                    )}
                    {leadStudentOptions.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.display_name} ({u.email})
                      </option>
                    ))}
                  </>
                )}
              </select>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
                <span className="font-bold text-slate-800">{leadDisplayName}</span>
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  נקבע אוטומטית
                </span>
              </div>
            )}
          </div>

          {/* Additional Group Members */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="member-search" className="text-sm font-semibold text-slate-700">
                תלמידים נוספים בקבוצה ({selectedMemberIds.length} נבחרו)
              </label>
            </div>

            {!canManageMembers ? (
              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>
                  רק תלמיד אחראי, מורה או מנהל מערכת יכולים להוסיף או להסיר חברי קבוצה.
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                {isEditMode && !canRemoveExistingMembers && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <Info
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                      aria-hidden="true"
                    />
                    <span>
                      בהתאם להגדרות המערכת, ניתן להוסיף חברים חדשים לקבוצה אך לא ניתן להסיר חברים שכבר משויכים. להסרת חבר קבוצה פנו למורה או למנהל.
                    </span>
                  </div>
                )}

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="member-search"
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="חיפוש תלמיד רשום לפי שם או דוא״ל..."
                    className="input-field pr-10"
                  />
                </div>

                {candidateMembers.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
                    לא נמצאו תלמידים נוספים לבחירה
                  </p>
                ) : (
                  <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                    {candidateMembers.map((u) => {
                      const checked = selectedMemberIds.includes(u.uid);
                      const lockedExisting =
                        checked &&
                        isEditMode &&
                        originalMemberSet.has(u.uid) &&
                        !canRemoveExistingMembers;

                      return (
                        <label
                          key={u.uid}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm transition ${
                            lockedExisting
                              ? 'cursor-not-allowed bg-slate-50/70 opacity-80'
                              : 'cursor-pointer hover:bg-teal-50/40'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={lockedExisting}
                              onChange={() => toggleMember(u.uid)}
                              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-800">
                                {u.display_name}
                              </div>
                              <div className="truncate text-xs text-slate-500">
                                {u.email}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {lockedExisting && (
                              <span className="text-xs font-medium text-amber-700">
                                משויך
                              </span>
                            )}
                            <RoleBadge role={u.role} />
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Supervising Teachers Picker */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="teacher-search"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800"
              >
                <UserCheck className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                {!isTeacherOrAdmin && !isEditMode ? (
                  <>
                    מורים מלווים <span className="text-rose-600">*</span> (חובה לבחור לפחות מורה אחד •{' '}
                    {selectedTeacherIds.length}/{MAX_AQUARIUM_TEACHERS} נבחרו)
                  </>
                ) : (
                  <>
                    מורים מלווים (אופציונלי) ({selectedTeacherIds.length}/
                    {MAX_AQUARIUM_TEACHERS} נבחרו)
                  </>
                )}
              </label>
            </div>

            {!canManageMembers ? (
              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
                <span>
                  רק תלמיד אחראי, מורה או מנהל מערכת יכולים לעדכן את המורים
                  המלווים.
                </span>
              </div>
            ) : allActiveTeachers.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500">
                לא נמצאו מורים רשומים במערכת
              </p>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500">
                  בחרו את המורים המלווים של האקווריום — התראות תקלה יופנו ישירות
                  אליהם (ולמנהלי המערכת) והם יוכלו לסנן לאקווריומים שלהם.
                </p>

                {allActiveTeachers.length > 5 && (
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="teacher-search"
                      type="search"
                      value={teacherSearch}
                      onChange={(e) => setTeacherSearch(e.target.value)}
                      placeholder="חיפוש מורה לפי שם או דוא״ל..."
                      className="input-field pr-10"
                    />
                  </div>
                )}

                {candidateTeachers.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500">
                    לא נמצאו מורים התואמים לחיפוש
                  </p>
                ) : (
                  <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-indigo-200/80 bg-white">
                    {candidateTeachers.map((teacher) => {
                      const checked = selectedTeacherIds.includes(teacher.uid);
                      return (
                        <label
                          key={teacher.uid}
                          className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-sm transition hover:bg-indigo-50/40"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleTeacher(teacher.uid)}
                              className="h-4 w-4 rounded border-indigo-300 text-indigo-700 focus:ring-indigo-500"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-800">
                                {teacher.display_name}
                              </div>
                              <div className="truncate text-xs text-slate-500">
                                {teacher.email}
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0">
                            <RoleBadge role={teacher.role} />
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Submit Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link
            to={isEditMode && id ? `/aquariums/${id}` : '/aquariums'}
            className="btn-secondary py-3 px-5"
          >
            ביטול
          </Link>
          <button
            type="submit"
            disabled={submitting || compressingPhoto}
            className="btn-primary py-3 px-6 text-base"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {submitting
              ? 'שומר נתונים...'
              : isEditMode
                ? 'שמירת שינויים'
                : 'שמירה והפקת קוד QR'}
          </button>
        </div>
      </form>

      <PhotoLightboxModal
        isOpen={photoLightboxOpen}
        onClose={() => setPhotoLightboxOpen(false)}
        photoUrl={photoDataUrl}
        title={codeOrName ? `תמונת ${codeOrName}` : 'תצוגה מקדימה של תמונת האקווריום'}
      />
    </div>
  );
}
