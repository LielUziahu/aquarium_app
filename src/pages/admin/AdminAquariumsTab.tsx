import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  CalendarClock,
  Camera,
  CheckSquare,
  Copy,
  Edit3,
  Fish,
  GraduationCap,
  History,
  MapPin,
  Plus,
  Power,
  PowerOff,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Thermometer,
  Trash2,
  UserCheck,
  Users,
  Utensils,
} from 'lucide-react';
import {
  DAILY_FEEDINGS_OPTIONS,
  GRADUATION_YEARS,
  type Aquarium,
  type DayOfWeek,
  type FeedingPlanItem,
  type IssueReport,
  type SystemSettings,
  type User,
} from '../../types/models';
import {
  bulkReassignAquariums,
  bulkSetAquariumsStatus,
  closeAquarium,
  deleteAquarium,
  getAquariumDailyFeedingsCount,
  MAX_AQUARIUM_TEACHERS,
  MAX_FEEDING_PLAN_ITEMS,
  normalizeFeedingPlan,
  normalizeTeacherIds,
  reopenAquarium,
  translateFirestoreError,
  updateAquarium,
} from '../../services';
import { compressAquariumSquarePhoto } from '../../utils/imageCompress';
import {
  formatScheduleDaysHebrew,
  formatWeeklyFrequencyHebrew,
  HEBREW_DAYS,
} from '../../utils/israelTime';
import {
  formatTempRangeLabel,
  MAX_ALLOWED_TEMP_C,
  MIN_ALLOWED_TEMP_C,
} from '../../utils/tempRange';
import {
  AquariumStatusBadge,
  EmptyState,
  Modal,
  PurposeBadge,
  RoleBadge,
  useToast,
} from '../../components/common';

interface AdminAquariumsTabProps {
  aquariums: Aquarium[];
  users: User[];
  issues: IssueReport[];
  settings: SystemSettings;
  usersById: Record<string, User>;
  currentAdmin: User;
  onOpenBulkQr: (selectedAquariums: Aquarium[]) => void;
}

interface EditFormState {
  code_or_name: string;
  location: string;
  description: string;
  purpose: string;
  contents: string;
  daily_feedings_count: number;
  photo_data_url: string | null;
  lead_student_id: string;
  member_ids: string[];
  teacher_ids: string[];
  schedule_days: number[];
  cleaning_days: DayOfWeek[];
  needs_holiday_care: boolean;
  requires_temp_check: boolean;
  temp_min_c: string;
  temp_max_c: string;
  feeding_plan: FeedingPlanItem[];
}

export function AdminAquariumsTab({
  aquariums,
  users,
  issues,
  settings,
  usersById,
  currentAdmin,
  onOpenBulkQr,
}: AdminAquariumsTabProps) {
  const { showToast } = useToast();
  const navigate = useNavigate();

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'closed'>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [purposeFilter, setPurposeFilter] = useState<string>('all');
  const [leadFilter, setLeadFilter] = useState<string>('all');
  const [cohortFilter, setCohortFilter] = useState<string>('all');
  const [onlyOpenIssues, setOnlyOpenIssues] = useState(false);

  // Bulk QR & rollover selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatusConfirm, setBulkStatusConfirm] = useState<'active' | 'closed' | null>(
    null
  );
  const [bulkBusy, setBulkBusy] = useState(false);
  const [reassignModalOpen, setReassignModalOpen] = useState(false);
  const [reassignLeadId, setReassignLeadId] = useState('');
  const [reassignMemberIds, setReassignMemberIds] = useState<string[]>([]);
  const [reassignMemberSearch, setReassignMemberSearch] = useState('');

  // Admin Override Edit modal
  const [editingAquarium, setEditingAquarium] = useState<Aquarium | null>(null);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [photoCompressing, setPhotoCompressing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // Full-size aquarium photo preview modal
  const [previewPhotoAquarium, setPreviewPhotoAquarium] = useState<Aquarium | null>(
    null
  );

  // Close / Reopen / Delete confirmation modals
  const [confirmAction, setConfirmAction] = useState<{
    type: 'close' | 'reopen' | 'delete';
    aquarium: Aquarium;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const openIssuesCountByAquarium = useMemo(() => {
    const map: Record<string, number> = {};
    for (const issue of issues) {
      if (issue.status === 'open' || issue.status === 'in_progress') {
        map[issue.aquarium_id] = (map[issue.aquarium_id] ?? 0) + 1;
      }
    }
    return map;
  }, [issues]);

  const availablePurposes = useMemo(() => {
    const set = new Set<string>(settings.purposes);
    for (const aq of aquariums) {
      if (aq.purpose) set.add(aq.purpose);
    }
    return Array.from(set);
  }, [settings.purposes, aquariums]);

  const availableLocations = useMemo(() => {
    const set = new Set<string>(settings.locations ?? []);
    for (const aq of aquariums) {
      if (aq.location && aq.location.trim()) set.add(aq.location.trim());
    }
    return Array.from(set);
  }, [settings.locations, aquariums]);

  const filteredAquariums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return aquariums.filter((aq) => {
      if (statusFilter !== 'all' && aq.status !== statusFilter) return false;
      if (locationFilter !== 'all') {
        const aqLoc = aq.location?.trim() ?? '';
        if (locationFilter === '__none__') {
          if (aqLoc !== '') return false;
        } else if (aqLoc !== locationFilter) {
          return false;
        }
      }
      if (purposeFilter !== 'all' && aq.purpose !== purposeFilter) return false;
      if (leadFilter !== 'all' && aq.lead_student_id !== leadFilter) return false;
      if (cohortFilter !== 'all') {
        const leadGradYear = usersById[aq.lead_student_id]?.graduation_year ?? null;
        if (cohortFilter === '__none__') {
          if (leadGradYear !== null) return false;
        } else if (String(leadGradYear ?? '') !== cohortFilter) {
          return false;
        }
      }
      if (onlyOpenIssues && !(openIssuesCountByAquarium[aq.id] > 0)) return false;

      if (q) {
        const leadName = usersById[aq.lead_student_id]?.display_name?.toLowerCase() ?? '';
        const matches =
          aq.code_or_name.toLowerCase().includes(q) ||
          (aq.location ?? '').toLowerCase().includes(q) ||
          aq.description.toLowerCase().includes(q) ||
          aq.contents.toLowerCase().includes(q) ||
          aq.purpose.toLowerCase().includes(q) ||
          leadName.includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [
    aquariums,
    searchQuery,
    statusFilter,
    locationFilter,
    purposeFilter,
    leadFilter,
    cohortFilter,
    onlyOpenIssues,
    openIssuesCountByAquarium,
    usersById,
  ]);

  const cohortAquariumIds = useMemo(() => {
    if (cohortFilter === 'all' || cohortFilter === '__none__') return [];
    return aquariums
      .filter(
        (aq) =>
          String(usersById[aq.lead_student_id]?.graduation_year ?? '') === cohortFilter
      )
      .map((aq) => aq.id);
  }, [aquariums, cohortFilter, usersById]);

  const selectedAquariums = useMemo(() => {
    const idSet = new Set(selectedIds);
    return aquariums.filter((aq) => idSet.has(aq.id));
  }, [aquariums, selectedIds]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllActive = () => {
    const activeIds = aquariums
      .filter((aq) => aq.status === 'active')
      .map((aq) => aq.id);
    setSelectedIds(activeIds);
  };

  const selectAllCohortAquariums = () => {
    if (cohortAquariumIds.length === 0) {
      showToast(`לא נמצאו אקווריומים המשויכים למחזור ${cohortFilter}.`, 'info');
      return;
    }
    setSelectedIds(cohortAquariumIds);
    showToast(
      `נבחרו ${cohortAquariumIds.length} אקווריומים של מחזור ${cohortFilter}.`,
      'success'
    );
  };

  const handleExecuteBulkStatus = async () => {
    if (!bulkStatusConfirm || selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const updatedCount = await bulkSetAquariumsStatus(
        selectedIds,
        bulkStatusConfirm,
        currentAdmin
      );
      if (updatedCount === 0) {
        showToast(
          bulkStatusConfirm === 'closed'
            ? 'כל האקווריומים שנבחרו כבר נמצאים בסטטוס לא פעיל.'
            : 'כל האקווריומים שנבחרו כבר נמצאים בסטטוס פעיל.',
          'info'
        );
      } else {
        showToast(
          bulkStatusConfirm === 'closed'
            ? `הועברו ${updatedCount} אקווריומים לסטטוס לא פעיל (ארכיון).`
            : `הופעלו מחדש ${updatedCount} אקווריומים.`,
          'success'
        );
      }
      setBulkStatusConfirm(null);
      setSelectedIds([]);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בעדכון מרוכז של סטטוס האקווריומים.'),
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const openReassignModal = () => {
    setReassignLeadId('');
    setReassignMemberIds([]);
    setReassignMemberSearch('');
    setReassignModalOpen(true);
  };

  const handleReassignLeadChange = (nextLeadId: string) => {
    setReassignLeadId(nextLeadId);
    if (nextLeadId) {
      setReassignMemberIds((prev) => Array.from(new Set([nextLeadId, ...prev])));
    }
  };

  const handleToggleReassignMember = (uid: string) => {
    if (uid === reassignLeadId) return;
    setReassignMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleExecuteBulkReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignLeadId) {
      showToast('יש לבחור תלמיד אחראי חדש להעברת הבעלות.', 'warning');
      return;
    }
    if (selectedIds.length === 0) return;

    setBulkBusy(true);
    try {
      const updatedCount = await bulkReassignAquariums(
        selectedIds,
        reassignLeadId,
        reassignMemberIds,
        currentAdmin
      );
      const newLeadName =
        usersById[reassignLeadId]?.display_name || 'התלמיד שנבחר';
      if (updatedCount === 0) {
        showToast(
          'לא נמצאו אקווריומים פעילים מבין הנבחרים (אקווריומים סגורים נשמרים בארכיון ללא שינוי).',
          'info'
        );
      } else {
        showToast(
          `הבעלות על ${updatedCount} אקווריומים פעילים הועברה ל-${newLeadName}.`,
          'success'
        );
      }
      setReassignModalOpen(false);
      setSelectedIds([]);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בהעברת בעלות מרוכזת.'),
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredAquariums.map((aq) => aq.id);
    const allSelected =
      filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const openEditModal = (aq: Aquarium) => {
    setEditingAquarium(aq);
    setMemberSearch('');
    setEditForm({
      code_or_name: aq.code_or_name,
      location: aq.location?.trim() ?? '',
      description: aq.description,
      purpose: aq.purpose || settings.purposes[0] || 'תצוגה',
      contents: aq.contents,
      daily_feedings_count: getAquariumDailyFeedingsCount(aq),
      photo_data_url: aq.photo_data_url ?? null,
      lead_student_id: aq.lead_student_id,
      member_ids: [...aq.member_ids],
      teacher_ids: [...(aq.teacher_ids ?? [])],
      schedule_days: [...aq.schedule_days],
      cleaning_days: [...(aq.cleaning_days ?? [])],
      needs_holiday_care: Boolean(aq.needs_holiday_care),
      requires_temp_check: Boolean(aq.requires_temp_check),
      temp_min_c:
        typeof aq.temp_min_c === 'number' && Number.isFinite(aq.temp_min_c)
          ? String(aq.temp_min_c)
          : '',
      temp_max_c:
        typeof aq.temp_max_c === 'number' && Number.isFinite(aq.temp_max_c)
          ? String(aq.temp_max_c)
          : '',
      feeding_plan: (aq.feeding_plan ?? []).map((item) => ({
        food: item.food,
        amount: item.amount,
      })),
    });
  };

  const handleAddFeedingRow = () => {
    if (!editForm || editForm.feeding_plan.length >= MAX_FEEDING_PLAN_ITEMS) return;
    setEditForm({
      ...editForm,
      feeding_plan: [...editForm.feeding_plan, { food: '', amount: '' }],
    });
  };

  const handleUpdateFeedingRow = (
    index: number,
    field: 'food' | 'amount',
    value: string
  ) => {
    if (!editForm) return;
    const next = editForm.feeding_plan.map((row, idx) =>
      idx === index ? { ...row, [field]: value } : row
    );
    setEditForm({ ...editForm, feeding_plan: next });
  };

  const handleRemoveFeedingRow = (index: number) => {
    if (!editForm) return;
    setEditForm({
      ...editForm,
      feeding_plan: editForm.feeding_plan.filter((_, idx) => idx !== index),
    });
  };

  const handlePhotoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editForm) return;

    setPhotoCompressing(true);
    try {
      const compressed = await compressAquariumSquarePhoto(file);
      setEditForm((prev) => (prev ? { ...prev, photo_data_url: compressed } : prev));
      showToast('תמונת האקווריום עובדה ומוכנה לשמירה', 'success');
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בעיבוד תמונת האקווריום.'),
        'error'
      );
    } finally {
      setPhotoCompressing(false);
    }
  };

  const handleToggleDay = (day: number) => {
    if (!editForm) return;
    setEditForm({
      ...editForm,
      schedule_days: editForm.schedule_days.includes(day)
        ? editForm.schedule_days.filter((d) => d !== day)
        : [...editForm.schedule_days, day].sort((a, b) => a - b),
    });
  };

  const handleToggleCleaningDay = (day: DayOfWeek) => {
    if (!editForm) return;
    setEditForm({
      ...editForm,
      cleaning_days: editForm.cleaning_days.includes(day)
        ? editForm.cleaning_days.filter((d) => d !== day)
        : ([...editForm.cleaning_days, day].sort((a, b) => a - b) as DayOfWeek[]),
    });
  };

  const handleLeadChange = (nextLeadId: string) => {
    if (!editForm) return;
    const nextMembers = Array.from(new Set([nextLeadId, ...editForm.member_ids]));
    setEditForm({
      ...editForm,
      lead_student_id: nextLeadId,
      member_ids: nextMembers,
    });
  };

  const handleToggleMember = (uid: string) => {
    if (!editForm) return;
    if (uid === editForm.lead_student_id) return; // Lead student must remain a member
    const exists = editForm.member_ids.includes(uid);
    setEditForm({
      ...editForm,
      member_ids: exists
        ? editForm.member_ids.filter((id) => id !== uid)
        : [...editForm.member_ids, uid],
    });
  };

  const handleToggleTeacher = (uid: string) => {
    if (!editForm) return;
    const exists = editForm.teacher_ids.includes(uid);
    if (!exists && editForm.teacher_ids.length >= MAX_AQUARIUM_TEACHERS) {
      showToast(
        `ניתן לשייך עד ${MAX_AQUARIUM_TEACHERS} מורים מלווים לאקווריום.`,
        'warning'
      );
      return;
    }
    setEditForm({
      ...editForm,
      teacher_ids: exists
        ? editForm.teacher_ids.filter((id) => id !== uid)
        : [...editForm.teacher_ids, uid],
    });
  };

  const saveEdit = async (redirectToQr: boolean) => {
    if (!editingAquarium || !editForm) return;

    if (!editForm.code_or_name.trim()) {
      showToast('יש להזין שם או מזהה אקווריום.', 'warning');
      return;
    }
    if (!editForm.lead_student_id) {
      showToast('יש לבחור תלמיד אחראי לאקווריום.', 'warning');
      return;
    }

    let normalizedFeedingPlan: FeedingPlanItem[];
    try {
      normalizedFeedingPlan = normalizeFeedingPlan(editForm.feeding_plan);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'יש לבדוק את שורות תפריט ההאכלה.'),
        'warning'
      );
      return;
    }

    let parsedTempMin: number | null = null;
    let parsedTempMax: number | null = null;
    if (editForm.requires_temp_check) {
      const rawMin = editForm.temp_min_c.trim().replace(',', '.');
      const rawMax = editForm.temp_max_c.trim().replace(',', '.');
      if (rawMin !== '') {
        const num = Number(rawMin);
        if (
          !Number.isFinite(num) ||
          num < MIN_ALLOWED_TEMP_C ||
          num > MAX_ALLOWED_TEMP_C
        ) {
          showToast(
            `טמפרטורה מינימלית חייבת להיות בין ${MIN_ALLOWED_TEMP_C}°C ל-${MAX_ALLOWED_TEMP_C}°C.`,
            'warning'
          );
          return;
        }
        parsedTempMin = Math.round(num * 10) / 10;
      }
      if (rawMax !== '') {
        const num = Number(rawMax);
        if (
          !Number.isFinite(num) ||
          num < MIN_ALLOWED_TEMP_C ||
          num > MAX_ALLOWED_TEMP_C
        ) {
          showToast(
            `טמפרטורה מקסימלית חייבת להיות בין ${MIN_ALLOWED_TEMP_C}°C ל-${MAX_ALLOWED_TEMP_C}°C.`,
            'warning'
          );
          return;
        }
        parsedTempMax = Math.round(num * 10) / 10;
      }
      if (
        parsedTempMin !== null &&
        parsedTempMax !== null &&
        parsedTempMin > parsedTempMax
      ) {
        showToast(
          'טמפרטורה מינימלית אינה יכולה להיות גבוהה מהטמפרטורה המקסימלית.',
          'warning'
        );
        return;
      }
    }

    const targetAquariumId = editingAquarium.id;
    setSavingEdit(true);
    try {
      const originalPhoto = editingAquarium.photo_data_url ?? null;
      await updateAquarium(
        targetAquariumId,
        {
          code_or_name: editForm.code_or_name.trim(),
          location: editForm.location.trim(),
          description: editForm.description.trim(),
          purpose: editForm.purpose.trim(),
          contents: editForm.contents.trim(),
          daily_feedings_count: editForm.daily_feedings_count,
          ...(editForm.photo_data_url !== originalPhoto
            ? { photo_data_url: editForm.photo_data_url }
            : {}),
          lead_student_id: editForm.lead_student_id,
          member_ids: Array.from(
            new Set([editForm.lead_student_id, ...editForm.member_ids])
          ),
          teacher_ids: normalizeTeacherIds(editForm.teacher_ids),
          schedule_days: editForm.schedule_days,
          cleaning_days: editForm.cleaning_days,
          needs_holiday_care: editForm.needs_holiday_care,
          requires_temp_check: editForm.requires_temp_check,
          temp_min_c: parsedTempMin,
          temp_max_c: parsedTempMax,
          feeding_plan: normalizedFeedingPlan,
        },
        currentAdmin,
        settings
      );
      showToast(`פרטי האקווריום "${editForm.code_or_name.trim()}" עודכנו בהצלחה`, 'success');
      setEditingAquarium(null);
      setEditForm(null);
      if (redirectToQr) {
        navigate(`/aquariums/${targetAquariumId}/qr`);
      }
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בעדכון פרטי האקווריום.'),
        'error'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveEdit(false);
  };

  const handleExecuteConfirmAction = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    const { type, aquarium } = confirmAction;
    try {
      if (type === 'close') {
        await closeAquarium(aquarium.id, currentAdmin);
        showToast(`האקווריום "${aquarium.code_or_name}" נסגר והוסר מהמעקב היומי`, 'success');
      } else if (type === 'reopen') {
        await reopenAquarium(aquarium.id, currentAdmin);
        showToast(`האקווריום "${aquarium.code_or_name}" נפתח מחדש לפעילות`, 'success');
      } else {
        await deleteAquarium(aquarium.id, currentAdmin);
        setSelectedIds((prev) => prev.filter((id) => id !== aquarium.id));
        showToast(`האקווריום "${aquarium.code_or_name}" נמחק לצמיתות`, 'success');
      }
      setConfirmAction(null);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'אירעה שגיאה בביצוע הפעולה.'),
        'error'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const availableTeachers = useMemo(() => {
    const legacyTeacherIds = new Set([
      ...(editingAquarium?.teacher_ids ?? []),
      ...(editForm?.teacher_ids ?? []),
    ]);
    return users.filter(
      (u) =>
        u.role === 'teacher' && (u.is_active || legacyTeacherIds.has(u.uid))
    );
  }, [users, editingAquarium, editForm?.teacher_ids]);

  const studentFilterOptions = useMemo(
    () => users.filter((u) => u.role === 'student'),
    [users]
  );

  const activeStudentsForReassign = useMemo(
    () => users.filter((u) => u.role === 'student' && u.is_active),
    [users]
  );

  const filteredActiveStudentsForReassign = useMemo(() => {
    const q = reassignMemberSearch.trim().toLowerCase();
    if (!q) return activeStudentsForReassign;
    return activeStudentsForReassign.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [activeStudentsForReassign, reassignMemberSearch]);

  const selectedActiveCount = useMemo(
    () => selectedAquariums.filter((aq) => aq.status === 'active').length,
    [selectedAquariums]
  );
  const selectedClosedCount = selectedAquariums.length - selectedActiveCount;

  const availableLeadStudentsForEdit = useMemo(() => {
    const legacyLeadIds = new Set(
      [editingAquarium?.lead_student_id, editForm?.lead_student_id].filter(Boolean)
    );
    return users.filter(
      (u) =>
        u.role !== 'admin' &&
        u.role !== 'duty' &&
        (u.role === 'student' || legacyLeadIds.has(u.uid))
    );
  }, [users, editingAquarium, editForm?.lead_student_id]);

  const filteredUsersForEdit = useMemo(() => {
    const legacyMemberIds = new Set([
      ...(editingAquarium?.member_ids ?? []),
      ...(editForm?.member_ids ?? []),
      ...(editForm?.lead_student_id ? [editForm.lead_student_id] : []),
    ]);
    const eligible = users.filter(
      (u) =>
        u.role !== 'admin' &&
        u.role !== 'duty' &&
        (u.role === 'student' || legacyMemberIds.has(u.uid))
    );
    const q = memberSearch.trim().toLowerCase();
    if (!q) return eligible;
    return eligible.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, editingAquarium, editForm?.member_ids, editForm?.lead_student_id, memberSearch]);

  const allFilteredSelected =
    filteredAquariums.length > 0 &&
    filteredAquariums.every((aq) => selectedIds.includes(aq.id));

  return (
    <div dir="rtl" className="space-y-5 text-right">
      {/* Top Action & Bulk QR Bar */}
      <div className="card p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={selectAllActive}
              className="btn-secondary py-2 text-xs"
            >
              <CheckSquare className="h-4 w-4 text-teal-700" aria-hidden="true" />
              בחר הכל פעילים ({aquariums.filter((aq) => aq.status === 'active').length})
            </button>

            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
              >
                נקה בחירה ({selectedIds.length})
              </button>
            )}

            <button
              type="button"
              disabled={selectedAquariums.length === 0}
              onClick={() => onOpenBulkQr(selectedAquariums)}
              className="btn-primary py-2 text-xs"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              {selectedAquariums.length > 0
                ? `הדפסת ${selectedAquariums.length} תוויות QR בדף אחד`
                : 'הדפסת תוויות QR מרוכזת'}
            </button>
          </div>

          <Link to="/aquariums/new" className="btn-secondary py-2 text-xs">
            <Plus className="h-4 w-4 text-teal-700" aria-hidden="true" />
            אקווריום חדש
          </Link>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
              <GraduationCap className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              פעולות מעבר שנה וסיום מחזור ({selectedIds.length} נבחרו):
            </span>

            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setBulkStatusConfirm('closed')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 shadow-sm transition hover:bg-amber-100 disabled:opacity-50"
            >
              <PowerOff className="h-3.5 w-3.5" aria-hidden="true" />
              הפוך נבחרים ללא פעיל
            </button>

            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setBulkStatusConfirm('active')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 shadow-sm transition hover:bg-emerald-100 disabled:opacity-50"
            >
              <Power className="h-3.5 w-3.5" aria-hidden="true" />
              הפוך נבחרים לפעיל
            </button>

            <button
              type="button"
              disabled={bulkBusy}
              onClick={openReassignModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-900 shadow-sm transition hover:bg-indigo-100 disabled:opacity-50"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
              העברת בעלות מרוכזת
            </button>
          </div>
        )}

        <p className="text-xs text-slate-500">
          {selectedAquariums.length > 0
            ? `נבחרו ${selectedAquariums.length} אקווריומים להדפסה משותפת (גודל כל תווית 8×5 ס״מ • עד 10 תוויות בדף A4 עם קווי גזירה).`
            : 'סמנו מספר אקווריומים בתיבות הסימון למטה כדי להדפיס עד 10 תוויות QR (8×5 ס״מ) על דף A4 אחד עם מרווח וקווי גזירה מקווקווים.'}
        </p>
      </div>

      {/* Filters Card */}
      <section className="card p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש לפי שם, מיקום, תיאור, תכולה או אחראי..."
              className="input-field pr-10"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="סינון לפי סטטוס אקווריום"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'closed')
              }
              className="input-field"
            >
              <option value="all">כל הסטטוסים</option>
              <option value="active">פעילים בלבד</option>
              <option value="closed">לא פעילים (ארכיון)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="סינון לפי מיקום או חממה"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="input-field"
            >
              <option value="all">כל המיקומים</option>
              <option value="__none__">ללא מיקום מוגדר</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="סינון לפי ייעוד"
              value={purposeFilter}
              onChange={(e) => setPurposeFilter(e.target.value)}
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

          <div className="md:col-span-2">
            <select
              aria-label="סינון לפי תלמיד אחראי"
              value={leadFilter}
              onChange={(e) => setLeadFilter(e.target.value)}
              className="input-field"
            >
              <option value="all">כל התלמידים האחראים</option>
              {studentFilterOptions.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.display_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="admin-aq-cohort-filter"
                className="inline-flex items-center gap-1 font-bold text-slate-700"
              >
                <GraduationCap className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                מחזור סיום:
              </label>
              <select
                id="admin-aq-cohort-filter"
                aria-label="סינון אקווריומים לפי מחזור סיום"
                value={cohortFilter}
                onChange={(e) => setCohortFilter(e.target.value)}
                className="input-field w-auto py-1.5 text-xs"
              >
                <option value="all">כל המחזורים</option>
                {GRADUATION_YEARS.map((year) => (
                  <option key={year} value={String(year)}>
                    מחזור {year}
                  </option>
                ))}
                <option value="__none__">ללא שנת סיום</option>
              </select>
            </div>

            {cohortFilter !== 'all' && cohortFilter !== '__none__' && (
              <button
                type="button"
                onClick={selectAllCohortAquariums}
                disabled={cohortAquariumIds.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-900 shadow-sm transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckSquare className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                בחר את כל אקווריומי מחזור {cohortFilter} ({cohortAquariumIds.length})
              </button>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={onlyOpenIssues}
                onChange={(e) => setOnlyOpenIssues(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <span>הצג רק אקווריומים עם תקלה פתוחה / בטיפול</span>
            </label>
          </div>
          <span className="text-slate-500">
            מציג {filteredAquariums.length} מתוך {aquariums.length} אקווריומים
          </span>
        </div>
      </section>

      {/* Aquariums Table */}
      <section className="card overflow-hidden">
        {filteredAquariums.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Fish className="h-6 w-6 text-teal-600" aria-hidden="true" />}
              title="לא נמצאו אקווריומים"
              description="נסו לשנות את מסנני החיפוש או צרו אקווריום חדש."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600">
                <tr>
                  <th scope="col" className="w-10 px-3 py-3.5 text-center">
                    <button
                      type="button"
                      onClick={toggleSelectAllFiltered}
                      aria-label={
                        allFilteredSelected
                          ? 'ביטול בחירת כל האקווריומים המוצגים'
                          : 'בחירת כל האקווריומים המוצגים'
                      }
                      className="inline-flex items-center justify-center rounded p-1 text-slate-600 hover:bg-slate-200"
                    >
                      {allFilteredSelected ? (
                        <CheckSquare className="h-4 w-4 text-teal-700" aria-hidden="true" />
                      ) : (
                        <Square className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    זיהוי וייעוד
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    אחראי וקבוצה
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    לוח טיפולים
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    סטטוס ותקלות
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    פעולות ניהול
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredAquariums.map((aq) => {
                  const isSelected = selectedIds.includes(aq.id);
                  const openIssuesCount = openIssuesCountByAquarium[aq.id] ?? 0;
                  const leadName =
                    usersById[aq.lead_student_id]?.display_name || 'לא משויך';
                  const otherMembers = aq.member_ids
                    .filter((uid) => uid !== aq.lead_student_id)
                    .map((uid) => usersById[uid]?.display_name || 'משתמש');
                  const teacherNames = (aq.teacher_ids ?? [])
                    .map((uid) => usersById[uid]?.display_name || 'מורה')
                    .filter(Boolean);

                  return (
                    <tr
                      key={aq.id}
                      className={`transition hover:bg-slate-50/80 ${
                        isSelected ? 'bg-teal-50/40' : ''
                      }`}
                    >
                      <td className="px-3 py-3.5 text-center align-top">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(aq.id)}
                          aria-label={`בחירת ${aq.code_or_name} להדפסת קוד QR`}
                          className="mt-1 h-4 w-4 cursor-pointer rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                        />
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-start gap-3">
                          {aq.photo_data_url ? (
                            <button
                              type="button"
                              onClick={() => setPreviewPhotoAquarium(aq)}
                              aria-label={`הגדלת תמונת ${aq.code_or_name}`}
                              className="shrink-0 overflow-hidden rounded-lg border border-slate-200 transition hover:border-teal-400 hover:shadow-sm"
                            >
                              <img
                                src={aq.photo_data_url}
                                alt={`תמונת ${aq.code_or_name}`}
                                className="h-11 w-11 aspect-square object-cover"
                              />
                            </button>
                          ) : (
                            <span
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400"
                              aria-hidden="true"
                            >
                              <Fish className="h-5 w-5" />
                            </span>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/aquariums/${aq.id}`}
                                className="font-bold text-slate-900 hover:text-teal-700 hover:underline"
                              >
                                {aq.code_or_name}
                              </Link>
                              {aq.purpose && <PurposeBadge purpose={aq.purpose} />}
                              {aq.location && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                                  <MapPin className="h-3 w-3 text-teal-700" aria-hidden="true" />
                                  {aq.location}
                                </span>
                              )}
                              {aq.needs_holiday_care && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                                  <CalendarClock className="h-3 w-3 text-amber-700" aria-hidden="true" />
                                  כולל שבתות וחגים
                                </span>
                              )}
                            </div>
                            {aq.description && (
                              <p className="mt-1 line-clamp-2 max-w-xs text-xs text-slate-500">
                                {aq.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <p className="text-xs font-bold text-slate-900">
                          אחראי: {leadName}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {otherMembers.length > 0
                            ? `קבוצה (${otherMembers.length}): ${otherMembers.slice(0, 3).join(', ')}${
                                otherMembers.length > 3 ? ` +${otherMembers.length - 3}` : ''
                              }`
                            : 'ללא חברים נוספים'}
                        </p>
                        {teacherNames.length > 0 && (
                          <p className="mt-1 inline-flex flex-wrap items-center gap-1 rounded-md bg-teal-50/90 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
                            <UserCheck className="h-3 w-3 shrink-0 text-teal-700" aria-hidden="true" />
                            <span>
                              מורים מלווים: {teacherNames.slice(0, 3).join(', ')}
                              {teacherNames.length > 3 ? ` +${teacherNames.length - 3}` : ''}
                            </span>
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-block rounded-lg bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-900">
                            {aq.action_type}
                          </span>
                          {getAquariumDailyFeedingsCount(aq) > 1 && (
                            <span className="inline-block rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-900">
                              {getAquariumDailyFeedingsCount(aq)} האכלות ביום
                            </span>
                          )}
                          {aq.requires_temp_check && (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-900">
                              <Thermometer className="h-3 w-3 text-rose-600" aria-hidden="true" />
                              <span>
                                בדיקת טמפ׳
                                {formatTempRangeLabel(aq.temp_min_c, aq.temp_max_c)
                                  ? ` (${formatTempRangeLabel(aq.temp_min_c, aq.temp_max_c)})`
                                  : ''}
                              </span>
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-700">
                          <span className="font-semibold text-slate-900">ימי האכלה:</span>{' '}
                          {formatScheduleDaysHebrew(aq.schedule_days, true)}
                          {aq.needs_holiday_care ? ' • כולל שבתות וחגים' : ''}
                        </p>
                        {aq.cleaning_days && aq.cleaning_days.length > 0 && (
                          <p className="mt-0.5 text-xs text-cyan-900">
                            <span className="font-semibold">ימי ניקוי:</span>{' '}
                            {formatScheduleDaysHebrew(aq.cleaning_days, true)}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-400">
                          {formatWeeklyFrequencyHebrew(aq.schedule_days)}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-col items-start gap-1.5">
                          <AquariumStatusBadge status={aq.status} />
                          {openIssuesCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              {openIssuesCount === 1
                                ? 'תקלה פתוחה אחת'
                                : `${openIssuesCount} תקלות פתוחות`}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(aq)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            עריכה
                          </button>

                          <Link
                            to={`/aquariums/${aq.id}/qr`}
                            aria-label={`הדפסת קוד QR עבור ${aq.code_or_name}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100"
                          >
                            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                            הדפסת QR
                          </Link>

                          <Link
                            to={`/aquariums/new?duplicateFrom=${aq.id}`}
                            aria-label={`שכפול אקווריום ${aq.code_or_name}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-800 transition hover:bg-indigo-100"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            שכפול
                          </Link>

                          <Link
                            to={`/aquariums/${aq.id}/history`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                          >
                            <History className="h-3.5 w-3.5" aria-hidden="true" />
                            היסטוריה
                          </Link>

                          {aq.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({ type: 'close', aquarium: aq })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
                            >
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                              סגירה כפויה
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({ type: 'reopen', aquarium: aq })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              פתיחה מחדש
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({ type: 'delete', aquarium: aq })
                            }
                            aria-label={`מחיקת ${aq.code_or_name}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            מחיקה
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Admin Override Edit Aquarium Modal */}
      <Modal
        isOpen={Boolean(editingAquarium && editForm)}
        onClose={() => {
          if (!savingEdit) {
            setEditingAquarium(null);
            setEditForm(null);
          }
        }}
        title={
          editingAquarium
            ? `עריכת מנהל: ${editingAquarium.code_or_name}`
            : 'עריכת אקווריום'
        }
        subtitle="עריכה מלאה של פרטי האקווריום, ימי הטיפול, התלמיד האחראי והרכב הקבוצה"
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => {
                setEditingAquarium(null);
                setEditForm(null);
              }}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => void saveEdit(true)}
              className="btn-secondary border-teal-300 bg-teal-50 py-2 text-teal-900 hover:bg-teal-100"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              {savingEdit ? 'שומר...' : 'שמירה והדפסת QR'}
            </button>
            <button
              type="submit"
              form="admin-edit-aquarium-form"
              disabled={savingEdit}
              className="btn-primary py-2"
            >
              {savingEdit ? 'שומר שינויים...' : 'שמירת שינויים'}
            </button>
          </>
        }
      >
        {editForm && (
          <form
            id="admin-edit-aquarium-form"
            onSubmit={handleSaveEdit}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="admin-aq-name" className="label-field">
                  שם / מזהה אקווריום *
                </label>
                <input
                  id="admin-aq-name"
                  type="text"
                  required
                  value={editForm.code_or_name}
                  onChange={(e) =>
                    setEditForm({ ...editForm, code_or_name: e.target.value })
                  }
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="admin-aq-purpose" className="label-field">
                  ייעוד
                </label>
                <select
                  id="admin-aq-purpose"
                  value={editForm.purpose}
                  onChange={(e) =>
                    setEditForm({ ...editForm, purpose: e.target.value })
                  }
                  className="input-field"
                >
                  {availablePurposes.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="admin-aq-lead" className="label-field">
                תלמיד אחראי *
              </label>
              <select
                id="admin-aq-lead"
                value={editForm.lead_student_id}
                onChange={(e) => handleLeadChange(e.target.value)}
                className="input-field"
              >
                <option value="">בחרו תלמיד אחראי...</option>
                {availableLeadStudentsForEdit.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.display_name} ({u.email || 'ללא דוא״ל'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="admin-aq-location" className="label-field">
                  מיקום / חממה
                </label>
                <select
                  id="admin-aq-location"
                  value={editForm.location}
                  onChange={(e) =>
                    setEditForm({ ...editForm, location: e.target.value })
                  }
                  className="input-field"
                >
                  <option value="">ללא מיקום מוגדר</option>
                  {availableLocations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="admin-aq-daily-feedings" className="label-field">
                  מספר האכלות ביום
                </label>
                <select
                  id="admin-aq-daily-feedings"
                  value={editForm.daily_feedings_count}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      daily_feedings_count: Number(e.target.value),
                    })
                  }
                  className="input-field"
                >
                  {DAILY_FEEDINGS_OPTIONS.map((count) => (
                    <option key={count} value={count}>
                      {count === 1 ? '1 (פעם ביום)' : `${count} האכלות ביום`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Aquarium Square Photo Editor */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <span className="block text-sm font-bold text-slate-800">
                צילום האקווריום (ריבוע)
              </span>
              <div className="flex flex-wrap items-center gap-4">
                {editForm.photo_data_url ? (
                  <img
                    src={editForm.photo_data_url}
                    alt="תצוגה מקדימה של תמונת האקווריום"
                    className="h-24 w-24 shrink-0 rounded-2xl border border-slate-200 aspect-square object-cover shadow-sm"
                  />
                ) : (
                  <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-slate-400">
                    <Fish className="h-7 w-7" aria-hidden="true" />
                    <span className="mt-1 text-[10px] font-semibold">ללא תמונה</span>
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-2">
                  <label className="btn-secondary inline-flex cursor-pointer py-2 text-xs">
                    <Camera className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    <span>
                      {photoCompressing
                        ? 'מעבד תמונה...'
                        : editForm.photo_data_url
                          ? 'החלפת / העלאת תמונה'
                          : 'העלאת תמונת אקווריום'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={photoCompressing || savingEdit}
                      onChange={handlePhotoFileChange}
                      className="sr-only"
                    />
                  </label>
                  <p className="text-[11px] text-slate-500">
                    התמונה תיחתך אוטומטית לריבוע ותוצג לזיהוי מהיר בכל הרשימות.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="admin-aq-desc" className="label-field">
                תיאור קצר
              </label>
              <textarea
                id="admin-aq-desc"
                rows={2}
                value={editForm.description}
                onChange={(e) =>
                  setEditForm({ ...editForm, description: e.target.value })
                }
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="admin-aq-contents" className="label-field">
                תכולה (דגים / אורגניזמים / ציוד)
              </label>
              <textarea
                id="admin-aq-contents"
                rows={2}
                value={editForm.contents}
                onChange={(e) =>
                  setEditForm({ ...editForm, contents: e.target.value })
                }
                className="input-field"
              />
            </div>

            {/* Feeding Plan Editor */}
            <div className="rounded-2xl border border-teal-200/80 bg-teal-50/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Utensils className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  תפריט האכלה (מזון וכמות)
                </span>
                <button
                  type="button"
                  disabled={editForm.feeding_plan.length >= MAX_FEEDING_PLAN_ITEMS}
                  onClick={handleAddFeedingRow}
                  className="inline-flex items-center gap-1 rounded-xl border border-teal-300 bg-white px-2.5 py-1.5 text-xs font-bold text-teal-800 shadow-sm transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  הוספת שורת מזון
                </button>
              </div>

              {editForm.feeding_plan.length === 0 ? (
                <p className="rounded-xl border border-dashed border-teal-200 bg-white/70 px-3 py-3 text-center text-xs text-slate-500">
                  טרם הוגדר תפריט האכלה. לחצו על &ldquo;הוספת שורת מזון&rdquo; כדי להוסיף
                  מזון וכמות.
                </p>
              ) : (
                <div className="space-y-2">
                  {editForm.feeding_plan.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="sm:col-span-6">
                        <label
                          htmlFor={`admin-feed-food-${idx}`}
                          className="mb-1 block text-xs font-semibold text-slate-700"
                        >
                          מזון
                        </label>
                        <input
                          id={`admin-feed-food-${idx}`}
                          type="text"
                          maxLength={120}
                          value={row.food}
                          onChange={(e) =>
                            handleUpdateFeedingRow(idx, 'food', e.target.value)
                          }
                          placeholder="לדוגמה: כופתיות 2 מ״מ / ארטמיה"
                          className="input-field py-2 text-xs"
                        />
                      </div>

                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`admin-feed-amount-${idx}`}
                          className="mb-1 block text-xs font-semibold text-slate-700"
                        >
                          כמות
                        </label>
                        <input
                          id={`admin-feed-amount-${idx}`}
                          type="text"
                          maxLength={80}
                          value={row.amount}
                          onChange={(e) =>
                            handleUpdateFeedingRow(idx, 'amount', e.target.value)
                          }
                          placeholder="לדוגמה: כפית אחת / 2 גרם"
                          className="input-field py-2 text-xs"
                        />
                      </div>

                      <div className="flex justify-end sm:col-span-1">
                        <button
                          type="button"
                          onClick={() => handleRemoveFeedingRow(idx)}
                          aria-label={`הסרת שורת מזון ${idx + 1}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-100"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-slate-500">
                ניתן להגדיר עד {MAX_FEEDING_PLAN_ITEMS} שורות. שורות ריקות יוסרו אוטומטית
                בשמירה.
              </p>
            </div>

            {/* Feeding Schedule Days */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-700">
                  ימי האכלה בשבוע
                </span>
                <span className="text-xs font-bold text-teal-700">
                  {formatWeeklyFrequencyHebrew(editForm.schedule_days)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {HEBREW_DAYS.map((dayName, dayIndex) => {
                  const active = editForm.schedule_days.includes(dayIndex);
                  return (
                    <button
                      key={dayName}
                      type="button"
                      onClick={() => handleToggleDay(dayIndex)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {dayName}
                    </button>
                  );
                })}
              </div>

              <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/50 p-3 text-xs">
                <input
                  type="checkbox"
                  checked={editForm.needs_holiday_care}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      needs_holiday_care: e.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-700 focus:ring-amber-500"
                />
                <span>
                  <strong className="block font-bold text-amber-950">
                    כולל שבתות וחגים (תורן)
                  </strong>
                  <span className="mt-0.5 block text-amber-900/80">
                    אקווריומים המתוכננים לשישי/שבת או מסומנים כאן מוצגים אוטומטית למשתמשים
                    בתפקיד תורן סופ״ש וחגים.
                  </span>
                </span>
              </label>
            </div>

            {/* Cleaning Schedule Days */}
            <div className="rounded-2xl border border-cyan-200/80 bg-cyan-50/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800">
                  <Sparkles className="h-4 w-4 text-cyan-700" aria-hidden="true" />
                  ימי ניקוי (אופציונלי)
                </span>
                <span className="text-xs font-bold text-cyan-800">
                  {editForm.cleaning_days.length > 0
                    ? formatScheduleDaysHebrew(editForm.cleaning_days, true)
                    : 'לא נבחרו ימי ניקוי'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {HEBREW_DAYS.map((dayName, dayIndex) => {
                  const day = dayIndex as DayOfWeek;
                  const active = editForm.cleaning_days.includes(day);
                  return (
                    <button
                      key={`clean-${dayName}`}
                      type="button"
                      onClick={() => handleToggleCleaningDay(day)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'border-cyan-600 bg-cyan-600 text-white shadow-sm'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {dayName}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Temperature Check Toggle & Optional Safe Range */}
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs space-y-3">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={editForm.requires_temp_check}
                  onChange={(e) =>
                    setEditForm({ ...editForm, requires_temp_check: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-rose-400 text-rose-600 focus:ring-rose-500"
                />
                <div>
                  <div className="flex items-center gap-1.5 font-extrabold text-rose-950">
                    <Thermometer className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                    <span>מיכל שדורש בדיקת טמפרטורה</span>
                  </div>
                  <p className="mt-0.5 text-rose-900/80">
                    מחייב הזנת טמפרטורה (°C) בכל תיעוד האכלה ומופיע על תווית ה-QR המודפסת.
                  </p>
                </div>
              </label>

              {editForm.requires_temp_check && (
                <div className="space-y-2 border-t border-rose-200/80 pt-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="admin-aq-temp-min"
                        className="mb-1 block text-xs font-bold text-rose-950"
                      >
                        טמפרטורה מינימלית (°C)
                      </label>
                      <input
                        id="admin-aq-temp-min"
                        type="number"
                        step="0.1"
                        min={MIN_ALLOWED_TEMP_C}
                        max={MAX_ALLOWED_TEMP_C}
                        inputMode="decimal"
                        dir="ltr"
                        value={editForm.temp_min_c}
                        onChange={(e) =>
                          setEditForm({ ...editForm, temp_min_c: e.target.value })
                        }
                        placeholder="לדוגמה: 24"
                        className="input-field bg-white py-2 text-xs text-left"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-aq-temp-max"
                        className="mb-1 block text-xs font-bold text-rose-950"
                      >
                        טמפרטורה מקסימלית (°C)
                      </label>
                      <input
                        id="admin-aq-temp-max"
                        type="number"
                        step="0.1"
                        min={MIN_ALLOWED_TEMP_C}
                        max={MAX_ALLOWED_TEMP_C}
                        inputMode="decimal"
                        dir="ltr"
                        value={editForm.temp_max_c}
                        onChange={(e) =>
                          setEditForm({ ...editForm, temp_max_c: e.target.value })
                        }
                        placeholder="לדוגמה: 26"
                        className="input-field bg-white py-2 text-xs text-left"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-rose-900/80">
                    אופציונלי — מדידה החורגת מהטווח תסומן באדום ותשלח התראה מיידית למורים
                    ולמנהלים.
                  </p>
                </div>
              )}
            </div>

            {/* Supervising Teachers Checklist */}
            <div className="rounded-2xl border border-teal-200/80 bg-teal-50/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800">
                  <UserCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  מורים מלווים ({editForm.teacher_ids.length}/{MAX_AQUARIUM_TEACHERS})
                </span>
              </div>
              {availableTeachers.length === 0 ? (
                <p className="rounded-xl border border-dashed border-teal-200 bg-white/70 px-3 py-3 text-center text-xs text-slate-500">
                  לא נמצאו מורים פעילים במערכת.
                </p>
              ) : (
                <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                  {availableTeachers.map((teacher) => {
                    const checked = editForm.teacher_ids.includes(teacher.uid);
                    return (
                      <label
                        key={teacher.uid}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                          checked
                            ? 'border-teal-300 bg-white font-semibold text-slate-900'
                            : 'border-transparent hover:bg-white/80 text-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleTeacher(teacher.uid)}
                            className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                          />
                          <span>{teacher.display_name}</span>
                          <RoleBadge role={teacher.role} />
                        </div>
                        <span dir="ltr" className="font-mono text-[11px] text-slate-400">
                          {teacher.email}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Group Members Checklist */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800">
                  <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  חברי הקבוצה המורשים ({editForm.member_ids.length})
                </span>
              </div>
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="סינון משתמשים להוספה או הסרה..."
                className="input-field py-2 text-xs"
              />
              <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                {filteredUsersForEdit.map((u) => {
                  const isLead = u.uid === editForm.lead_student_id;
                  const isMember = isLead || editForm.member_ids.includes(u.uid);
                  return (
                    <label
                      key={u.uid}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                        isMember
                          ? 'border-teal-200 bg-white font-semibold text-slate-900'
                          : 'border-transparent hover:bg-white/80 text-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isMember}
                          disabled={isLead}
                          onChange={() => handleToggleMember(u.uid)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500 disabled:opacity-70"
                        />
                        <span>{u.display_name}</span>
                        {isLead && (
                          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-900">
                            תלמיד אחראי
                          </span>
                        )}
                        {!u.is_active && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            מושבת
                          </span>
                        )}
                      </div>
                      <span dir="ltr" className="font-mono text-[11px] text-slate-400">
                        {u.email}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Full-Size Aquarium Photo Preview Modal */}
      <Modal
        isOpen={Boolean(previewPhotoAquarium?.photo_data_url)}
        onClose={() => setPreviewPhotoAquarium(null)}
        title={
          previewPhotoAquarium
            ? `תמונת אקווריום: ${previewPhotoAquarium.code_or_name}`
            : 'תמונת אקווריום'
        }
        subtitle={
          previewPhotoAquarium?.location
            ? `מיקום: ${previewPhotoAquarium.location}`
            : undefined
        }
        maxWidthClass="max-w-xl"
        footer={
          <button
            type="button"
            onClick={() => setPreviewPhotoAquarium(null)}
            className="btn-secondary py-2"
          >
            סגירה
          </button>
        }
      >
        {previewPhotoAquarium?.photo_data_url && (
          <div className="flex items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-950/5 p-2">
            <img
              src={previewPhotoAquarium.photo_data_url}
              alt={`תמונת ${previewPhotoAquarium.code_or_name}`}
              className="max-h-[65vh] w-full max-w-md aspect-square rounded-xl object-cover"
            />
          </div>
        )}
      </Modal>

      {/* Confirm Close / Reopen / Delete Modal */}
      <Modal
        isOpen={Boolean(confirmAction)}
        onClose={() => {
          if (!actionBusy) setConfirmAction(null);
        }}
        title={
          confirmAction?.type === 'close'
            ? 'אישור סגירה כפויה של אקווריום'
            : confirmAction?.type === 'reopen'
              ? 'אישור פתיחה מחדש של אקווריום'
              : 'אישור מחיקת אקווריום לצמיתות'
        }
        footer={
          <>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmAction(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleExecuteConfirmAction}
              className={
                confirmAction?.type === 'reopen' ? 'btn-primary py-2' : 'btn-danger py-2'
              }
            >
              {actionBusy
                ? 'מבצע...'
                : confirmAction?.type === 'close'
                  ? 'סגירת אקווריום'
                  : confirmAction?.type === 'reopen'
                    ? 'פתיחה מחדש'
                    : 'מחיקה לצמיתות'}
            </button>
          </>
        }
      >
        {confirmAction && (
          <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
            {confirmAction.type === 'close' && (
              <>
                <p>
                  האם לסגור את האקווריום{' '}
                  <span className="font-bold text-slate-900">
                    {confirmAction.aquarium.code_or_name}
                  </span>
                  ?
                </p>
                <p className="text-xs text-slate-500">
                  האקווריום יוסר מיידית מרשימת הטיפולים היומית. כל ההיסטוריה תישמר לקריאה
                  בלבד, וסריקת קוד ה-QR שלו תציג הודעה שהפעילות הסתיימה.
                </p>
              </>
            )}

            {confirmAction.type === 'reopen' && (
              <>
                <p>
                  האם לפתוח מחדש את האקווריום{' '}
                  <span className="font-bold text-slate-900">
                    {confirmAction.aquarium.code_or_name}
                  </span>
                  ?
                </p>
                <p className="text-xs text-slate-500">
                  האקווריום יחזור לסטטוס פעיל ויופיע שוב בלוח הטיפולים היומי בהתאם לימי
                  הטיפול המוגדרים לו.
                </p>
              </>
            )}

            {confirmAction.type === 'delete' && (
              <>
                <p className="font-bold text-rose-800">
                  פעולה זו אינה הפיכה! האם למחוק את האקווריום &ldquo;
                  {confirmAction.aquarium.code_or_name}&rdquo;?
                </p>
                <p className="text-xs text-slate-600">
                  אם מדובר בניסוי שהסתיים וברצונכם לשמור את ההיסטוריה, מומלץ לבחור ב
                  &ldquo;סגירה כפויה&rdquo; במקום מחיקה.
                </p>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Bulk Status Rollover Confirmation Modal */}
      <Modal
        isOpen={Boolean(bulkStatusConfirm)}
        onClose={() => {
          if (!bulkBusy) setBulkStatusConfirm(null);
        }}
        title={
          bulkStatusConfirm === 'closed'
            ? 'אישור העברה מרוכזת ללא פעיל'
            : 'אישור הפעלה מרוכזת של אקווריומים'
        }
        footer={
          <>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setBulkStatusConfirm(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleExecuteBulkStatus()}
              className={
                bulkStatusConfirm === 'closed' ? 'btn-danger py-2' : 'btn-primary py-2'
              }
            >
              {bulkBusy
                ? 'מעדכן...'
                : bulkStatusConfirm === 'closed'
                  ? `העברה ללא פעיל (${selectedActiveCount})`
                  : `הפעלה מחדש (${selectedClosedCount})`}
            </button>
          </>
        }
      >
        {bulkStatusConfirm && (
          <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
            {bulkStatusConfirm === 'closed' ? (
              <>
                <p>
                  האם להעביר{' '}
                  <span className="font-bold text-slate-900">
                    {selectedActiveCount} אקווריומים פעילים
                  </span>{' '}
                  (מתוך {selectedIds.length} שנבחרו) לסטטוס{' '}
                  <span className="font-bold text-amber-900">לא פעיל (ארכיון)</span>?
                </p>
                <p className="text-xs text-slate-500">
                  האקווריומים יוסרו מרשימת הטיפולים היומית ומהתזכורות, וכל היסטוריית
                  ההאכלות והמדידות שלהם תישמר לקריאה בלבד.
                </p>
              </>
            ) : (
              <>
                <p>
                  האם להחזיר{' '}
                  <span className="font-bold text-slate-900">
                    {selectedClosedCount} אקווריומים סגורים
                  </span>{' '}
                  (מתוך {selectedIds.length} שנבחרו) לסטטוס{' '}
                  <span className="font-bold text-emerald-800">פעיל</span>?
                </p>
                <p className="text-xs text-slate-500">
                  האקווריומים יחזרו להופיע בלוח הטיפולים היומי בהתאם לימי ההאכלה שלהם.
                </p>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Bulk Reassign Ownership Modal */}
      <Modal
        isOpen={reassignModalOpen}
        onClose={() => {
          if (!bulkBusy) setReassignModalOpen(false);
        }}
        title="העברת בעלות מרוכזת"
        subtitle={`עדכון התלמיד האחראי והקבוצה עבור ${selectedActiveCount} אקווריומים פעילים שנבחרו`}
        maxWidthClass="max-w-xl"
        footer={
          <>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setReassignModalOpen(false)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="submit"
              form="admin-bulk-reassign-form"
              disabled={bulkBusy || !reassignLeadId || selectedActiveCount === 0}
              className="btn-primary py-2"
            >
              {bulkBusy
                ? 'מעביר בעלות...'
                : `העברת בעלות (${selectedActiveCount} פעילים)`}
            </button>
          </>
        }
      >
        <form
          id="admin-bulk-reassign-form"
          onSubmit={handleExecuteBulkReassign}
          className="space-y-4"
        >
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-950 leading-relaxed">
            <p className="font-bold">
              נבחרו {selectedIds.length} אקווריומים ({selectedActiveCount} פעילים
              {selectedClosedCount > 0 ? `, ${selectedClosedCount} סגורים` : ''}).
            </p>
            <p className="mt-0.5 text-indigo-900/80">
              העברת הבעלות תחול על האקווריומים הפעילים בלבד כדי לשמור על תיעוד היסטורי
              מדויק באקווריומים סגורים (ארכיון).
            </p>
          </div>

          <div>
            <label htmlFor="bulk-reassign-lead" className="label-field">
              תלמיד אחראי חדש (פעיל) *
            </label>
            <select
              id="bulk-reassign-lead"
              required
              value={reassignLeadId}
              onChange={(e) => handleReassignLeadChange(e.target.value)}
              className="input-field"
            >
              <option value="">בחרו תלמיד אחראי חדש...</option>
              {activeStudentsForReassign.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.display_name}
                  {u.graduation_year ? ` (מחזור ${u.graduation_year})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800">
                <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
                חברי קבוצה נוספים (אופציונלי — {reassignMemberIds.length} נבחרו)
              </span>
            </div>
            <input
              type="search"
              value={reassignMemberSearch}
              onChange={(e) => setReassignMemberSearch(e.target.value)}
              placeholder="חיפוש תלמידים פעילים להוספה לקבוצה..."
              className="input-field py-2 text-xs"
            />
            <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
              {filteredActiveStudentsForReassign.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500">
                  לא נמצאו תלמידים פעילים התואמים לחיפוש.
                </p>
              ) : (
                filteredActiveStudentsForReassign.map((u) => {
                  const isLead = u.uid === reassignLeadId;
                  const isMember = isLead || reassignMemberIds.includes(u.uid);
                  return (
                    <label
                      key={u.uid}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                        isMember
                          ? 'border-teal-200 bg-white font-semibold text-slate-900'
                          : 'border-transparent text-slate-600 hover:bg-white/80'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isMember}
                          disabled={isLead}
                          onChange={() => handleToggleReassignMember(u.uid)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500 disabled:opacity-70"
                        />
                        <span>{u.display_name}</span>
                        {u.graduation_year && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            מחזור {u.graduation_year}
                          </span>
                        )}
                        {isLead && (
                          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-900">
                            תלמיד אחראי
                          </span>
                        )}
                      </div>
                      <span dir="ltr" className="font-mono text-[11px] text-slate-400">
                        {u.email}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
