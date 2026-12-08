import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Edit3,
  MessageCircle,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Thermometer,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  CLEANING_ACTION_TYPE,
  ISSUE_STATUS_LABELS_HE,
  type Aquarium,
  type CareLog,
  type IssueReport,
  type IssueStatus,
  type SystemSettings,
  type User,
} from '../../types/models';
import {
  deleteCareLogByAdmin,
  deleteIssueReportByAdmin,
  isCleaningCareLog,
  translateFirestoreError,
  updateCareLogByAdmin,
  updateIssueStatus,
} from '../../services';
import {
  formatIsraelDateTime,
  formatIsraelShortDate,
  formatIsraelTime,
} from '../../utils/israelTime';
import { extractIsraelDateKey, filterByDateRange } from '../../utils/csvExport';
import {
  evaluateTemperatureRange,
  formatTempRangeLabel,
} from '../../utils/tempRange';
import { buildIssueWhatsAppUrl } from '../../utils/whatsappShare';
import { buildAquariumQrUrl } from './adminTypes';
import {
  EmptyState,
  IssueStatusBadge,
  Modal,
  useToast,
} from '../../components/common';

interface AdminLogsTabProps {
  aquariums: Aquarium[];
  users: User[];
  careLogs: CareLog[];
  issues: IssueReport[];
  settings: SystemSettings;
  usersById: Record<string, User>;
  aquariumsById: Record<string, Aquarium>;
  currentAdmin: User;
  initialSubTab?: 'issues' | 'care_logs';
  focusIssueId?: string | null;
  onClearFocusIssue?: () => void;
}

export function AdminLogsTab({
  aquariums,
  users,
  careLogs,
  issues,
  settings,
  usersById,
  aquariumsById,
  currentAdmin,
  initialSubTab = 'issues',
  focusIssueId,
  onClearFocusIssue,
}: AdminLogsTabProps) {
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState<'issues' | 'care_logs'>(initialSubTab);

  // Sync subTab when navigated from Overview
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // --- Issues Filters ---
  const [issueStatusFilter, setIssueStatusFilter] = useState<'all' | IssueStatus>('all');
  const [issueAquariumFilter, setIssueAquariumFilter] = useState<string>('all');
  const [issueFromDate, setIssueFromDate] = useState('');
  const [issueToDate, setIssueToDate] = useState('');
  const [issueSearch, setIssueSearch] = useState('');

  // --- Issue Resolution Modal ---
  const [editingIssue, setEditingIssue] = useState<IssueReport | null>(null);
  const [issueNextStatus, setIssueNextStatus] = useState<IssueStatus>('resolved');
  const [issueResolutionNote, setIssueResolutionNote] = useState('');
  const [savingIssue, setSavingIssue] = useState(false);

  const [confirmDeleteIssue, setConfirmDeleteIssue] = useState<IssueReport | null>(null);
  const [deletingIssue, setDeletingIssue] = useState(false);

  // Full-size photo preview modal
  const [previewPhotoIssue, setPreviewPhotoIssue] = useState<IssueReport | null>(null);

  // Open resolution modal automatically if Overview requested focusing on a specific issue
  useEffect(() => {
    if (!focusIssueId) return;
    const found = issues.find((item) => item.id === focusIssueId);
    if (found) {
      setSubTab('issues');
      setEditingIssue(found);
      setIssueNextStatus('resolved');
      setIssueResolutionNote(found.resolution_note ?? '');
      onClearFocusIssue?.();
    }
  }, [focusIssueId, issues, onClearFocusIssue]);

  // --- Care Logs Filters ---
  const [logAquariumFilter, setLogAquariumFilter] = useState<string>('all');
  const [logUserFilter, setLogUserFilter] = useState<string>('all');
  const [logFromDate, setLogFromDate] = useState('');
  const [logToDate, setLogToDate] = useState('');
  const [logSearch, setLogSearch] = useState('');

  // --- Care Log Edit / Delete Modals ---
  const [editingLog, setEditingLog] = useState<CareLog | null>(null);
  const [editLogActionType, setEditLogActionType] = useState('');
  const [editLogDateKey, setEditLogDateKey] = useState('');
  const [editLogNote, setEditLogNote] = useState('');
  const [savingLog, setSavingLog] = useState(false);

  const [confirmDeleteLog, setConfirmDeleteLog] = useState<CareLog | null>(null);
  const [deletingLog, setDeletingLog] = useState(false);

  const issueCounts = useMemo(
    () => ({
      all: issues.length,
      open: issues.filter((i) => i.status === 'open').length,
      in_progress: issues.filter((i) => i.status === 'in_progress').length,
      resolved: issues.filter((i) => i.status === 'resolved').length,
    }),
    [issues]
  );

  const filteredIssues = useMemo(() => {
    const byDate = filterByDateRange(
      issues,
      (item) => extractIsraelDateKey(item.reported_at),
      issueFromDate,
      issueToDate
    );
    const q = issueSearch.trim().toLowerCase();

    return byDate.filter((item) => {
      if (issueStatusFilter !== 'all' && item.status !== issueStatusFilter) {
        return false;
      }
      if (issueAquariumFilter !== 'all' && item.aquarium_id !== issueAquariumFilter) {
        return false;
      }
      if (q) {
        const aqName = aquariumsById[item.aquarium_id]?.code_or_name?.toLowerCase() ?? '';
        const matches =
          item.description.toLowerCase().includes(q) ||
          item.reported_by_name.toLowerCase().includes(q) ||
          (item.resolution_note ?? '').toLowerCase().includes(q) ||
          aqName.includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [
    issues,
    issueStatusFilter,
    issueAquariumFilter,
    issueFromDate,
    issueToDate,
    issueSearch,
    aquariumsById,
  ]);

  const filteredCareLogs = useMemo(() => {
    const byDate = filterByDateRange(
      careLogs,
      (item) => item.date_key,
      logFromDate,
      logToDate
    );
    const q = logSearch.trim().toLowerCase();

    return byDate.filter((item) => {
      if (logAquariumFilter !== 'all' && item.aquarium_id !== logAquariumFilter) {
        return false;
      }
      if (logUserFilter !== 'all' && item.user_id !== logUserFilter) {
        return false;
      }
      if (q) {
        const aqName = aquariumsById[item.aquarium_id]?.code_or_name?.toLowerCase() ?? '';
        const matches =
          item.user_display_name.toLowerCase().includes(q) ||
          item.action_type.toLowerCase().includes(q) ||
          (item.note ?? '').toLowerCase().includes(q) ||
          aqName.includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [
    careLogs,
    logAquariumFilter,
    logUserFilter,
    logFromDate,
    logToDate,
    logSearch,
    aquariumsById,
  ]);

  const availableActionTypes = useMemo(() => {
    const set = new Set<string>([...settings.action_types, CLEANING_ACTION_TYPE]);
    if (editingLog?.action_type) set.add(editingLog.action_type);
    return Array.from(set);
  }, [settings.action_types, editingLog]);

  const openIssueModal = (issue: IssueReport, presetStatus?: IssueStatus) => {
    setEditingIssue(issue);
    setIssueNextStatus(presetStatus ?? issue.status);
    setIssueResolutionNote(issue.resolution_note ?? '');
  };

  const handleSaveIssueStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIssue) return;

    setSavingIssue(true);
    try {
      await updateIssueStatus(
        editingIssue.id,
        {
          status: issueNextStatus,
          resolution_note: issueResolutionNote.trim() || null,
        },
        currentAdmin
      );
      showToast(
        `סטטוס התקלה עודכן ל-"${ISSUE_STATUS_LABELS_HE[issueNextStatus]}"`,
        'success'
      );
      setEditingIssue(null);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בעדכון סטטוס התקלה.'),
        'error'
      );
    } finally {
      setSavingIssue(false);
    }
  };

  const handleDeleteIssue = async () => {
    if (!confirmDeleteIssue) return;
    setDeletingIssue(true);
    try {
      await deleteIssueReportByAdmin(confirmDeleteIssue.id, currentAdmin);
      showToast('דיווח התקלה נמחק בהצלחה', 'success');
      setConfirmDeleteIssue(null);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה במחיקת דיווח התקלה.'),
        'error'
      );
    } finally {
      setDeletingIssue(false);
    }
  };

  const openEditLogModal = (log: CareLog) => {
    setEditingLog(log);
    setEditLogActionType(log.action_type);
    setEditLogDateKey(log.date_key);
    setEditLogNote(log.note ?? '');
  };

  const handleSaveCareLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog) return;

    if (!editLogActionType.trim()) {
      showToast('יש לבחור סוג פעולה.', 'warning');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editLogDateKey.trim())) {
      showToast('יש לבחור תאריך תקין.', 'warning');
      return;
    }

    setSavingLog(true);
    try {
      await updateCareLogByAdmin(
        editingLog.id,
        {
          action_type: editLogActionType.trim(),
          date_key: editLogDateKey.trim(),
          note: editLogNote.trim() || null,
        },
        currentAdmin
      );
      showToast('רשומת הטיפול עודכנה ונרשמה במעקב הבקרה כערוכה על ידי מנהל', 'success');
      setEditingLog(null);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה בעדכון רשומת הטיפול.'),
        'error'
      );
    } finally {
      setSavingLog(false);
    }
  };

  const handleDeleteCareLog = async () => {
    if (!confirmDeleteLog) return;
    setDeletingLog(true);
    try {
      await deleteCareLogByAdmin(confirmDeleteLog.id, currentAdmin);
      showToast('רשומת הטיפול השגויה נמחקה מהיומן', 'success');
      setConfirmDeleteLog(null);
    } catch (err) {
      showToast(
        translateFirestoreError(err, 'שגיאה במחיקת רשומת הטיפול.'),
        'error'
      );
    } finally {
      setDeletingLog(false);
    }
  };

  const resetIssueFilters = () => {
    setIssueStatusFilter('all');
    setIssueAquariumFilter('all');
    setIssueFromDate('');
    setIssueToDate('');
    setIssueSearch('');
  };

  const resetLogFilters = () => {
    setLogAquariumFilter('all');
    setLogUserFilter('all');
    setLogFromDate('');
    setLogToDate('');
    setLogSearch('');
  };

  const unresolvedCount = issueCounts.open + issueCounts.in_progress;

  return (
    <div dir="rtl" className="space-y-5 text-right">
      {/* Sub-tab Switcher */}
      <div className="inline-flex w-full flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm sm:w-auto">
        <button
          type="button"
          onClick={() => setSubTab('issues')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition sm:flex-none ${
            subTab === 'issues'
              ? 'bg-teal-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Wrench className="h-4 w-4" aria-hidden="true" />
          <span>דיווחי תקלות ופתרון</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
              subTab === 'issues'
                ? 'bg-white/20 text-white'
                : unresolvedCount > 0
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            {unresolvedCount > 0 ? `${unresolvedCount} פתוחות` : issues.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('care_logs')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition sm:flex-none ${
            subTab === 'care_logs'
              ? 'bg-teal-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <ClipboardList className="h-4 w-4" aria-hidden="true" />
          <span>יומן טיפולים ותיקון שגיאות</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
              subTab === 'care_logs'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {careLogs.length}
          </span>
        </button>
      </div>

      {/* SUB-TAB 1: MALFUNCTION REPORTS */}
      {subTab === 'issues' && (
        <div className="space-y-4">
          {/* Status filter pills & search */}
          <section className="card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: `הכל (${issueCounts.all})` },
                    { id: 'open', label: `פתוחה (${issueCounts.open})` },
                    { id: 'in_progress', label: `בטיפול (${issueCounts.in_progress})` },
                    { id: 'resolved', label: `טופלה (${issueCounts.resolved})` },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setIssueStatusFilter(pill.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      issueStatusFilter === pill.id
                        ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={resetIssueFilters}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                איפוס סינון
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-4">
                <Search
                  className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={issueSearch}
                  onChange={(e) => setIssueSearch(e.target.value)}
                  placeholder="חיפוש לפי תיאור תקלה, מדווח או פתרון..."
                  className="input-field pr-10"
                />
              </div>

              <div className="md:col-span-4">
                <select
                  aria-label="סינון תקלות לפי אקווריום"
                  value={issueAquariumFilter}
                  onChange={(e) => setIssueAquariumFilter(e.target.value)}
                  className="input-field"
                >
                  <option value="all">כל האקווריומים</option>
                  {aquariums.map((aq) => (
                    <option key={aq.id} value={aq.id}>
                      {aq.code_or_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <input
                  type="date"
                  aria-label="מתאריך דיווח"
                  value={issueFromDate}
                  onChange={(e) => setIssueFromDate(e.target.value)}
                  className="input-field"
                />
              </div>

              <div className="md:col-span-2">
                <input
                  type="date"
                  aria-label="עד תאריך דיווח"
                  value={issueToDate}
                  onChange={(e) => setIssueToDate(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>
          </section>

          {/* Issues List/Table */}
          <section className="card overflow-hidden">
            {filteredIssues.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<CheckCircle2 className="h-6 w-6 text-emerald-600" aria-hidden="true" />}
                  title="לא נמצאו דיווחי תקלות"
                  description="אין תקלות התואמות לתנאי הסינון שנבחרו."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
                  <thead className="bg-slate-50 text-xs font-bold text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3.5">
                        אקווריום
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        תיאור התקלה
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        סטטוס
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        דווח על ידי וזמן
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        פרטי פתרון
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        פעולות
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredIssues.map((issue) => {
                      const aq = aquariumsById[issue.aquarium_id];
                      const resolverName = issue.resolved_by_user_id
                        ? usersById[issue.resolved_by_user_id]?.display_name || 'מנהל / מורה'
                        : null;

                      return (
                        <tr
                          key={issue.id}
                          className={`transition hover:bg-slate-50/80 ${
                            issue.status === 'open' ? 'bg-rose-50/25' : ''
                          }`}
                        >
                          <td className="px-4 py-3.5 align-top">
                            <Link
                              to={`/aquariums/${issue.aquarium_id}`}
                              className="font-bold text-slate-900 hover:text-teal-700 hover:underline"
                            >
                              {aq?.code_or_name ?? issue.aquarium_id}
                            </Link>
                          </td>

                          <td className="px-4 py-3.5 align-top max-w-xs space-y-2">
                            <p className="font-semibold text-slate-900 leading-relaxed">
                              {issue.description}
                            </p>
                            {issue.photo_data_url && (
                              <button
                                type="button"
                                onClick={() => setPreviewPhotoIssue(issue)}
                                className="group inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-right transition hover:border-teal-300 hover:bg-teal-50/70"
                                aria-label="פתיחת צילום תקלה בהגדלה"
                              >
                                <img
                                  src={issue.photo_data_url}
                                  alt="צילום תקלה"
                                  className="h-12 w-12 rounded-lg object-cover ring-1 ring-slate-200"
                                />
                                <span className="inline-flex items-center gap-1 pl-1.5 text-xs font-bold text-teal-800 group-hover:underline">
                                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                                  צפייה בצילום
                                </span>
                              </button>
                            )}
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <IssueStatusBadge status={issue.status} />
                          </td>

                          <td className="px-4 py-3.5 align-top text-xs">
                            <p className="font-semibold text-slate-800">
                              {issue.reported_by_name}
                            </p>
                            <p className="mt-0.5 text-slate-500">
                              {formatIsraelDateTime(issue.reported_at)}
                            </p>
                          </td>

                          <td className="px-4 py-3.5 align-top text-xs max-w-xs">
                            {issue.status === 'resolved' ? (
                              <div className="space-y-1">
                                <p className="font-semibold text-emerald-800">
                                  טופל על ידי: {resolverName ?? 'מנהל מערכת'}
                                </p>
                                {issue.resolved_at && (
                                  <p className="text-slate-500">
                                    {formatIsraelDateTime(issue.resolved_at)}
                                  </p>
                                )}
                                {issue.resolution_note && (
                                  <p className="rounded-lg bg-emerald-50 px-2 py-1 text-emerald-950">
                                    {issue.resolution_note}
                                  </p>
                                )}
                              </div>
                            ) : issue.resolution_note ? (
                              <p className="rounded-lg bg-orange-50 px-2 py-1 text-orange-950">
                                {issue.resolution_note}
                              </p>
                            ) : (
                              <span className="text-slate-400">ממתין לטיפול</span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openIssueModal(issue, 'resolved')
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-teal-800"
                              >
                                <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                                {issue.status === 'resolved' ? 'עדכון' : 'עדכון / פתרון'}
                              </button>

                              {(issue.status === 'open' ||
                                issue.status === 'in_progress') && (
                                <a
                                  href={buildIssueWhatsAppUrl({
                                    aquariumName: aq?.code_or_name ?? issue.aquarium_id,
                                    location: aq?.location,
                                    description: issue.description,
                                    reportedByName: issue.reported_by_name,
                                    aquariumUrl: buildAquariumQrUrl(issue.aquarium_id),
                                  })}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                                >
                                  <MessageCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  שיתוף ב-WhatsApp
                                </a>
                              )}

                              <button
                                type="button"
                                onClick={() => setConfirmDeleteIssue(issue)}
                                aria-label="מחיקת דיווח תקלה"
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
        </div>
      )}

      {/* SUB-TAB 2: CARE LOGS AUDIT & ERROR CORRECTION */}
      {subTab === 'care_logs' && (
        <div className="space-y-4">
          <section className="card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-600">
                עריכת רשומת טיפול שגויה מסמנת אותה אוטומטית בתווית &ldquo;עודכן ע״י מנהל&rdquo;
                לשמירה על שקיפות ומעקב בקרה.
              </p>
              <button
                type="button"
                onClick={resetLogFilters}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                איפוס סינון
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-3">
                <Search
                  className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="חיפוש לפי מבצע, פעולה או הערה..."
                  className="input-field pr-10"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="סינון יומן טיפולים לפי אקווריום"
                  value={logAquariumFilter}
                  onChange={(e) => setLogAquariumFilter(e.target.value)}
                  className="input-field"
                >
                  <option value="all">כל האקווריומים</option>
                  {aquariums.map((aq) => (
                    <option key={aq.id} value={aq.id}>
                      {aq.code_or_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="סינון יומן טיפולים לפי משתמש"
                  value={logUserFilter}
                  onChange={(e) => setLogUserFilter(e.target.value)}
                  className="input-field"
                >
                  <option value="all">כל המשתמשים</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.display_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <input
                  type="date"
                  aria-label="מתאריך טיפול"
                  value={logFromDate}
                  onChange={(e) => setLogFromDate(e.target.value)}
                  className="input-field"
                />
              </div>

              <div className="md:col-span-2">
                <input
                  type="date"
                  aria-label="עד תאריך טיפול"
                  value={logToDate}
                  onChange={(e) => setLogToDate(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>
          </section>

          <section className="card overflow-hidden">
            {filteredCareLogs.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<ClipboardList className="h-6 w-6 text-teal-600" aria-hidden="true" />}
                  title="לא נמצאו רשומות ביומן הטיפולים"
                  description="נסו להרחיב את טווח התאריכים או לנקות את המסננים."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
                  <thead className="bg-slate-50 text-xs font-bold text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3.5">
                        תאריך ושעה (ישראל)
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        אקווריום
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        סוג פעולה
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        בוצע על ידי
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        הערות ומעקב בקרה
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        תיקון / מחיקה
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredCareLogs.map((log) => {
                      const aq = aquariumsById[log.aquarium_id];
                      const editorAdminName = log.updated_by_admin_id
                        ? usersById[log.updated_by_admin_id]?.display_name || 'מנהל מערכת'
                        : null;
                      const isCleaning = isCleaningCareLog(log);
                      const hasTemp =
                        typeof log.temperature_c === 'number' &&
                        Number.isFinite(log.temperature_c);
                      const tempStatus = hasTemp
                        ? evaluateTemperatureRange(log.temperature_c, aq)
                        : null;
                      const tempRangeLabel = formatTempRangeLabel(
                        aq?.temp_min_c,
                        aq?.temp_max_c
                      );

                      return (
                        <tr key={log.id} className="transition hover:bg-slate-50/80">
                          <td className="px-4 py-3.5 align-top whitespace-nowrap">
                            <p className="font-bold text-slate-900">
                              {formatIsraelShortDate(log.date_key)}
                            </p>
                            <p className="text-xs text-slate-500">
                              שעה: {formatIsraelTime(log.performed_at) || 'לא זמינה'}
                            </p>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <Link
                              to={`/aquariums/${log.aquarium_id}`}
                              className="font-bold text-slate-900 hover:text-teal-700 hover:underline"
                            >
                              {aq?.code_or_name ?? log.aquarium_id}
                            </Link>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                                  isCleaning
                                    ? 'border-cyan-200 bg-cyan-50 text-cyan-900'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                }`}
                              >
                                {isCleaning && (
                                  <Sparkles
                                    className="h-3 w-3 text-cyan-700"
                                    aria-hidden="true"
                                  />
                                )}
                                {log.action_type}
                              </span>
                              {hasTemp && (
                                <span
                                  title={
                                    tempRangeLabel
                                      ? `טווח תקין: ${tempRangeLabel}`
                                      : 'טמפרטורה שנמדדה'
                                  }
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
                                    tempStatus?.outOfRange
                                      ? 'border-rose-300 bg-rose-100 font-extrabold text-rose-900'
                                      : 'border-teal-200 bg-teal-50 font-bold text-teal-900'
                                  }`}
                                >
                                  <Thermometer className="h-3 w-3" aria-hidden="true" />
                                  <span dir="ltr">{log.temperature_c}°C</span>
                                  {tempStatus?.outOfRange && <span>חריגה!</span>}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top font-semibold text-slate-800">
                            {log.user_display_name}
                          </td>

                          <td className="px-4 py-3.5 align-top max-w-xs space-y-1.5">
                            {log.note ? (
                              <p className="text-xs text-slate-700 leading-relaxed">
                                {log.note}
                              </p>
                            ) : (
                              <span className="text-xs text-slate-400">ללא הערה</span>
                            )}
                            {log.updated_by_admin_id && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                                  <Shield className="h-3 w-3" aria-hidden="true" />
                                  עודכן ע״י מנהל
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  ({editorAdminName})
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditLogModal(log)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                עריכה
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLog(log)}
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
        </div>
      )}

      {/* Issue Resolution Modal */}
      <Modal
        isOpen={Boolean(editingIssue)}
        onClose={() => {
          if (!savingIssue) setEditingIssue(null);
        }}
        title="עדכון סטטוס ופתרון תקלה"
        subtitle={
          editingIssue
            ? `אקווריום: ${aquariumsById[editingIssue.aquarium_id]?.code_or_name ?? editingIssue.aquarium_id}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              disabled={savingIssue}
              onClick={() => setEditingIssue(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="submit"
              form="admin-issue-resolution-form"
              disabled={savingIssue}
              className="btn-primary py-2"
            >
              {savingIssue ? 'שומר עדכון...' : 'שמירת סטטוס'}
            </button>
          </>
        }
      >
        {editingIssue && (
          <form
            id="admin-issue-resolution-form"
            onSubmit={handleSaveIssueStatus}
            className="space-y-4"
          >
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-sm">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                תיאור התקלה שדווחה
              </div>
              <p className="mt-1 font-semibold text-slate-900">
                {editingIssue.description}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                דווח על ידי {editingIssue.reported_by_name} •{' '}
                {formatIsraelDateTime(editingIssue.reported_at)}
              </p>
              {editingIssue.photo_data_url && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => setPreviewPhotoIssue(editingIssue)}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white p-1.5 transition hover:border-teal-400"
                    aria-label="הגדלת צילום התקלה"
                  >
                    <img
                      src={editingIssue.photo_data_url}
                      alt="צילום תקלה מצורף"
                      className="h-16 w-16 rounded-lg object-cover"
                    />
                    <span className="pl-2 text-xs font-bold text-teal-800">
                      פתיחת צילום במסך מלא
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div>
              <span className="label-field">סטטוס התקלה</span>
              <div
                role="group"
                aria-label="בחירת סטטוס תקלה"
                className="grid grid-cols-3 gap-2"
              >
                {(
                  [
                    { value: 'open', label: 'פתוחה' },
                    { value: 'in_progress', label: 'בטיפול' },
                    { value: 'resolved', label: 'טופלה' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setIssueNextStatus(opt.value)}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                      issueNextStatus === opt.value
                        ? opt.value === 'resolved'
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                          : opt.value === 'in_progress'
                            ? 'border-orange-500 bg-orange-500 text-white shadow-sm'
                            : 'border-rose-600 bg-rose-600 text-white shadow-sm'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="issue-resolution-note" className="label-field">
                הערת פתרון / מעקב טיפול
              </label>
              <textarea
                id="issue-resolution-note"
                rows={3}
                value={issueResolutionNote}
                onChange={(e) => setIssueResolutionNote(e.target.value)}
                placeholder="פרטו מה בוצע לפתרון התקלה (למשל: הוחלפה משאבת אוויר, נוקה מסנן)..."
                className="input-field"
              />
              {issueNextStatus === 'resolved' && (
                <p className="mt-1.5 text-xs text-emerald-700">
                  שמירה כ&ldquo;טופלה&rdquo; תתעד אוטומטית את שמך ({currentAdmin.display_name})
                  ואת שעת הפתרון המדויקת.
                </p>
              )}
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Care Log Modal */}
      <Modal
        isOpen={Boolean(editingLog)}
        onClose={() => {
          if (!savingLog) setEditingLog(null);
        }}
        title="תיקון ועריכת רשומת טיפול"
        subtitle={
          editingLog
            ? `אקווריום: ${aquariumsById[editingLog.aquarium_id]?.code_or_name ?? editingLog.aquarium_id} • בוצע על ידי: ${editingLog.user_display_name}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              disabled={savingLog}
              onClick={() => setEditingLog(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="submit"
              form="admin-edit-carelog-form"
              disabled={savingLog}
              className="btn-primary py-2"
            >
              {savingLog ? 'שומר תיקון...' : 'שמירת תיקון'}
            </button>
          </>
        }
      >
        {editingLog && (
          <form
            id="admin-edit-carelog-form"
            onSubmit={handleSaveCareLog}
            className="space-y-4"
          >
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-900">
              שמירת שינוי תסמן את הרשומה בתווית <strong>עודכן ע״י מנהל</strong> ותשמור
              את מזהה המנהל המעודכן לצורכי בקרה.
            </div>

            <div>
              <label htmlFor="edit-log-action" className="label-field">
                סוג פעולה
              </label>
              <select
                id="edit-log-action"
                value={editLogActionType}
                onChange={(e) => setEditLogActionType(e.target.value)}
                className="input-field"
              >
                {availableActionTypes.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-log-date" className="label-field">
                תאריך ביצוע (שעון ישראל)
              </label>
              <input
                id="edit-log-date"
                type="date"
                required
                value={editLogDateKey}
                onChange={(e) => setEditLogDateKey(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="edit-log-note" className="label-field">
                הערה
              </label>
              <textarea
                id="edit-log-note"
                rows={3}
                value={editLogNote}
                onChange={(e) => setEditLogNote(e.target.value)}
                placeholder="הוסיפו או תקנו הערה לרשומת הטיפול..."
                className="input-field"
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Confirm Delete Care Log Modal */}
      <Modal
        isOpen={Boolean(confirmDeleteLog)}
        onClose={() => {
          if (!deletingLog) setConfirmDeleteLog(null);
        }}
        title="אישור מחיקת רשומת טיפול"
        footer={
          <>
            <button
              type="button"
              disabled={deletingLog}
              onClick={() => setConfirmDeleteLog(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="button"
              disabled={deletingLog}
              onClick={handleDeleteCareLog}
              className="btn-danger py-2"
            >
              {deletingLog ? 'מוחק...' : 'כן, מחק רשומה'}
            </button>
          </>
        }
      >
        {confirmDeleteLog && (
          <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
            <p>
              האם למחוק את רשומת הטיפול ({confirmDeleteLog.action_type}) של{' '}
              <span className="font-bold text-slate-900">
                {confirmDeleteLog.user_display_name}
              </span>{' '}
              מתאריך {formatIsraelShortDate(confirmDeleteLog.date_key)}?
            </p>
            <p className="text-xs text-slate-500">
              מחיקת רשומה שגויה תסיר אותה מיידית מיומן ההיסטוריה ומטבלת המעקב היומי (אם
              בוצעה היום, האקווריום יחזור לסטטוס ממתין לטיפול).
            </p>
          </div>
        )}
      </Modal>

      {/* Full-Size Issue Photo Preview Modal */}
      <Modal
        isOpen={Boolean(previewPhotoIssue?.photo_data_url)}
        onClose={() => setPreviewPhotoIssue(null)}
        title="צילום תקלה מצורף"
        subtitle={
          previewPhotoIssue
            ? `אקווריום: ${aquariumsById[previewPhotoIssue.aquarium_id]?.code_or_name ?? previewPhotoIssue.aquarium_id} • דווח על ידי ${previewPhotoIssue.reported_by_name}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          <button
            type="button"
            onClick={() => setPreviewPhotoIssue(null)}
            className="btn-secondary py-2"
          >
            סגירה
          </button>
        }
      >
        {previewPhotoIssue?.photo_data_url && (
          <div className="space-y-3 text-right">
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-800">
              {previewPhotoIssue.description}
            </p>
            <div className="flex items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-950/5 p-2">
              <img
                src={previewPhotoIssue.photo_data_url}
                alt={`צילום תקלה - ${previewPhotoIssue.description}`}
                className="max-h-[65vh] w-auto max-w-full rounded-xl object-contain"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Delete Issue Modal */}
      <Modal
        isOpen={Boolean(confirmDeleteIssue)}
        onClose={() => {
          if (!deletingIssue) setConfirmDeleteIssue(null);
        }}
        title="אישור מחיקת דיווח תקלה"
        footer={
          <>
            <button
              type="button"
              disabled={deletingIssue}
              onClick={() => setConfirmDeleteIssue(null)}
              className="btn-secondary py-2"
            >
              ביטול
            </button>
            <button
              type="button"
              disabled={deletingIssue}
              onClick={handleDeleteIssue}
              className="btn-danger py-2"
            >
              {deletingIssue ? 'מוחק...' : 'כן, מחק דיווח'}
            </button>
          </>
        }
      >
        {confirmDeleteIssue && (
          <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
            <p>
              האם למחוק לצמיתות את דיווח התקלה &ldquo;{confirmDeleteIssue.description}&rdquo;?
            </p>
            <p className="text-xs text-slate-500">
              לתיעוד תקלה שטופלה עדיף לסמן אותה כ&ldquo;טופלה&rdquo; כדי לשמור היסטוריית
              תחזוקה. השתמשו במחיקה רק לדיווחים שגויים או כפולים.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
