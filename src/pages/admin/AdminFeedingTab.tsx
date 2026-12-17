import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  DAILY_FEEDINGS_OPTIONS,
  type Aquarium,
  type FeedingPlanItem,
  type SystemSettings,
  type User,
} from '../../types/models';
import {
  bulkStandardizeFoodAcrossAquariums,
  getAquariumDailyFeedingsCount,
  MAX_FEEDING_PLAN_ITEMS,
  normalizeFeedingPlan,
  translateFirestoreError,
  updateAquarium,
} from '../../services';
import {
  AquariumStatusBadge,
  EmptyState,
  ErrorAlert,
  LocationBadge,
  useToast,
} from '../../components/common';

interface AdminFeedingTabProps {
  aquariums: Aquarium[];
  settings: SystemSettings;
  usersById: Record<string, User>;
  currentAdmin: User;
}

interface AquariumFeedingDraft {
  rows: FeedingPlanItem[];
  dailyFeedingsCount: number;
}

type PlanFilter = 'all' | 'with_plan' | 'missing_plan';

function plansEqual(a: FeedingPlanItem[], b: FeedingPlanItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      (a[i].food ?? '').trim() !== (b[i].food ?? '').trim() ||
      (a[i].amount ?? '').trim() !== (b[i].amount ?? '').trim()
    ) {
      return false;
    }
  }
  return true;
}

export function AdminFeedingTab({
  aquariums,
  settings,
  usersById,
  currentAdmin,
}: AdminFeedingTabProps) {
  const { showToast } = useToast();

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'closed' | 'all'>(
    'active'
  );
  const [planFilter, setPlanFilter] = useState<PlanFilter>('all');

  // Bulk food standardization tool state
  const [sourceFood, setSourceFood] = useState('');
  const [targetFood, setTargetFood] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [includeClosedInBulk, setIncludeClosedInBulk] = useState(false);
  const [standardizing, setStandardizing] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // Per-aquarium inline drafts (only populated for aquariums currently being edited)
  const [draftsById, setDraftsById] = useState<
    Record<string, AquariumFeedingDraft>
  >({});
  const [savingById, setSavingById] = useState<Record<string, boolean>>({});
  const [savingAll, setSavingAll] = useState(false);
  const [rowErrorById, setRowErrorById] = useState<Record<string, string>>({});

  // Aggregate unique foods across active (or all) aquariums for standardization chips & autocomplete
  const foodCatalog = useMemo(() => {
    const counts = new Map<
      string,
      { label: string; aquariumCount: number; amounts: Set<string> }
    >();
    for (const aq of aquariums) {
      if (!includeClosedInBulk && aq.status !== 'active') continue;
      const seenInTank = new Set<string>();
      for (const item of aq.feeding_plan ?? []) {
        const cleanFood = (item.food ?? '').trim();
        const cleanAmount = (item.amount ?? '').trim();
        if (!cleanFood) continue;
        const key = cleanFood.toLocaleLowerCase('he');
        const entry = counts.get(key) ?? {
          label: cleanFood,
          aquariumCount: 0,
          amounts: new Set<string>(),
        };
        if (!seenInTank.has(key)) {
          entry.aquariumCount += 1;
          seenInTank.add(key);
        }
        if (cleanAmount) entry.amounts.add(cleanAmount);
        counts.set(key, entry);
      }
    }
    return Array.from(counts.values()).sort(
      (a, b) =>
        b.aquariumCount - a.aquariumCount ||
        a.label.localeCompare(b.label, 'he')
    );
  }, [aquariums, includeClosedInBulk]);

  const allDistinctFoodNames = useMemo(
    () => foodCatalog.map((item) => item.label),
    [foodCatalog]
  );

  const availableLocations = useMemo(() => {
    const set = new Set<string>(settings.locations ?? []);
    for (const aq of aquariums) {
      if (aq.location?.trim()) set.add(aq.location.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'he'));
  }, [settings.locations, aquariums]);

  const kpi = useMemo(() => {
    const active = aquariums.filter((a) => a.status === 'active');
    const withPlan = active.filter(
      (a) => (a.feeding_plan?.length ?? 0) > 0
    ).length;
    return {
      activeTotal: active.length,
      withPlan,
      missingPlan: active.length - withPlan,
      uniqueFoods: foodCatalog.length,
    };
  }, [aquariums, foodCatalog.length]);

  const matchingBulkCount = useMemo(() => {
    const q = sourceFood.trim().toLocaleLowerCase('he');
    if (!q) return 0;
    let count = 0;
    for (const aq of aquariums) {
      if (!includeClosedInBulk && aq.status !== 'active') continue;
      if (
        (aq.feeding_plan ?? []).some(
          (row) => (row.food ?? '').trim().toLocaleLowerCase('he') === q
        )
      ) {
        count += 1;
      }
    }
    return count;
  }, [aquariums, sourceFood, includeClosedInBulk]);

  const filteredAquariums = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('he');
    return aquariums.filter((aq) => {
      if (statusFilter !== 'all' && aq.status !== statusFilter) return false;
      if (
        locationFilter !== 'all' &&
        (aq.location?.trim() ?? '') !== locationFilter
      ) {
        return false;
      }
      const hasPlan = (aq.feeding_plan?.length ?? 0) > 0;
      if (planFilter === 'with_plan' && !hasPlan) return false;
      if (planFilter === 'missing_plan' && hasPlan) return false;
      if (!q) return true;

      const leadName = usersById[aq.lead_student_id]?.display_name ?? '';
      const teacherNames = (aq.teacher_ids ?? [])
        .map((id) => usersById[id]?.display_name ?? '')
        .filter(Boolean);
      const foodText = (aq.feeding_plan ?? [])
        .map((f) => `${f.food} ${f.amount}`)
        .join(' ');
      const haystack = [
        aq.code_or_name,
        aq.location ?? '',
        aq.purpose,
        leadName,
        ...teacherNames,
        foodText,
      ]
        .join(' ')
        .toLocaleLowerCase('he');
      return haystack.includes(q);
    });
  }, [
    aquariums,
    statusFilter,
    locationFilter,
    planFilter,
    searchQuery,
    usersById,
  ]);

  const getEffectiveDraft = (aq: Aquarium): AquariumFeedingDraft => {
    const draft = draftsById[aq.id];
    if (draft) return draft;
    return {
      rows: (aq.feeding_plan ?? []).map((item) => ({
        food: item.food,
        amount: item.amount,
      })),
      dailyFeedingsCount: getAquariumDailyFeedingsCount(aq),
    };
  };

  const isAquariumDirty = (aq: Aquarium): boolean => {
    const draft = draftsById[aq.id];
    if (!draft) return false;
    const origRows = (aq.feeding_plan ?? []).map((item) => ({
      food: item.food,
      amount: item.amount,
    }));
    const origCount = getAquariumDailyFeedingsCount(aq);
    return (
      draft.dailyFeedingsCount !== origCount || !plansEqual(draft.rows, origRows)
    );
  };

  const dirtyAquariums = useMemo(
    () => aquariums.filter((aq) => isAquariumDirty(aq)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aquariums, draftsById]
  );

  const updateDraft = (
    aq: Aquarium,
    updater: (prev: AquariumFeedingDraft) => AquariumFeedingDraft
  ) => {
    setRowErrorById((prev) => {
      if (!prev[aq.id]) return prev;
      const next = { ...prev };
      delete next[aq.id];
      return next;
    });
    setDraftsById((prev) => {
      const current = prev[aq.id] ?? {
        rows: (aq.feeding_plan ?? []).map((item) => ({
          food: item.food,
          amount: item.amount,
        })),
        dailyFeedingsCount: getAquariumDailyFeedingsCount(aq),
      };
      return {
        ...prev,
        [aq.id]: updater(current),
      };
    });
  };

  const resetDraft = (aqId: string) => {
    setDraftsById((prev) => {
      const next = { ...prev };
      delete next[aqId];
      return next;
    });
    setRowErrorById((prev) => {
      const next = { ...prev };
      delete next[aqId];
      return next;
    });
  };

  const handleSaveAquarium = async (aq: Aquarium): Promise<boolean> => {
    const draft = draftsById[aq.id];
    if (!draft) return true;

    let normalizedPlan: FeedingPlanItem[];
    try {
      normalizedPlan = normalizeFeedingPlan(draft.rows);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'בכל שורה בתפריט ההאכלה יש להזין גם מזון וגם כמות.';
      setRowErrorById((prev) => ({ ...prev, [aq.id]: msg }));
      return false;
    }

    setSavingById((prev) => ({ ...prev, [aq.id]: true }));
    try {
      await updateAquarium(
        aq.id,
        {
          feeding_plan: normalizedPlan,
          daily_feedings_count: draft.dailyFeedingsCount,
        },
        currentAdmin,
        settings
      );
      resetDraft(aq.id);
      showToast(`תפריט ההאכלה של "${aq.code_or_name}" נשמר בהצלחה`, 'success');
      return true;
    } catch (err) {
      const msg = translateFirestoreError(
        err,
        'שגיאה בשמירת תפריט ההאכלה. נסו שוב.'
      );
      setRowErrorById((prev) => ({ ...prev, [aq.id]: msg }));
      showToast(msg, 'error');
      return false;
    } finally {
      setSavingById((prev) => ({ ...prev, [aq.id]: false }));
    }
  };

  const handleSaveAllDirty = async () => {
    if (dirtyAquariums.length === 0 || savingAll) return;
    setSavingAll(true);
    let okCount = 0;
    let failCount = 0;
    for (const aq of dirtyAquariums) {
      const ok = await handleSaveAquarium(aq);
      if (ok) okCount += 1;
      else failCount += 1;
    }
    setSavingAll(false);
    if (okCount > 0 && failCount === 0) {
      showToast(`נשמרו תפריטי ההאכלה עבור ${okCount} אקווריומים בהצלחה`, 'success');
    } else if (failCount > 0) {
      showToast(
        `נשמרו ${okCount} אקווריומים; ${failCount} אקווריומים דורשים תיקון לפני שמירה`,
        'warning'
      );
    }
  };

  const handleBulkStandardize = async (e: React.FormEvent) => {
    e.preventDefault();
    setBulkError(null);
    if (!sourceFood.trim() || !targetFood.trim()) {
      setBulkError('יש לבחור/להזין את שם המזון הקיים ואת השם התקני החדש.');
      return;
    }
    if (matchingBulkCount === 0) {
      setBulkError('לא נמצאו אקווריומים עם שם המזון שצוין.');
      return;
    }

    setStandardizing(true);
    try {
      const res = await bulkStandardizeFoodAcrossAquariums(
        aquariums,
        sourceFood,
        targetFood,
        currentAdmin,
        {
          targetAmount: targetAmount.trim() || undefined,
          includeClosed: includeClosedInBulk,
        }
      );
      if (res.updatedAquariums === 0) {
        showToast('לא בוצעו שינויים — השם והכמות כבר תואמים.', 'info');
      } else {
        showToast(
          `תוקנן בהצלחה: עודכנו ${res.updatedRows} שורות מזון ב-${res.updatedAquariums} אקווריומים`,
          'success'
        );
        // Clear any stale local drafts for standardized aquariums
        setDraftsById({});
        setSourceFood('');
        setTargetFood('');
        setTargetAmount('');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בתקנון המזון המרוכז.';
      setBulkError(msg);
      showToast(msg, 'error');
    } finally {
      setStandardizing(false);
    }
  };

  return (
    <div className="space-y-6 text-right" dir="rtl">
      {/* Shared autocomplete list of existing food names */}
      <datalist id="standard-food-names-list">
        {allDistinctFoodNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {/* Top KPI Summary Cards (Clickable Quick Filters) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('active');
            setPlanFilter('all');
          }}
          className={`card p-4 text-right transition hover:shadow-md cursor-pointer ${
            planFilter === 'all' && statusFilter === 'active'
              ? 'ring-2 ring-teal-600 border-teal-400'
              : ''
          }`}
        >
          <div className="text-xs font-semibold text-slate-500">
            אקווריומים פעילים
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-slate-900">
              {kpi.activeTotal}
            </span>
            <Utensils className="h-5 w-5 text-teal-600" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('active');
            setPlanFilter((prev) => (prev === 'with_plan' ? 'all' : 'with_plan'));
          }}
          className={`card p-4 text-right border-emerald-200/80 bg-emerald-50/30 transition hover:shadow-md cursor-pointer ${
            planFilter === 'with_plan'
              ? 'ring-2 ring-emerald-600 border-emerald-500'
              : ''
          }`}
        >
          <div className="text-xs font-semibold text-emerald-800">
            עם תפריט האכלה
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-emerald-700">
              {kpi.withPlan}
            </span>
            <CheckCircle2
              className="h-5 w-5 text-emerald-600"
              aria-hidden="true"
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('active');
            setPlanFilter((prev) =>
              prev === 'missing_plan' ? 'all' : 'missing_plan'
            );
          }}
          className={`card p-4 text-right border-amber-200/80 bg-amber-50/30 transition hover:shadow-md cursor-pointer ${
            planFilter === 'missing_plan'
              ? 'ring-2 ring-amber-500 border-amber-500'
              : ''
          }`}
        >
          <div className="text-xs font-semibold text-amber-900">
            ללא תפריט האכלה
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-amber-700">
              {kpi.missingPlan}
            </span>
            <AlertCircle
              className="h-5 w-5 text-amber-600"
              aria-hidden="true"
            />
          </div>
        </button>

        <div className="card p-4 border-indigo-200/80 bg-indigo-50/30">
          <div className="text-xs font-semibold text-indigo-900">
            סוגי מזון שונים בשימוש
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-indigo-700">
              {kpi.uniqueFoods}
            </span>
            <Sparkles className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Bulk Food Standardization Panel */}
      <section className="card border-indigo-200/90 bg-gradient-to-l from-indigo-50/60 via-white to-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
              <RefreshCw className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                תקנון ואיחוד שמות מזון בכל האקווריומים
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                לחצו על אחד מסוגי המזון הקיימים למטה כדי לאחד שמות כפולים או שגיאות כתיב לשם תקני אחיד בכל האקווריומים בלחיצה אחת.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includeClosedInBulk}
              onChange={(e) => setIncludeClosedInBulk(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>כלול גם אקווריומים סגורים</span>
          </label>
        </div>

        {/* Existing Unique Food Chips */}
        {foodCatalog.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-600">
              סוגי מזון קיימים במערכת (לחצו לבחירה להחלפה או לסינון):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {foodCatalog.map((item) => {
                const isSelected =
                  sourceFood.trim().toLocaleLowerCase('he') ===
                  item.label.toLocaleLowerCase('he');
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setSourceFood(item.label);
                      if (!targetFood.trim()) {
                        setTargetFood(item.label);
                      }
                      setSearchQuery(item.label);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.aquariumCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            טרם הוגדרו סוגי מזון באקווריומים הפעילים. ניתן להוסיף מזון ישירות בטבלה למטה.
          </p>
        )}

        {bulkError && (
          <ErrorAlert title="שגיאה בתקנון המזון" message={bulkError} />
        )}

        <form
          onSubmit={handleBulkStandardize}
          className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end"
        >
          <div className="md:col-span-4">
            <label
              htmlFor="bulk-source-food"
              className="label-field text-xs"
            >
              מזון קיים להחלפה (מקור)
            </label>
            <input
              id="bulk-source-food"
              type="text"
              list="standard-food-names-list"
              value={sourceFood}
              onChange={(e) => {
                setSourceFood(e.target.value);
                if (bulkError) setBulkError(null);
              }}
              placeholder="בחרו מלמעלה או הקלידו שם קיים..."
              className="input-field text-sm"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="bulk-target-food"
              className="label-field text-xs"
            >
              שם מזון תקני חדש (יעד)
            </label>
            <input
              id="bulk-target-food"
              type="text"
              list="standard-food-names-list"
              maxLength={120}
              value={targetFood}
              onChange={(e) => {
                setTargetFood(e.target.value);
                if (bulkError) setBulkError(null);
              }}
              placeholder="לדוגמה: כופתיות 2 מ״מ"
              className="input-field text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="bulk-target-amount"
              className="label-field text-xs"
            >
              כמות תקנית (אופציונלי)
            </label>
            <input
              id="bulk-target-amount"
              type="text"
              maxLength={80}
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="השאירו ריק לשמירת הקיים"
              className="input-field text-sm"
            />
          </div>

          <div className="md:col-span-3 flex gap-2">
            <button
              type="submit"
              disabled={
                standardizing ||
                !sourceFood.trim() ||
                !targetFood.trim() ||
                matchingBulkCount === 0
              }
              className="btn-primary flex-1 py-2.5 text-xs disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${standardizing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {standardizing
                  ? 'מתקנן...'
                  : `תקנון (${matchingBulkCount} אקווריומים)`}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Search, Filters & Save-All Toolbar */}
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
              placeholder="חיפוש לפי שם אקווריום, מזון, חדר, תלמיד או מורה..."
              aria-label="חיפוש אקווריומים ותפריטי האכלה"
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
              aria-label="סינון לפי חדר"
              className="input-field pr-9"
            >
              <option value="all">כל החדרים והמיקומים</option>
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
              aria-label="סינון לפי סטטוס אקווריום"
              className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
            >
              {(
                [
                  { id: 'active', label: 'פעילים' },
                  { id: 'closed', label: 'סגורים' },
                  { id: 'all', label: 'הכל' },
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

        {/* Sticky Unsaved Changes Bar */}
        {dirtyAquariums.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-300 bg-teal-50 px-4 py-3">
            <span className="text-sm font-extrabold text-teal-950">
              ישנם שינויים שלא נשמרו ב-{dirtyAquariums.length} אקווריומים
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftsById({});
                  setRowErrorById({});
                }}
                disabled={savingAll}
                className="btn-secondary py-1.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                ביטול כל השינויים
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAllDirty()}
                disabled={savingAll}
                className="btn-primary py-1.5 text-xs"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {savingAll
                  ? 'שומר הכל...'
                  : `שמירת כל השינויים (${dirtyAquariums.length})`}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inline Per-Aquarium Food Editor List */}
      {filteredAquariums.length === 0 ? (
        <EmptyState
          icon={<Utensils className="h-6 w-6" aria-hidden="true" />}
          title="לא נמצאו אקווריומים מתאימים"
          description="נסו לנקות את מילות החיפוש או לשנות את מסנני החדר והתפריט."
          action={
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setLocationFilter('all');
                setPlanFilter('all');
                setStatusFilter('active');
              }}
              className="btn-secondary"
            >
              איפוס סינון
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredAquariums.map((aq) => {
            const draft = getEffectiveDraft(aq);
            const dirty = isAquariumDirty(aq);
            const isSaving = Boolean(savingById[aq.id]);
            const rowErr = rowErrorById[aq.id];
            const leadName =
              usersById[aq.lead_student_id]?.display_name ??
              aq.lead_student_name ??
              'לא שויך';
            const teacherNames = (aq.teacher_ids ?? [])
              .map((id) => usersById[id]?.display_name)
              .filter(Boolean)
              .join(', ');

            return (
              <article
                key={aq.id}
                className={`card p-4 sm:p-5 space-y-3.5 transition ${
                  dirty
                    ? 'border-teal-400 ring-2 ring-teal-100 bg-teal-50/15'
                    : ''
                }`}
              >
                {/* Aquarium Header Row */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/aquariums/${aq.id}`}
                        className="inline-flex items-center gap-1.5 text-base font-extrabold text-slate-900 hover:text-teal-700"
                      >
                        <span>{aq.code_or_name}</span>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      </Link>
                      <AquariumStatusBadge status={aq.status} />
                      <LocationBadge location={aq.location} />
                      {dirty && (
                        <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                          לא נשמר
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      אחראי: <strong className="text-slate-700">{leadName}</strong>
                      {teacherNames && (
                        <>
                          {' '}
                          • מורה מלווה:{' '}
                          <strong className="text-indigo-800">{teacherNames}</strong>
                        </>
                      )}
                    </p>
                  </div>

                  {/* Daily Feedings Count + Quick Save */}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600">
                      <span>האכלות ביום:</span>
                      <select
                        value={draft.dailyFeedingsCount}
                        onChange={(e) =>
                          updateDraft(aq, (prev) => ({
                            ...prev,
                            dailyFeedingsCount: Number(e.target.value),
                          }))
                        }
                        aria-label={`מספר האכלות ביום עבור ${aq.code_or_name}`}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:border-teal-500 focus:outline-none"
                      >
                        {DAILY_FEEDINGS_OPTIONS.map((cnt) => (
                          <option key={cnt} value={cnt}>
                            {cnt === 1 ? '1 (פעם ביום)' : `${cnt} פעמים`}
                          </option>
                        ))}
                      </select>
                    </label>

                    {dirty && (
                      <>
                        <button
                          type="button"
                          onClick={() => resetDraft(aq.id)}
                          disabled={isSaving}
                          className="btn-secondary py-1.5 px-2.5 text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          ביטול
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveAquarium(aq)}
                          disabled={isSaving}
                          className="btn-primary py-1.5 px-3 text-xs"
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          {isSaving ? 'שומר...' : 'שמירה'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Inline Feeding Plan Rows */}
                <div className="space-y-2">
                  {draft.rows.length === 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/50 px-3.5 py-2.5 text-xs text-amber-900">
                      <span className="font-semibold">
                        טרם הוגדר תפריט האכלה לאקווריום זה.
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(aq, (prev) => ({
                            ...prev,
                            rows: [{ food: '', amount: '' }],
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-teal-800 border border-teal-200 hover:bg-teal-50"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        הוספת שורת מזון
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {draft.rows.map((row, idx) => (
                        <div
                          key={`${aq.id}-row-${idx}`}
                          className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center"
                        >
                          <div className="sm:col-span-6">
                            <input
                              type="text"
                              list="standard-food-names-list"
                              maxLength={120}
                              value={row.food}
                              onChange={(e) =>
                                updateDraft(aq, (prev) => ({
                                  ...prev,
                                  rows: prev.rows.map((r, i) =>
                                    i === idx ? { ...r, food: e.target.value } : r
                                  ),
                                }))
                              }
                              placeholder="סוג מזון (לדוגמה: כופתיות 2 מ״מ)"
                              aria-label={`סוג מזון ${idx + 1} עבור ${aq.code_or_name}`}
                              className="input-field py-2 text-sm"
                            />
                          </div>
                          <div className="sm:col-span-5">
                            <input
                              type="text"
                              maxLength={80}
                              value={row.amount}
                              onChange={(e) =>
                                updateDraft(aq, (prev) => ({
                                  ...prev,
                                  rows: prev.rows.map((r, i) =>
                                    i === idx ? { ...r, amount: e.target.value } : r
                                  ),
                                }))
                              }
                              placeholder="כמות (לדוגמה: 1/2 כפית)"
                              aria-label={`כמות מזון ${idx + 1} עבור ${aq.code_or_name}`}
                              className="input-field py-2 text-sm"
                            />
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(aq, (prev) => ({
                                  ...prev,
                                  rows: prev.rows.filter((_, i) => i !== idx),
                                }))
                              }
                              title="הסרת שורת מזון"
                              aria-label={`הסרת שורת מזון ${idx + 1}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}

                      {draft.rows.length < MAX_FEEDING_PLAN_ITEMS && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(aq, (prev) => ({
                              ...prev,
                              rows: [...prev.rows, { food: '', amount: '' }],
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-teal-800 transition hover:border-teal-300 hover:bg-teal-50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          הוספת שורת מזון
                        </button>
                      )}
                    </div>
                  )}

                  {rowErr && (
                    <p className="text-xs font-bold text-rose-700">{rowErr}</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
