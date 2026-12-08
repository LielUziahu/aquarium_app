import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Fish,
  RotateCcw,
  Thermometer,
} from 'lucide-react';
import type { Aquarium, CareLog, IssueReport, User } from '../../types/models';
import {
  getIsraelDateKey,
  shiftIsraelDateKey,
} from '../../utils/israelTime';
import {
  buildAquariumsCsv,
  buildCareLogsCsv,
  buildIssueReportsCsv,
  buildTemperatureLogsCsv,
  downloadCsv,
  extractIsraelDateKey,
  filterByDateRange,
} from '../../utils/csvExport';
import { useToast } from '../../components/common';

interface AdminExportTabProps {
  aquariums: Aquarium[];
  careLogs: CareLog[];
  issues: IssueReport[];
  usersById: Record<string, User>;
  aquariumsById: Record<string, Aquarium>;
}

export function AdminExportTab({
  aquariums,
  careLogs,
  issues,
  usersById,
  aquariumsById,
}: AdminExportTabProps) {
  const { showToast } = useToast();
  const todayKey = getIsraelDateKey();

  const [fromDate, setFromDate] = useState<string>(shiftIsraelDateKey(todayKey, -30));
  const [toDate, setToDate] = useState<string>(todayKey);
  const [includeClosedAquariums, setIncludeClosedAquariums] = useState<boolean>(true);
  const [filterAquariumsByCreationDate, setFilterAquariumsByCreationDate] =
    useState<boolean>(false);
  const [tempAquariumFilter, setTempAquariumFilter] = useState<string>('all');

  const filteredAquariums = useMemo(() => {
    const base = includeClosedAquariums
      ? aquariums
      : aquariums.filter((aq) => aq.status === 'active');
    if (!filterAquariumsByCreationDate) {
      return base;
    }
    return filterByDateRange(
      base,
      (aq) => extractIsraelDateKey(aq.created_at),
      fromDate,
      toDate
    );
  }, [aquariums, includeClosedAquariums, filterAquariumsByCreationDate, fromDate, toDate]);

  const filteredCareLogs = useMemo(
    () => filterByDateRange(careLogs, (log) => log.date_key, fromDate, toDate),
    [careLogs, fromDate, toDate]
  );

  const filteredTemperatureLogs = useMemo(
    () =>
      filteredCareLogs.filter(
        (log) =>
          typeof log.temperature_c === 'number' &&
          Number.isFinite(log.temperature_c) &&
          (tempAquariumFilter === 'all' || log.aquarium_id === tempAquariumFilter)
      ),
    [filteredCareLogs, tempAquariumFilter]
  );

  const filteredIssues = useMemo(
    () =>
      filterByDateRange(
        issues,
        (issue) => extractIsraelDateKey(issue.reported_at),
        fromDate,
        toDate
      ),
    [issues, fromDate, toDate]
  );

  const dateRangeSuffix = useMemo(() => {
    if (fromDate && toDate) return `${fromDate}_עד_${toDate}`;
    if (fromDate) return `מ_${fromDate}`;
    if (toDate) return `עד_${toDate}`;
    return `כל_התאריכים_${todayKey}`;
  }, [fromDate, toDate, todayKey]);

  const applyPreset = (preset: 'today' | 'week' | 'month' | 'current_month' | 'all') => {
    if (preset === 'today') {
      setFromDate(todayKey);
      setToDate(todayKey);
    } else if (preset === 'week') {
      setFromDate(shiftIsraelDateKey(todayKey, -6));
      setToDate(todayKey);
    } else if (preset === 'month') {
      setFromDate(shiftIsraelDateKey(todayKey, -29));
      setToDate(todayKey);
    } else if (preset === 'current_month') {
      setFromDate(`${todayKey.slice(0, 7)}-01`);
      setToDate(todayKey);
    } else {
      setFromDate('');
      setToDate('');
    }
  };

  const handleExportAquariums = () => {
    const csv = buildAquariumsCsv(filteredAquariums, usersById);
    downloadCsv(`אקווריומים_${dateRangeSuffix}.csv`, csv);
    showToast(
      `יוצאו ${filteredAquariums.length} רשומות אקווריומים לקובץ נתונים בעברית`,
      'success'
    );
  };

  const handleExportCareLogs = () => {
    const csv = buildCareLogsCsv(filteredCareLogs, aquariumsById, usersById);
    downloadCsv(`יומן_טיפולים_${dateRangeSuffix}.csv`, csv);
    showToast(
      `יוצאו ${filteredCareLogs.length} רשומות טיפולים לקובץ נתונים בעברית`,
      'success'
    );
  };

  const handleExportIssues = () => {
    const csv = buildIssueReportsCsv(filteredIssues, aquariumsById, usersById);
    downloadCsv(`דיווחי_תקלות_${dateRangeSuffix}.csv`, csv);
    showToast(
      `יוצאו ${filteredIssues.length} דיווחי תקלות לקובץ נתונים בעברית`,
      'success'
    );
  };

  const handleExportTemperatureLogs = () => {
    const csv = buildTemperatureLogsCsv(
      filteredTemperatureLogs,
      aquariumsById,
      usersById
    );
    const tankSuffix =
      tempAquariumFilter !== 'all' && aquariumsById[tempAquariumFilter]
        ? `_${aquariumsById[tempAquariumFilter].code_or_name.replace(/\s+/g, '_')}`
        : '';
    downloadCsv(`יומן_טמפרטורות${tankSuffix}_${dateRangeSuffix}.csv`, csv);
    showToast(
      `יוצאו ${filteredTemperatureLogs.length} מדידות טמפרטורה למעקב`,
      'success'
    );
  };

  const isDateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);

  return (
    <div dir="rtl" className="space-y-6 text-right">
      {/* Info banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-4">
        <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
        <div className="space-y-1 text-sm">
          <p className="font-bold text-teal-950">
            ייצוא נתונים לקובץ גיליון אלקטרוני בקידוד עברי מלא
          </p>
          <p className="text-teal-900/80 leading-relaxed">
            הקבצים מיוצאים עם קידוד עברי תקני ונפתחים בצורה תקינה ישירות באקסל ובגוגל
            שיטס ללא ג׳יבריש, עם כותרות עמודות בעברית ותאריכים לפי שעון ישראל.
          </p>
        </div>
      </div>

      {/* Date Range Filter Card */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">
              סינון טווח תאריכים לייצוא
            </h2>
          </div>
          <button
            type="button"
            onClick={() => applyPreset('all')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            נקה טווח (כל התאריכים)
          </button>
        </div>

        {/* Quick range presets */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'today' as const, label: 'היום' },
            { id: 'week' as const, label: '7 ימים אחרונים' },
            { id: 'month' as const, label: '30 ימים אחרונים' },
            { id: 'current_month' as const, label: 'החודש הנוכחי' },
            { id: 'all' as const, label: 'כל ההיסטוריה' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="export-from-date" className="label-field">
              מתאריך
            </label>
            <input
              id="export-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label htmlFor="export-to-date" className="label-field">
              עד תאריך
            </label>
            <input
              id="export-to-date"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="input-field"
            />
          </div>
        </div>

        {isDateRangeInvalid && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800">
            טווח התאריכים אינו תקין: תאריך ההתחלה מאוחר מתאריך הסיום.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-5 border-t border-slate-100 pt-3 text-sm text-slate-700">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeClosedAquariums}
              onChange={(e) => setIncludeClosedAquariums(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500"
            />
            <span>כלול אקווריומים סגורים בייצוא האקווריומים</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={filterAquariumsByCreationDate}
              onChange={(e) => setFilterAquariumsByCreationDate(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500"
            />
            <span>סנן אקווריומים לפי תאריך היצירה בטווח שנבחר</span>
          </label>
        </div>
      </section>

      {/* Export Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card 1: Aquariums */}
        <article className="card flex flex-col justify-between p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <Fish className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-extrabold text-teal-900">
                {filteredAquariums.length} רשומות
              </span>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">ייצוא אקווריומים</h3>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                שם/קוד, מיקום / חממה, ייעוד, תיאור, תכולה, תלמיד אחראי, חברי קבוצה, ימי
                טיפול, סוג פעולה, תפריט האכלה, סטטוס ותאריכי יצירה וסגירה.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDateRangeInvalid}
            onClick={handleExportAquariums}
            className="btn-primary mt-5 w-full"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            הורדת קובץ אקווריומים
          </button>
        </article>

        {/* Card 2: Daily Care Logs */}
        <article className="card flex flex-col justify-between p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <ClipboardList className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-900">
                {filteredCareLogs.length} רשומות
              </span>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">ייצוא יומן טיפולים</h3>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                כל האכלות והטיפולים בטווח התאריכים שנבחר, כולל שם האקווריום, המבצע,
                שעת הביצוע בשעון ישראל, הערות וציון עריכת מנהל.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDateRangeInvalid}
            onClick={handleExportCareLogs}
            className="btn-primary mt-5 w-full"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            הורדת יומן טיפולים
          </button>
        </article>

        {/* Card 3: Issue Reports */}
        <article className="card flex flex-col justify-between p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-extrabold text-rose-900">
                {filteredIssues.length} רשומות
              </span>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">ייצוא דיווחי תקלות</h3>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                פירוט מלא של תקלות בטווח התאריכים, כולל סטטוס טיפול, ציון צילום מצורף,
                שם המדווח, שעת דיווח, שם הגורם שפתר, שעת פתרון והערת פתרון.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDateRangeInvalid}
            onClick={handleExportIssues}
            className="btn-primary mt-5 w-full"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            הורדת דיווחי תקלות
          </button>
        </article>

        {/* Card 4: Temperature Tracking Logs */}
        <article className="card flex flex-col justify-between p-5 border-orange-200/80">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-50 text-orange-700">
                <Thermometer className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-extrabold text-orange-900">
                {filteredTemperatureLogs.length} מדידות
              </span>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                ייצוא יומן טמפרטורות
              </h3>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                טבלת מדידות טמפרטורה (°C) למעקב וגרפים באקסל — מסוננת לפי טווח
                התאריכים וניתן לבחור אקווריום ספציפי או את כל המיכלים.
              </p>
            </div>

            <div>
              <label
                htmlFor="export-temp-aquarium"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                סינון לפי אקווריום
              </label>
              <select
                id="export-temp-aquarium"
                value={tempAquariumFilter}
                onChange={(e) => setTempAquariumFilter(e.target.value)}
                className="input-field py-2 text-xs"
              >
                <option value="all">כל האקווריומים</option>
                {aquariums.map((aq) => (
                  <option key={aq.id} value={aq.id}>
                    {aq.code_or_name}
                    {aq.location ? ` (${aq.location})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={isDateRangeInvalid || filteredTemperatureLogs.length === 0}
            onClick={handleExportTemperatureLogs}
            className="btn-primary mt-5 w-full"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            הורדת יומן טמפרטורות
          </button>
        </article>
      </div>

      {/* Footer note */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        <span>
          סה״כ במערכת כרגע: {aquariums.length} אקווריומים • {careLogs.length} רשומות טיפול •{' '}
          {issues.length} דיווחי תקלות
        </span>
      </div>
    </div>
  );
}
