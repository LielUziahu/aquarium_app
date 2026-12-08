import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  QrCode,
  Search,
  Shield,
  Sparkles,
  Thermometer,
} from 'lucide-react';
import {
  isCleaningCareLog,
  subscribeAquarium,
  subscribeCareLogsForAquarium,
  subscribeIssuesForAquarium,
  subscribeUsers,
} from '../services';
import type { Aquarium, CareLog, IssueReport, User } from '../types/models';
import {
  formatIsraelDateTime,
  formatIsraelDateWithDay,
  formatIsraelTime,
  toMillis,
} from '../utils/israelTime';
import { evaluateTemperatureRange } from '../utils/tempRange';
import { buildTemperatureLogsCsv, downloadCsv } from '../utils/csvExport';
import {
  AquariumStatusBadge,
  EmptyState,
  ErrorAlert,
  IssueStatusBadge,
  LoadingSpinner,
  LocationBadge,
  PhotoLightboxModal,
  TemperatureChart,
} from '../components/common';

type HistoryFilter = 'all' | 'care' | 'issues';

type TimelineEntry =
  | { kind: 'care'; sortMs: number; log: CareLog }
  | { kind: 'issue'; sortMs: number; issue: IssueReport };

export function AquariumHistoryPage() {
  const { id } = useParams<{ id: string }>();

  const [aquarium, setAquarium] = useState<Aquarium | null>(null);
  const [careLogs, setCareLogs] = useState<CareLog[]>([]);
  const [issues, setIssues] = useState<IssueReport[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubAq = subscribeAquarium(
      id,
      (aq) => {
        setAquarium(aq);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubLogs = subscribeCareLogsForAquarium(id, (logs) => setCareLogs(logs));
    const unsubIssues = subscribeIssuesForAquarium(id, (list) => setIssues(list));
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
  }, [id]);

  const usersById = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const openIssuesCount = useMemo(
    () =>
      issues.filter((i) => i.status === 'open' || i.status === 'in_progress').length,
    [issues]
  );

  const temperatureLogs = useMemo(
    () =>
      careLogs.filter(
        (log) =>
          typeof log.temperature_c === 'number' &&
          Number.isFinite(log.temperature_c)
      ),
    [careLogs]
  );

  const handleExportTankTemperatureCsv = () => {
    if (!aquarium || temperatureLogs.length === 0) return;
    const usersRecord: Record<string, User> = {};
    users.forEach((u) => {
      usersRecord[u.uid] = u;
    });
    const csv = buildTemperatureLogsCsv(
      temperatureLogs,
      { [aquarium.id]: aquarium },
      usersRecord
    );
    const safeName = aquarium.code_or_name.trim().replace(/\s+/g, '_');
    downloadCsv(`יומן_טמפרטורות_${safeName}.csv`, csv);
  };

  const timeline = useMemo<TimelineEntry[]>(() => {
    const entries: TimelineEntry[] = [];
    if (filter === 'all' || filter === 'care') {
      careLogs.forEach((log) => {
        entries.push({
          kind: 'care',
          sortMs: toMillis(log.performed_at) || toMillis(log.date_key),
          log,
        });
      });
    }
    if (filter === 'all' || filter === 'issues') {
      issues.forEach((issue) => {
        entries.push({
          kind: 'issue',
          sortMs: toMillis(issue.reported_at),
          issue,
        });
      });
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? entries.filter((entry) => {
          if (entry.kind === 'care') {
            return [
              entry.log.action_type,
              entry.log.user_display_name,
              entry.log.note ?? '',
              entry.log.date_key,
            ]
              .join(' ')
              .toLowerCase()
              .includes(q);
          }
          return [
            entry.issue.description,
            entry.issue.reported_by_name,
            entry.issue.resolution_note ?? '',
          ]
            .join(' ')
            .toLowerCase()
            .includes(q);
        })
      : entries;

    return filtered.sort((a, b) => b.sortMs - a.sortMs);
  }, [careLogs, issues, filter, searchQuery]);

  if (loading) {
    return <LoadingSpinner fullPage label="טוען היסטוריית אקווריום..." />;
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <ErrorAlert title="שגיאה בטעינת ההיסטוריה" message={error} />
        <Link to="/aquariums" className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    );
  }

  if (!aquarium) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <ErrorAlert
          title="האקווריום לא נמצא"
          message="לא נמצא אקווריום תואם להצגת היסטוריה."
        />
        <Link to="/aquariums" className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    );
  }

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-6 text-right">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to={`/aquariums/${aquarium.id}`}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900"
          >
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            חזרה לדף האקווריום
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              היסטוריית פעילות: {aquarium.code_or_name}
            </h1>
            <AquariumStatusBadge status={aquarium.status} />
            <LocationBadge location={aquarium.location} />
          </div>
          {aquarium.status === 'closed' && aquarium.closed_at && (
            <p className="mt-1 text-xs font-medium text-slate-500">
              האקווריום נסגר בתאריך {formatIsraelDateTime(aquarium.closed_at)} — ההיסטוריה שמורה לצפייה בלבד.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {temperatureLogs.length > 0 && (
            <button
              type="button"
              onClick={handleExportTankTemperatureCsv}
              className="btn-secondary"
            >
              <Download className="h-4 w-4 text-orange-600" aria-hidden="true" />
              ייצוא טמפרטורות ({temperatureLogs.length})
            </button>
          )}
          <Link to={`/aquariums/${aquarium.id}/qr`} className="btn-secondary">
            <QrCode className="h-4 w-4" aria-hidden="true" />
            תווית QR
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="text-xs font-semibold text-slate-500">סה״כ טיפולים</div>
          <div className="mt-1 text-2xl font-extrabold text-teal-800">
            {careLogs.length}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-slate-500">סה״כ תקלות</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            {issues.length}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-slate-500">תקלות פתוחות</div>
          <div
            className={`mt-1 text-2xl font-extrabold ${
              openIssuesCount > 0 ? 'text-rose-600' : 'text-emerald-700'
            }`}
          >
            {openIssuesCount}
          </div>
        </div>
      </div>

      {/* Interactive 7/30-Day Temperature Chart */}
      {(temperatureLogs.length > 0 || aquarium.requires_temp_check) && (
        <TemperatureChart
          logs={careLogs}
          tempMinC={aquarium.temp_min_c}
          tempMaxC={aquarium.temp_max_c}
        />
      )}

      {/* Filter & Search Bar */}
      <div className="card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="סינון סוג רשומות"
          className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 sm:w-80"
        >
          {(
            [
              { id: 'all', label: `הכל (${careLogs.length + issues.length})` },
              { id: 'care', label: `טיפולים (${careLogs.length})` },
              { id: 'issues', label: `תקלות (${issues.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-2.5 py-2 text-xs font-bold transition ${
                filter === tab.id
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="חיפוש לפי מבצע, הערה או תיאור..."
            aria-label="חיפוש בהיסטוריה"
            className="input-field pr-9"
          />
        </div>
      </div>

      {/* Chronological Timeline */}
      {timeline.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" aria-hidden="true" />}
          title="אין רשומות להצגה"
          description="עדיין לא תועדו טיפולים או תקלות התואמים לסינון שנבחר."
        />
      ) : (
        <ol className="space-y-3">
          {timeline.map((entry) => {
            if (entry.kind === 'care') {
              const { log } = entry;
              const isCleaning = isCleaningCareLog(log);
              const editorAdmin = log.updated_by_admin_id
                ? usersById.get(log.updated_by_admin_id)
                : null;
              const timeStr = formatIsraelTime(log.performed_at);
              const tempStatus =
                typeof log.temperature_c === 'number'
                  ? evaluateTemperatureRange(log.temperature_c, aquarium)
                  : null;

              return (
                <li
                  key={`care-${log.id}`}
                  className={`card border-r-4 p-4 sm:p-5 ${
                    isCleaning ? 'border-r-sky-500' : 'border-r-emerald-500'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          isCleaning
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {isCleaning ? (
                          <Sparkles className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-900">
                            {log.action_type}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              isCleaning
                                ? 'bg-sky-50 text-sky-800'
                                : 'bg-emerald-50 text-emerald-800'
                            }`}
                          >
                            בוצע ע״י {log.user_display_name}
                          </span>
                          {typeof log.temperature_c === 'number' && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${
                                tempStatus?.outOfRange
                                  ? 'border-rose-300 bg-rose-100 text-rose-900'
                                  : 'border-orange-200 bg-orange-50 text-orange-900'
                              }`}
                            >
                              <Thermometer
                                className={`h-3 w-3 ${
                                  tempStatus?.outOfRange
                                    ? 'text-rose-600'
                                    : 'text-orange-600'
                                }`}
                                aria-hidden="true"
                              />
                              <span dir="ltr">{log.temperature_c}°C</span>
                              {tempStatus?.outOfRange && <span>(חריגה!)</span>}
                            </span>
                          )}
                          {log.updated_by_admin_id && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                              <Shield className="h-3 w-3" aria-hidden="true" />
                              עודכן ע״י מנהל
                              {editorAdmin ? ` (${editorAdmin.display_name})` : ''}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{formatIsraelDateWithDay(log.date_key)}</span>
                          {timeStr && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              שעה {timeStr}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {log.note && (
                    <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
                      <span className="font-semibold text-slate-500">הערה: </span>
                      {log.note}
                    </p>
                  )}
                </li>
              );
            }

            const { issue } = entry;
            const resolver = issue.resolved_by_user_id
              ? usersById.get(issue.resolved_by_user_id)
              : null;

            return (
              <li
                key={`issue-${issue.id}`}
                className={`card border-r-4 p-4 sm:p-5 ${
                  issue.status === 'resolved'
                    ? 'border-r-slate-400'
                    : issue.status === 'in_progress'
                      ? 'border-r-orange-500'
                      : 'border-r-rose-500'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        issue.status === 'resolved'
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-rose-50 text-rose-600'
                      }`}
                    >
                      <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">
                          דיווח תקלה: {issue.description}
                        </span>
                        <IssueStatusBadge status={issue.status} />
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        דווח ע״י{' '}
                        <span className="font-semibold text-slate-700">
                          {issue.reported_by_name}
                        </span>
                        {issue.reported_at && (
                          <span> • {formatIsraelDateTime(issue.reported_at)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {issue.photo_data_url && (
                  <div className="mt-3">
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
                      className="group inline-flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-1.5 pr-2 transition hover:border-teal-300 hover:bg-teal-50/40"
                    >
                      <img
                        src={issue.photo_data_url}
                        alt={`צילום תקלה: ${issue.description}`}
                        className="h-14 w-14 rounded-lg object-cover shadow-sm"
                      />
                      <span className="inline-flex items-center gap-1 pl-2 text-xs font-bold text-teal-800 group-hover:underline">
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        הגדלת צילום התקלה
                      </span>
                    </button>
                  </div>
                )}

                {(issue.resolution_note || issue.status === 'resolved') && (
                  <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-950 space-y-1">
                    {issue.resolution_note && (
                      <p className="text-sm">
                        <span className="font-bold">הערת פתרון: </span>
                        {issue.resolution_note}
                      </p>
                    )}
                    {issue.status === 'resolved' && (
                      <p className="text-emerald-800">
                        טופלה
                        {resolver ? ` ע״י ${resolver.display_name}` : ''}
                        {issue.resolved_at
                          ? ` בתאריך ${formatIsraelDateTime(issue.resolved_at)}`
                          : ''}
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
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
