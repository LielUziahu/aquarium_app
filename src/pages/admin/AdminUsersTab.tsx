import React, { useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  MailPlus,
  Pencil,
  Search,
  Shield,
  ShieldAlert,
  Smartphone,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  GRADUATION_YEARS,
  ROLE_LABELS_HE,
  STAFF_GRADUATION_YEAR,
  type Aquarium,
  type GraduationYear,
  type SystemSettings,
  type User,
  type UserRole,
} from '../../types/models';
import {
  addPreapprovedEmail,
  bulkSetUsersActiveStatus,
  hasInvalidHebrewNameChars,
  HEBREW_NAME_ERROR_HE,
  isBootstrapAdminEmail,
  isValidGraduationYear,
  isValidHebrewNamePart,
  removePreapprovedEmail,
  setUserActiveStatus,
  translateFirestoreError,
  updateUserFullName,
  updateUserRole,
  type PreapprovedEmailListKey,
} from '../../services';
import { formatIsraelShortDate } from '../../utils/israelTime';
import {
  EmptyState,
  Modal,
  RoleBadge,
  useToast,
} from '../../components/common';

interface AdminUsersTabProps {
  users: User[];
  aquariums: Aquarium[];
  settings: SystemSettings;
  currentAdmin: User;
}

export function AdminUsersTab({
  users,
  aquariums,
  settings,
  currentAdmin,
}: AdminUsersTabProps) {
  const { showToast } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [graduationYearFilter, setGraduationYearFilter] = useState<string>('all');

  const [busyUserIds, setBusyUserIds] = useState<Record<string, boolean>>({});
  const [confirmToggleUser, setConfirmToggleUser] = useState<User | null>(null);

  // Graduation cohorts accordion + bulk action confirmation
  const [expandedCohorts, setExpandedCohorts] = useState<Record<string, boolean>>({});
  const [confirmCohortAction, setConfirmCohortAction] = useState<{
    cohortKey: string;
    label: string;
    isActive: boolean;
    targetUsers: User[];
  } | null>(null);
  const [cohortActionBusy, setCohortActionBusy] = useState(false);

  // Edit user full name & graduation year modal
  const [editingNameUser, setEditingNameUser] = useState<User | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editGraduationYear, setEditGraduationYear] = useState('');
  const [editNameError, setEditNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  const firstHasInvalidChars = hasInvalidHebrewNameChars(editFirstName);
  const lastHasInvalidChars = hasInvalidHebrewNameChars(editLastName);

  const openEditNameModal = (user: User) => {
    let initialFirst = user.first_name?.trim() ?? '';
    let initialLast = user.last_name?.trim() ?? '';
    if (!initialFirst && !initialLast && user.display_name) {
      const parts = user.display_name.trim().split(/\s+/);
      initialFirst = parts[0] ?? '';
      initialLast = parts.slice(1).join(' ');
    }
    setEditingNameUser(user);
    setEditFirstName(initialFirst);
    setEditLastName(initialLast);
    setEditGraduationYear(
      isValidGraduationYear(user.graduation_year) ? String(user.graduation_year) : ''
    );
    setEditNameError(null);
  };

  const handleSaveUserName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNameUser) return;
    if (!isValidHebrewNamePart(editFirstName) || !isValidHebrewNamePart(editLastName)) {
      setEditNameError(HEBREW_NAME_ERROR_HE);
      return;
    }

    const cleanFirst = editFirstName.trim().replace(/\s+/g, ' ');
    const cleanLast = editLastName.trim().replace(/\s+/g, ' ');
    const trimmedYear = editGraduationYear.trim();
    const parsedGraduationYear: GraduationYear | null = !trimmedYear
      ? null
      : trimmedYear === STAFF_GRADUATION_YEAR
        ? STAFF_GRADUATION_YEAR
        : (Number(trimmedYear) as GraduationYear);
    if (parsedGraduationYear !== null && !isValidGraduationYear(parsedGraduationYear)) {
      setEditNameError('שנת סיום הלימודים חייבת להיות בין 2027 ל-2032 או "צוות".');
      return;
    }

    setEditNameError(null);
    setSavingName(true);
    try {
      await updateUserFullName(
        editingNameUser.uid,
        cleanFirst,
        cleanLast,
        parsedGraduationYear
      );
      showToast(
        `פרטי המשתמש עודכנו בהצלחה ל-"${cleanFirst} ${cleanLast}"${
          parsedGraduationYear === STAFF_GRADUATION_YEAR
            ? ' (צוות)'
            : parsedGraduationYear
              ? ` (מחזור ${parsedGraduationYear})`
              : ''
        }`,
        'success'
      );
      setEditingNameUser(null);
    } catch (err) {
      const message = translateFirestoreError(err, 'שגיאה בעדכון פרטי המשתמש.');
      setEditNameError(message);
      showToast(message, 'error');
    } finally {
      setSavingName(false);
    }
  };

  // Pre-approved email inputs
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newDutyEmail, setNewDutyEmail] = useState('');
  const [busyPreapprove, setBusyPreapprove] = useState<string | null>(null);

  const aquariumsByUserId = useMemo(() => {
    const map: Record<string, { lead: Aquarium[]; member: Aquarium[] }> = {};
    for (const aq of aquariums) {
      if (aq.status !== 'active') continue;
      for (const uid of aq.member_ids) {
        if (!map[uid]) {
          map[uid] = { lead: [], member: [] };
        }
        if (aq.lead_student_id === uid) {
          map[uid].lead.push(aq);
        } else {
          map[uid].member.push(aq);
        }
      }
    }
    return map;
  }, [aquariums]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.is_active) return false;
      if (statusFilter === 'inactive' && u.is_active) return false;
      if (graduationYearFilter !== 'all') {
        if (graduationYearFilter === 'none') {
          if (isValidGraduationYear(u.graduation_year)) return false;
        } else if (graduationYearFilter === STAFF_GRADUATION_YEAR) {
          if (u.graduation_year !== STAFF_GRADUATION_YEAR) return false;
        } else {
          if (u.graduation_year !== Number(graduationYearFilter)) return false;
        }
      }
      if (q) {
        const matchesName = u.display_name.toLowerCase().includes(q);
        const matchesEmail = u.email.toLowerCase().includes(q);
        if (!matchesName && !matchesEmail) return false;
      }
      return true;
    });
  }, [users, searchQuery, roleFilter, statusFilter, graduationYearFilter]);

  const graduationCohorts = useMemo(() => {
    const cohortEligible = users.filter((u) => u.role === 'student');

    const groups: Array<{
      key: string;
      year: number | null;
      label: string;
      shortLabel: string;
      members: User[];
      activeMembers: User[];
      inactiveMembers: User[];
    }> = GRADUATION_YEARS.map((year) => {
      const members = cohortEligible.filter((u) => u.graduation_year === year);
      return {
        key: String(year),
        year,
        label: `מחזור סיום ${year}`,
        shortLabel: `מחזור ${year}`,
        members,
        activeMembers: members.filter((u) => u.is_active),
        inactiveMembers: members.filter((u) => !u.is_active),
      };
    });

    const unassigned = cohortEligible.filter(
      (u) => !isValidGraduationYear(u.graduation_year)
    );
    if (unassigned.length > 0) {
      groups.push({
        key: 'none',
        year: null,
        label: 'ללא שנת סיום',
        shortLabel: 'ללא שנת סיום',
        members: unassigned,
        activeMembers: unassigned.filter((u) => u.is_active),
        inactiveMembers: unassigned.filter((u) => !u.is_active),
      });
    }

    return groups;
  }, [users]);

  const toggleCohortExpanded = (key: string) => {
    setExpandedCohorts((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExecuteCohortAction = async () => {
    if (!confirmCohortAction) return;
    const { label, isActive, targetUsers } = confirmCohortAction;
    setCohortActionBusy(true);
    try {
      const result = await bulkSetUsersActiveStatus(
        targetUsers.map((u) => u.uid),
        isActive,
        currentAdmin.uid
      );
      showToast(
        isActive
          ? `הופעלו מחדש ${result.updatedCount} חשבונות תלמידים ב${label}`
          : `הושבתו ${result.updatedCount} חשבונות תלמידים ב${label}`,
        'success'
      );
      setConfirmCohortAction(null);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בעדכון סטטוס המחזור.'),
        'error'
      );
    } finally {
      setCohortActionBusy(false);
    }
  };

  const roleCounts = useMemo(() => {
    return {
      all: users.length,
      admin: users.filter((u) => u.role === 'admin').length,
      teacher: users.filter((u) => u.role === 'teacher').length,
      duty: users.filter((u) => u.role === 'duty').length,
      student: users.filter((u) => u.role === 'student').length,
    };
  }, [users]);

  const setRowBusy = (uid: string, busy: boolean) => {
    setBusyUserIds((prev) => ({ ...prev, [uid]: busy }));
  };

  const handleRoleChange = async (user: User, nextRole: UserRole) => {
    if (user.role === nextRole) return;
    setRowBusy(user.uid, true);
    try {
      await updateUserRole(user.uid, nextRole, currentAdmin.uid);
      showToast(
        `תפקיד המשתמש ${user.display_name} עודכן ל-${ROLE_LABELS_HE[nextRole]}`,
        'success'
      );
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בעדכון תפקיד המשתמש.'),
        'error'
      );
    } finally {
      setRowBusy(user.uid, false);
    }
  };

  const handleConfirmToggleActive = async () => {
    if (!confirmToggleUser) return;
    const target = confirmToggleUser;
    const nextActive = !target.is_active;
    setConfirmToggleUser(null);
    setRowBusy(target.uid, true);
    try {
      await setUserActiveStatus(target.uid, nextActive, currentAdmin.uid);
      showToast(
        nextActive
          ? `חשבון המשתמש ${target.display_name} הופעל מחדש`
          : `חשבון המשתמש ${target.display_name} הושבת`,
        'success'
      );
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בעדכון סטטוס המשתמש.'),
        'error'
      );
    } finally {
      setRowBusy(target.uid, false);
    }
  };

  const handleAddPreapproved = async (
    list: PreapprovedEmailListKey,
    e: React.FormEvent
  ) => {
    e.preventDefault();
    const rawEmail =
      list === 'preapproved_admins'
        ? newAdminEmail
        : list === 'preapproved_teachers'
          ? newTeacherEmail
          : newDutyEmail;
    const cleaned = rawEmail.trim();
    if (!cleaned) {
      showToast('יש להזין כתובת דוא״ל לפני ההוספה.', 'warning');
      return;
    }

    setBusyPreapprove(`add:${list}`);
    try {
      await addPreapprovedEmail(list, cleaned);
      if (list === 'preapproved_admins') {
        setNewAdminEmail('');
        showToast(
          `הכתובת ${cleaned} נוספה לרשימת מנהלי המערכת המאושרים מראש`,
          'success'
        );
      } else if (list === 'preapproved_teachers') {
        setNewTeacherEmail('');
        showToast(
          `הכתובת ${cleaned} נוספה לרשימת המורים המאושרים מראש`,
          'success'
        );
      } else {
        setNewDutyEmail('');
        showToast(
          `הכתובת ${cleaned} נוספה לרשימת התורנים המאושרים מראש`,
          'success'
        );
      }
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בהוספת כתובת הדוא״ל לרשימה.'),
        'error'
      );
    } finally {
      setBusyPreapprove(null);
    }
  };

  const handleRemovePreapproved = async (
    list: PreapprovedEmailListKey,
    email: string
  ) => {
    setBusyPreapprove(`remove:${list}:${email}`);
    try {
      await removePreapprovedEmail(list, email);
      showToast(`הכתובת ${email} הוסרה מהרשימה המאושרת מראש`, 'success');
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בהסרת כתובת הדוא״ל מהרשימה.'),
        'error'
      );
    } finally {
      setBusyPreapprove(null);
    }
  };

  return (
    <div dir="rtl" className="space-y-6 text-right">
      {/* Registered Users Table Section */}
      <section className="card overflow-hidden">
        <div className="border-b border-slate-100 bg-slate-50/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                <Users className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  משתמשים רשומים והרשאות ({users.length})
                </h2>
                <p className="text-xs text-slate-500">
                  שינוי תפקידים בזמן אמת (מנהל מערכת / מורה / תורן / תלמיד) והשבתה או הפעלה של
                  חשבונות
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-indigo-800">
                מנהלים: {roleCounts.admin}
              </span>
              <span className="rounded-lg bg-teal-50 px-2.5 py-1 text-teal-800">
                מורים: {roleCounts.teacher}
              </span>
              <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-amber-900">
                תורנים: {roleCounts.duty}
              </span>
              <span className="rounded-lg bg-sky-50 px-2.5 py-1 text-sky-800">
                תלמידים: {roleCounts.student}
              </span>
            </div>
          </div>

          {/* Filters */}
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
                placeholder="חיפוש לפי שם משתמש או כתובת דוא״ל..."
                className="input-field pr-10"
              />
            </div>

            <div className="md:col-span-3">
              <select
                aria-label="סינון לפי תפקיד"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                className="input-field"
              >
                <option value="all">כל התפקידים</option>
                <option value="admin">מנהל מערכת</option>
                <option value="teacher">מורה</option>
                <option value="duty">תורן</option>
                <option value="student">תלמיד</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                aria-label="סינון לפי שנת סיום לימודים"
                value={graduationYearFilter}
                onChange={(e) => setGraduationYearFilter(e.target.value)}
                className="input-field"
              >
                <option value="all">כל שנות הסיום</option>
                {GRADUATION_YEARS.map((year) => (
                  <option key={year} value={String(year)}>
                    מחזור {year}
                  </option>
                ))}
                <option value="none">ללא שנת סיום</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="סינון לפי סטטוס חשבון"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                }
                className="input-field"
              >
                <option value="all">כל הסטטוסים</option>
                <option value="active">פעילים בלבד</option>
                <option value="inactive">מושבתים בלבד</option>
              </select>
            </div>
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Users className="h-6 w-6 text-slate-400" aria-hidden="true" />}
              title="לא נמצאו משתמשים התואמים לסינון"
              description="נסו לשנות את מילות החיפוש או לנקות את מסנני התפקיד והסטטוס."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3.5">
                    שם המשתמש
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    דוא״ל
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    תפקיד והרשאות
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    אקווריומים פעילים משויכים
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    סטטוס
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    פעולות
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredUsers.map((user) => {
                  const isSelf = user.uid === currentAdmin.uid;
                  const isBootstrapAdmin = isBootstrapAdminEmail(user.email);
                  const isProtected = isSelf || isBootstrapAdmin;
                  const isBusy = Boolean(busyUserIds[user.uid]);
                  const assigned = aquariumsByUserId[user.uid];
                  const assignedAll = assigned
                    ? [...assigned.lead, ...assigned.member]
                    : [];

                  return (
                    <tr
                      key={user.uid}
                      className={`transition hover:bg-slate-50/70 ${
                        !user.is_active ? 'bg-slate-50/60 opacity-80' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            {user.display_name}
                          </span>
                          {isSelf && (
                            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-bold text-teal-900">
                              החשבון שלך
                            </span>
                          )}
                          {isBootstrapAdmin && (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-900">
                              מנהל ראשי
                            </span>
                          )}
                          {isValidGraduationYear(user.graduation_year) && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-900">
                              <GraduationCap className="h-3 w-3" aria-hidden="true" />
                              {user.graduation_year === STAFF_GRADUATION_YEAR
                                ? 'צוות'
                                : `מחזור ${user.graduation_year}`}
                            </span>
                          )}
                        </div>
                        {user.created_at && (
                          <p className="mt-0.5 text-xs text-slate-400">
                            הצטרף: {formatIsraelShortDate(user.created_at)}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              user.pwaInstalled
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-slate-200 bg-slate-50 text-slate-500'
                            }`}
                          >
                            <Smartphone className="h-3 w-3" aria-hidden="true" />
                            {user.pwaInstalled ? 'מסך הבית' : 'דפדפן בלבד'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              user.notificationsEnabled &&
                              (user.fcmTokens?.length ?? 0) > 0
                                ? 'border-teal-200 bg-teal-50 text-teal-800'
                                : 'border-slate-200 bg-slate-50 text-slate-500'
                            }`}
                          >
                            <Bell className="h-3 w-3" aria-hidden="true" />
                            {user.notificationsEnabled &&
                            (user.fcmTokens?.length ?? 0) > 0
                              ? 'התראות פעילות'
                              : 'ללא התראות'}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <span
                          dir="ltr"
                          className="inline-block font-mono text-xs text-slate-700"
                        >
                          {user.email || 'ללא דוא״ל'}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <select
                              aria-label={`בחירת תפקיד עבור ${user.display_name}`}
                              value={user.role}
                              disabled={isProtected || isBusy}
                              onChange={(e) =>
                                handleRoleChange(user, e.target.value as UserRole)
                              }
                              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                            >
                              <option value="student">תלמיד</option>
                              <option value="duty">תורן</option>
                              <option value="teacher">מורה</option>
                              <option value="admin">מנהל מערכת</option>
                            </select>
                            <RoleBadge role={user.role} />
                          </div>
                          {isSelf && (
                            <span className="text-[11px] text-slate-400">
                              לא ניתן להסיר הרשאות מנהל לעצמך
                            </span>
                          )}
                          {!isSelf && isBootstrapAdmin && (
                            <span className="text-[11px] text-slate-400">
                              חשבון מנהל ראשי מוגן משינוי
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {assignedAll.length === 0 ? (
                          <span className="text-xs text-slate-400">ללא שיוך פעיל</span>
                        ) : (
                          <div className="space-y-1">
                            <span className="inline-block rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                              {assignedAll.length} אקווריומים
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {assignedAll.slice(0, 3).map((aq) => (
                                <span
                                  key={aq.id}
                                  className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700"
                                >
                                  {aq.code_or_name}
                                  {aq.lead_student_id === user.uid ? ' (אחראי)' : ''}
                                </span>
                              ))}
                              {assignedAll.length > 3 && (
                                <span className="text-[11px] font-semibold text-slate-500">
                                  +{assignedAll.length - 3}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {user.is_active ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            פעיל
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            מושבת
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditNameModal(user)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            עריכת שם
                          </button>

                          <button
                            type="button"
                            disabled={isProtected || isBusy}
                            onClick={() => setConfirmToggleUser(user)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                              user.is_active
                                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {user.is_active ? (
                              <>
                                <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                                השבתת חשבון
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                הפעלת חשבון
                              </>
                            )}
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

      {/* Graduation Cohorts Section */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                תלמידים לפי שנת סיום לימודים — מחזורים
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                קיבוץ כל התלמידים לפי מחזור הסיום שלהם, כולל אפשרות להשבית מחזור בוגר
                שלם בלחיצה אחת עם סיום הלימודים (תוך שמירת מלוא ההיסטוריה).
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          {graduationCohorts.map((cohort) => {
            const isExpanded = Boolean(expandedCohorts[cohort.key]);
            const hasMembers = cohort.members.length > 0;

            return (
              <div
                key={cohort.key}
                className={`rounded-2xl border transition ${
                  hasMembers
                    ? 'border-slate-200 bg-white shadow-sm'
                    : 'border-dashed border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        {cohort.label}
                      </h3>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                        {cohort.members.length} תלמידים
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <span className="text-emerald-700">
                        פעילים: {cohort.activeMembers.length}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-rose-700">
                        מושבתים: {cohort.inactiveMembers.length}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {cohort.activeMembers.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmCohortAction({
                            cohortKey: cohort.key,
                            label: cohort.label,
                            isActive: false,
                            targetUsers: cohort.activeMembers,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                      >
                        <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                        {cohort.year
                          ? `השבתת כל מחזור ${cohort.year}`
                          : 'השבתת קבוצה זו'}
                      </button>
                    )}

                    {cohort.inactiveMembers.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmCohortAction({
                            cohortKey: cohort.key,
                            label: cohort.label,
                            isActive: true,
                            targetUsers: cohort.inactiveMembers,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                      >
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        הפעלת מחזור מחדש
                      </button>
                    )}

                    {hasMembers && (
                      <button
                        type="button"
                        onClick={() => toggleCohortExpanded(cohort.key)}
                        aria-expanded={isExpanded}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                      >
                        {isExpanded ? (
                          <>
                            הסתרה
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </>
                        ) : (
                          <>
                            רשימת תלמידים
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {hasMembers && isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3">
                    <ul className="divide-y divide-slate-200/70">
                      {cohort.members.map((member) => {
                        const isMemberProtected =
                          member.uid === currentAdmin.uid ||
                          isBootstrapAdminEmail(member.email);
                        const isMemberBusy = Boolean(busyUserIds[member.uid]);

                        return (
                          <li
                            key={member.uid}
                            className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-xs"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-slate-900">
                                  {member.display_name}
                                </span>
                                <RoleBadge role={member.role} />
                                {member.is_active ? (
                                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                    פעיל
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                                    מושבת
                                  </span>
                                )}
                              </div>
                              <p
                                dir="ltr"
                                className="inline-block font-mono text-[11px] text-slate-500"
                              >
                                {member.email || 'ללא דוא״ל'}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isMemberBusy}
                                onClick={() => openEditNameModal(member)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                עריכה
                              </button>
                              <button
                                type="button"
                                disabled={isMemberProtected || isMemberBusy}
                                onClick={() => setConfirmToggleUser(member)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                  member.is_active
                                    ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                }`}
                              >
                                {member.is_active ? 'השבתה' : 'הפעלה'}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Pre-approved Emails Section */}
      <section className="card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <MailPlus className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              כתובות דוא״ל מאושרות מראש (הקצאת הרשאות בכניסה ראשונה)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
              משתמשים שכתובת הדוא״ל שלהם מופיעה כאן יקבלו אוטומטית הרשאת מנהל מערכת,
              מורה או תורן סופ״ש וחגים מיד בהתחברות הראשונה שלהם למערכת, ללא צורך בהמתנה
              לקידום ידני.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Pre-approved Admins */}
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <h3 className="text-sm font-bold text-indigo-950">
                מנהלי מערכת מאושרים מראש ({settings.preapproved_admins.length})
              </h3>
            </div>

            <form
              onSubmit={(e) => handleAddPreapproved('preapproved_admins', e)}
              className="flex items-center gap-2"
            >
              <input
                type="email"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="הזינו כתובת דוא״ל של מנהל מערכת..."
                className="input-field py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busyPreapprove === 'add:preapproved_admins'}
                className="btn-primary shrink-0 px-3.5 py-2 text-xs"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                הוספה
              </button>
            </form>

            <ul className="space-y-1.5">
              {settings.preapproved_admins.map((email) => {
                const isRoot = isBootstrapAdminEmail(email);
                return (
                  <li
                    key={email}
                    className="flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-white px-3 py-2 text-xs"
                  >
                    <span dir="ltr" className="font-mono font-medium text-slate-800">
                      {email}
                    </span>
                    {isRoot ? (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                        מנהל ראשי קבוע
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          busyPreapprove === `remove:preapproved_admins:${email}`
                        }
                        onClick={() =>
                          handleRemovePreapproved('preapproved_admins', email)
                        }
                        aria-label={`הסרת ${email} מרשימת מנהלים`}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        הסרה
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Pre-approved Teachers */}
          <div className="rounded-2xl border border-teal-200/80 bg-teal-50/40 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <h3 className="text-sm font-bold text-teal-950">
                מורים מאושרים מראש ({settings.preapproved_teachers.length})
              </h3>
            </div>

            <form
              onSubmit={(e) => handleAddPreapproved('preapproved_teachers', e)}
              className="flex items-center gap-2"
            >
              <input
                type="email"
                value={newTeacherEmail}
                onChange={(e) => setNewTeacherEmail(e.target.value)}
                placeholder="הזינו כתובת דוא״ל של מורה..."
                className="input-field py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busyPreapprove === 'add:preapproved_teachers'}
                className="btn-primary shrink-0 px-3.5 py-2 text-xs"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                הוספה
              </button>
            </form>

            {settings.preapproved_teachers.length === 0 ? (
              <p className="rounded-xl border border-dashed border-teal-200 bg-white/70 px-3 py-4 text-center text-xs text-slate-500">
                טרם הוגדרו כתובות דוא״ל מאושרות מראש למורים.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {settings.preapproved_teachers.map((email) => (
                  <li
                    key={email}
                    className="flex items-center justify-between gap-2 rounded-xl border border-teal-100 bg-white px-3 py-2 text-xs"
                  >
                    <span dir="ltr" className="font-mono font-medium text-slate-800">
                      {email}
                    </span>
                    <button
                      type="button"
                      disabled={
                        busyPreapprove === `remove:preapproved_teachers:${email}`
                      }
                      onClick={() =>
                        handleRemovePreapproved('preapproved_teachers', email)
                      }
                      aria-label={`הסרת ${email} מרשימת מורים`}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      הסרה
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Pre-approved Duty Users */}
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-amber-800" aria-hidden="true" />
              <h3 className="text-sm font-bold text-amber-950">
                תורנים מאושרים מראש ({(settings.preapproved_duty ?? []).length})
              </h3>
            </div>

            <form
              onSubmit={(e) => handleAddPreapproved('preapproved_duty', e)}
              className="flex items-center gap-2"
            >
              <input
                type="email"
                value={newDutyEmail}
                onChange={(e) => setNewDutyEmail(e.target.value)}
                placeholder="הזינו כתובת דוא״ל של תורן..."
                className="input-field py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busyPreapprove === 'add:preapproved_duty'}
                className="btn-primary shrink-0 px-3.5 py-2 text-xs"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                הוספה
              </button>
            </form>

            {(settings.preapproved_duty ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-amber-200 bg-white/70 px-3 py-4 text-center text-xs text-slate-500">
                טרם הוגדרו כתובות דוא״ל מאושרות מראש לתורנים.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {(settings.preapproved_duty ?? []).map((email) => (
                  <li
                    key={email}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-100 bg-white px-3 py-2 text-xs"
                  >
                    <span dir="ltr" className="font-mono font-medium text-slate-800">
                      {email}
                    </span>
                    <button
                      type="button"
                      disabled={
                        busyPreapprove === `remove:preapproved_duty:${email}`
                      }
                      onClick={() =>
                        handleRemovePreapproved('preapproved_duty', email)
                      }
                      aria-label={`הסרת ${email} מרשימת תורנים`}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      הסרה
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Edit User Name Modal */}
      <Modal
        isOpen={Boolean(editingNameUser)}
        onClose={() => {
          if (!savingName) setEditingNameUser(null);
        }}
        title="עריכת שם משתמש"
        subtitle={
          editingNameUser
            ? `דוא״ל: ${editingNameUser.email || 'ללא דוא״ל'}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              disabled={savingName}
              onClick={() => setEditingNameUser(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="submit"
              form="admin-edit-user-name-form"
              disabled={savingName || firstHasInvalidChars || lastHasInvalidChars}
              className="btn-primary py-2"
            >
              {savingName ? 'שומר שם...' : 'שמירת שם'}
            </button>
          </>
        }
      >
        {editingNameUser && (
          <form
            id="admin-edit-user-name-form"
            onSubmit={handleSaveUserName}
            className="space-y-4"
          >
            <p className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs font-semibold text-teal-950">
              יש להזין באותיות עברית בלבד (לפחות 2 אותיות בכל שדה).
            </p>

            <div>
              <label htmlFor="admin-edit-first-name" className="label-field">
                שם פרטי *
              </label>
              <input
                id="admin-edit-first-name"
                type="text"
                required
                maxLength={60}
                value={editFirstName}
                onChange={(e) => {
                  setEditFirstName(e.target.value);
                  if (editNameError) setEditNameError(null);
                }}
                placeholder="הזינו שם פרטי בעברית..."
                aria-invalid={firstHasInvalidChars}
                className={`input-field ${
                  firstHasInvalidChars
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : ''
                }`}
              />
              {firstHasInvalidChars && (
                <p className="mt-1 text-xs font-semibold text-rose-700">
                  יש להזין באותיות עברית בלבד
                </p>
              )}
            </div>

            <div>
              <label htmlFor="admin-edit-last-name" className="label-field">
                שם משפחה *
              </label>
              <input
                id="admin-edit-last-name"
                type="text"
                required
                maxLength={60}
                value={editLastName}
                onChange={(e) => {
                  setEditLastName(e.target.value);
                  if (editNameError) setEditNameError(null);
                }}
                placeholder="הזינו שם משפחה בעברית..."
                aria-invalid={lastHasInvalidChars}
                className={`input-field ${
                  lastHasInvalidChars
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : ''
                }`}
              />
              {lastHasInvalidChars && (
                <p className="mt-1 text-xs font-semibold text-rose-700">
                  יש להזין באותיות עברית בלבד
                </p>
              )}
            </div>

            <div>
              <label htmlFor="admin-edit-graduation-year" className="label-field">
                שנת סיום לימודים
              </label>
              <select
                id="admin-edit-graduation-year"
                value={editGraduationYear}
                onChange={(e) => {
                  setEditGraduationYear(e.target.value);
                  if (editNameError) setEditNameError(null);
                }}
                className="input-field"
              >
                <option value="">בחר שנת סיום לימודים (ללא שנת סיום)</option>
                <option value={STAFF_GRADUATION_YEAR}>צוות</option>
                {GRADUATION_YEARS.map((year) => (
                  <option key={year} value={String(year)}>
                    {year}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                משמש לקיבוץ תלמידים לפי מחזור. עבור מורים, תורנים ומנהלים ניתן לבחור &quot;צוות&quot;.
              </p>
            </div>

            {editNameError && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800"
              >
                {editNameError}
              </p>
            )}
          </form>
        )}
      </Modal>

      {/* Confirm Bulk Cohort Deactivate / Reactivate Modal */}
      <Modal
        isOpen={Boolean(confirmCohortAction)}
        onClose={() => {
          if (!cohortActionBusy) setConfirmCohortAction(null);
        }}
        title={
          confirmCohortAction?.isActive
            ? `אישור הפעלת ${confirmCohortAction.label} מחדש`
            : `אישור השבתת ${confirmCohortAction?.label ?? 'מחזור'}`
        }
        footer={
          <>
            <button
              type="button"
              disabled={cohortActionBusy}
              onClick={() => setConfirmCohortAction(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="button"
              disabled={cohortActionBusy}
              onClick={handleExecuteCohortAction}
              className={
                confirmCohortAction?.isActive ? 'btn-primary py-2' : 'btn-danger py-2'
              }
            >
              {cohortActionBusy
                ? 'מעדכן מחזור...'
                : confirmCohortAction?.isActive
                  ? `הפעל ${confirmCohortAction.targetUsers.length} חשבונות`
                  : `השבת ${confirmCohortAction?.targetUsers.length ?? 0} חשבונות`}
            </button>
          </>
        }
      >
        {confirmCohortAction && (
          <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
            {confirmCohortAction.isActive ? (
              <p>
                האם להפעיל מחדש{' '}
                <span className="font-bold text-slate-900">
                  {confirmCohortAction.targetUsers.length} חשבונות תלמידים
                </span>{' '}
                ב{confirmCohortAction.label}?
              </p>
            ) : (
              <>
                <p>
                  האם להשבית{' '}
                  <span className="font-bold text-rose-800">
                    {confirmCohortAction.targetUsers.length} חשבונות תלמידים פעילים
                  </span>{' '}
                  ב{confirmCohortAction.label}?
                </p>
                <p className="text-xs text-slate-500">
                  כל התלמידים במחזור זה לא יוכלו עוד להתחבר או לתעד טיפולים במערכת, אך
                  היסטוריית הטיפולים והניסויים שלהם תישמר במלואה. ניתן להפעיל מחדש את המחזור
                  או תלמיד בודד בכל עת.
                </p>
              </>
            )}

            <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
              <p className="mb-1.5 font-bold text-slate-700">
                חשבונות שיושפעו ({confirmCohortAction.targetUsers.length}):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {confirmCohortAction.targetUsers.map((u) => (
                  <span
                    key={u.uid}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-800"
                  >
                    {u.display_name}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Deactivate / Reactivate Modal */}
      <Modal
        isOpen={Boolean(confirmToggleUser)}
        onClose={() => setConfirmToggleUser(null)}
        title={
          confirmToggleUser?.is_active ? 'אישור השבתת משתמש' : 'אישור הפעלת משתמש מחדש'
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmToggleUser(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="button"
              onClick={handleConfirmToggleActive}
              className={
                confirmToggleUser?.is_active ? 'btn-danger py-2' : 'btn-primary py-2'
              }
            >
              {confirmToggleUser?.is_active ? 'כן, השבת חשבון' : 'כן, הפעל חשבון'}
            </button>
          </>
        }
      >
        {confirmToggleUser && (
          <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
            {confirmToggleUser.is_active ? (
              <>
                <p>
                  האם להשבית את חשבון המשתמש{' '}
                  <span className="font-bold text-slate-900">
                    {confirmToggleUser.display_name}
                  </span>
                  ?
                </p>
                <p className="text-xs text-slate-500">
                  משתמש מושבת לא יוכל לצפות באקווריומים, לתעד טיפולים או לדווח תקלות עד
                  להפעלת החשבון מחדש. היסטוריית הטיפולים שלו תישמר במלואה.
                </p>
              </>
            ) : (
              <p>
                האם להפעיל מחדש את חשבון המשתמש{' '}
                <span className="font-bold text-slate-900">
                  {confirmToggleUser.display_name}
                </span>
                ? המשתמש יקבל בחזרה את הגישה למערכת לפי תפקידו.
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
