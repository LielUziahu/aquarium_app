import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LayoutGrid,
  MapPin,
  Maximize2,
  Minimize2,
  Sparkles,
  Thermometer,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  getAquariumDailyFeedingsCount,
  isCleaningCareLog,
  subscribeAllAquariums,
  subscribeCareLogsByDate,
  subscribeOpenIssues,
} from '../services';
import type { Aquarium, CareLog, IssueReport } from '../types/models';
import {
  formatIsraelDateWithDay,
  formatIsraelTime,
  getIsraelDateKey,
  isScheduledForDate,
} from '../utils/israelTime';
import {
  evaluateTemperatureRange,
  formatTempRangeLabel,
} from '../utils/tempRange';
import { EmptyState, ErrorAlert, LoadingSpinner } from '../components/common';

type TileStatus = 'alert' | 'pending' | 'ok' | 'idle';

interface TankBoardItem {
  aquarium: Aquarium;
  status: TileStatus;
  scheduledFeeding: boolean;
  feedingDoneCount: number;
  dailyTarget: number;
  feedingDone: boolean;
  scheduledCleaning: boolean;
  cleaningDone: boolean;
  openIssues: IssueReport[];
  latestTempC: number | null;
  tempOutOfRange: boolean;
}

export function LabBoardPage() {
  const { systemSettings } = useAuth();

  const [aquariums, setAquariums] = useState<Aquarium[]>([]);
  const [todayLogs, setTodayLogs] = useState<CareLog[]>([]);
  const [openIssues, setOpenIssues] = useState<IssueReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [roomFilter, setRoomFilter] = useState<string>('all');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [now, setNow] = useState<Date>(() => new Date());

  const todayKey = getIsraelDateKey(now);

  // Live Israel clock update every 30s
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Track Fullscreen API state
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
    };
  }, []);

  // Real-time subscriptions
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

    return () => {
      unsubAq();
      unsubIssues();
    };
  }, []);

  useEffect(() => {
    const unsubLogs = subscribeCareLogsByDate(
      todayKey,
      (logs) => setTodayLogs(logs),
      (err) => setError(err.message)
    );
    return () => unsubLogs();
  }, [todayKey]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen API
    }
  };

  const activeAquariums = useMemo(
    () => aquariums.filter((aq) => aq.status === 'active'),
    [aquariums]
  );

  const feedingLogsByAquarium = useMemo(() => {
    const map = new Map<string, CareLog[]>();
    for (const log of todayLogs) {
      if (isCleaningCareLog(log)) continue;
      const list = map.get(log.aquarium_id) ?? [];
      list.push(log);
      map.set(log.aquarium_id, list);
    }
    return map;
  }, [todayLogs]);

  const cleaningLogByAquarium = useMemo(() => {
    const map = new Map<string, CareLog>();
    for (const log of todayLogs) {
      if (!isCleaningCareLog(log)) continue;
      if (!map.has(log.aquarium_id)) {
        map.set(log.aquarium_id, log);
      }
    }
    return map;
  }, [todayLogs]);

  const openIssuesByAquarium = useMemo(() => {
    const map = new Map<string, IssueReport[]>();
    for (const issue of openIssues) {
      const list = map.get(issue.aquarium_id) ?? [];
      list.push(issue);
      map.set(issue.aquarium_id, list);
    }
    return map;
  }, [openIssues]);

  const allBoardItems = useMemo<TankBoardItem[]>(() => {
    return activeAquariums.map((aq) => {
      const feedingLogs = feedingLogsByAquarium.get(aq.id) ?? [];
      const cleaningLog = cleaningLogByAquarium.get(aq.id) ?? null;
      const aqIssues = openIssuesByAquarium.get(aq.id) ?? [];

      const dailyTarget = getAquariumDailyFeedingsCount(aq);
      const feedingDoneCount = feedingLogs.length;
      const feedingDone = feedingDoneCount >= dailyTarget;
      const scheduledFeeding = isScheduledForDate(aq.schedule_days, todayKey);
      const scheduledCleaning = isScheduledForDate(
        aq.cleaning_days ?? [],
        todayKey
      );
      const cleaningDone = Boolean(cleaningLog);

      const latestTempLog = feedingLogs.find(
        (l) => typeof l.temperature_c === 'number' && Number.isFinite(l.temperature_c)
      );
      const latestTempC =
        typeof latestTempLog?.temperature_c === 'number'
          ? latestTempLog.temperature_c
          : null;
      const tempOutOfRange =
        latestTempC !== null &&
        evaluateTemperatureRange(latestTempC, aq).outOfRange;

      let status: TileStatus = 'idle';
      if (aqIssues.length > 0 || tempOutOfRange) {
        status = 'alert';
      } else if (
        (scheduledFeeding && !feedingDone) ||
        (scheduledCleaning && !cleaningDone)
      ) {
        status = 'pending';
      } else if (scheduledFeeding || scheduledCleaning || feedingDoneCount > 0 || cleaningDone) {
        status = 'ok';
      }

      return {
        aquarium: aq,
        status,
        scheduledFeeding,
        feedingDoneCount,
        dailyTarget,
        feedingDone,
        scheduledCleaning,
        cleaningDone,
        openIssues: aqIssues,
        latestTempC,
        tempOutOfRange,
      };
    });
  }, [
    activeAquariums,
    feedingLogsByAquarium,
    cleaningLogByAquarium,
    openIssuesByAquarium,
    todayKey,
  ]);

  const availableRooms = useMemo(() => {
    const roomsInUse = new Set<string>();
    activeAquariums.forEach((aq) => {
      const room = aq.location?.trim() || 'ללא מיקום מוגדר';
      roomsInUse.add(room);
    });
    const ordered: string[] = [];
    for (const loc of systemSettings.locations ?? []) {
      if (roomsInUse.has(loc)) ordered.push(loc);
    }
    roomsInUse.forEach((room) => {
      if (!ordered.includes(room)) ordered.push(room);
    });
    return ordered;
  }, [activeAquariums, systemSettings.locations]);

  const visibleItems = useMemo(() => {
    if (roomFilter === 'all') return allBoardItems;
    return allBoardItems.filter(
      (item) => (item.aquarium.location?.trim() || 'ללא מיקום מוגדר') === roomFilter
    );
  }, [allBoardItems, roomFilter]);

  const summary = useMemo(() => {
    let ok = 0;
    let pending = 0;
    let alert = 0;
    for (const item of visibleItems) {
      if (item.status === 'alert') alert += 1;
      else if (item.status === 'pending') pending += 1;
      else if (item.status === 'ok') ok += 1;
    }
    return { ok, pending, alert, total: visibleItems.length };
  }, [visibleItems]);

  const groupedByRoom = useMemo(() => {
    const map = new Map<string, TankBoardItem[]>();
    for (const item of visibleItems) {
      const room = item.aquarium.location?.trim() || 'ללא מיקום מוגדר';
      const list = map.get(room) ?? [];
      list.push(item);
      map.set(room, list);
    }
    const orderedEntries: Array<[string, TankBoardItem[]]> = [];
    for (const room of availableRooms) {
      const list = map.get(room);
      if (list && list.length > 0) {
        orderedEntries.push([room, list]);
      }
    }
    map.forEach((list, room) => {
      if (!orderedEntries.some(([r]) => r === room)) {
        orderedEntries.push([room, list]);
      }
    });
    return orderedEntries;
  }, [visibleItems, availableRooms]);

  const liveClock = formatIsraelTime(now);

  return (
    <div dir="rtl" className="space-y-5 text-right">
      {/* Top TV / Tablet Header */}
      <div className="flex flex-col gap-3 rounded-3xl border border-teal-900/10 bg-gradient-to-l from-teal-900 via-teal-800 to-cyan-900 p-5 text-white shadow-md sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <LayoutGrid className="h-6 w-6 text-teal-200" aria-hidden="true" />
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              לוח חדרים בזמן אמת
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-xs font-bold text-emerald-100 ring-1 ring-inset ring-emerald-300/40">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-300" />
              זמן אמת
            </span>
          </div>
          <p className="mt-1 text-sm font-medium text-teal-100">
            {formatIsraelDateWithDay(todayKey)}
            {liveClock ? ` • שעה ${liveClock}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-white/15 px-4 py-2.5 text-sm font-bold text-white ring-1 ring-inset ring-white/25 transition hover:bg-white/25 sm:self-auto"
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
              <span>יציאה ממסך מלא</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
              <span>מסך מלא</span>
            </>
          )}
        </button>
      </div>

      {/* Summary Counters */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-900 sm:text-sm">
              תקין
            </span>
            <CheckCircle2
              className="h-5 w-5 text-emerald-600"
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 text-3xl font-extrabold text-emerald-800 sm:text-4xl">
            {summary.ok}
          </div>
        </div>

        <div className="card border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900 sm:text-sm">
              ממתין להיום
            </span>
            <Clock className="h-5 w-5 text-amber-600" aria-hidden="true" />
          </div>
          <div className="mt-1 text-3xl font-extrabold text-amber-800 sm:text-4xl">
            {summary.pending}
          </div>
        </div>

        <div
          className={`card p-4 ${
            summary.alert > 0
              ? 'border-rose-400 bg-rose-50 ring-1 ring-rose-200'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-bold sm:text-sm ${
                summary.alert > 0 ? 'text-rose-900' : 'text-slate-600'
              }`}
            >
              תקלה או חריגה
            </span>
            <AlertTriangle
              className={`h-5 w-5 ${
                summary.alert > 0 ? 'text-rose-600' : 'text-slate-300'
              }`}
              aria-hidden="true"
            />
          </div>
          <div
            className={`mt-1 text-3xl font-extrabold sm:text-4xl ${
              summary.alert > 0 ? 'text-rose-700' : 'text-slate-700'
            }`}
          >
            {summary.alert}
          </div>
        </div>
      </div>

      {/* Room Filter Pills */}
      {availableRooms.length > 0 && (
        <div
          role="group"
          aria-label="סינון לפי חדר או חממה"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            onClick={() => setRoomFilter('all')}
            aria-pressed={roomFilter === 'all'}
            className={`rounded-full px-4 py-2 text-xs font-extrabold transition sm:text-sm ${
              roomFilter === 'all'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50'
            }`}
          >
            כל החדרים ({allBoardItems.length})
          </button>
          {availableRooms.map((room) => {
            const count = allBoardItems.filter(
              (i) => (i.aquarium.location?.trim() || 'ללא מיקום מוגדר') === room
            ).length;
            const active = roomFilter === room;
            return (
              <button
                key={room}
                type="button"
                onClick={() => setRoomFilter(room)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                  active
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{room}</span>
                <span className="opacity-75">({count})</span>
              </button>
            );
          })}
        </div>
      )}

      {error && <ErrorAlert title="שגיאה בטעינת לוח החדרים" message={error} />}

      {loading ? (
        <LoadingSpinner label="טוען את מצב החדרים והאקווריומים..." />
      ) : groupedByRoom.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid className="h-6 w-6" aria-hidden="true" />}
          title="אין אקווריומים פעילים להצגה"
          description="אקווריומים פעילים יופיעו כאן אוטומטית בחלוקה לפי חדרים וחממות."
        />
      ) : (
        <div className="space-y-6">
          {groupedByRoom.map(([roomName, items]) => {
            const roomAlerts = items.filter((i) => i.status === 'alert').length;
            const roomPending = items.filter((i) => i.status === 'pending').length;

            return (
              <section key={roomName} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-2">
                    <MapPin
                      className="h-5 w-5 text-teal-700"
                      aria-hidden="true"
                    />
                    <h2 className="text-lg font-extrabold text-slate-900">
                      {roomName}
                    </h2>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                      {items.length} מיכלים
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {roomAlerts > 0 && (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                        {roomAlerts} חריגות/תקלות
                      </span>
                    )}
                    {roomPending > 0 && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900">
                        {roomPending} ממתינים
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {items.map((item) => {
                    const { aquarium } = item;
                    const rangeLabel = formatTempRangeLabel(
                      aquarium.temp_min_c,
                      aquarium.temp_max_c
                    );

                    const tileClasses =
                      item.status === 'alert'
                        ? 'border-2 border-rose-500 bg-rose-50/90 hover:border-rose-600'
                        : item.status === 'pending'
                          ? 'border-2 border-amber-400 bg-amber-50/80 hover:border-amber-500'
                          : item.status === 'ok'
                            ? 'border-2 border-emerald-400 bg-emerald-50/70 hover:border-emerald-500'
                            : 'border border-slate-200 bg-white hover:border-slate-300';

                    const badgeText =
                      item.status === 'alert'
                        ? 'תקלה / חריגה'
                        : item.status === 'pending'
                          ? 'ממתין להיום'
                          : item.status === 'ok'
                            ? 'תקין'
                            : 'לא מתוכנן להיום';

                    const badgeClasses =
                      item.status === 'alert'
                        ? 'bg-rose-600 text-white'
                        : item.status === 'pending'
                          ? 'bg-amber-500 text-white'
                          : item.status === 'ok'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-700';

                    return (
                      <Link
                        key={aquarium.id}
                        to={`/aquariums/${aquarium.id}`}
                        className={`block rounded-2xl p-4 shadow-sm transition hover:shadow-md ${tileClasses}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="truncate text-base font-extrabold text-slate-950">
                            {aquarium.code_or_name}
                          </h3>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${badgeClasses}`}
                          >
                            {badgeText}
                          </span>
                        </div>

                        {/* Status Details */}
                        <div className="mt-3 space-y-1.5 text-xs">
                          {/* Feeding Row */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                              <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
                              האכלה
                            </span>
                            <span
                              className={`font-extrabold ${
                                item.feedingDone
                                  ? 'text-emerald-800'
                                  : item.scheduledFeeding
                                    ? 'text-amber-900'
                                    : 'text-slate-500'
                              }`}
                            >
                              {item.feedingDone
                                ? item.dailyTarget > 1
                                  ? `בוצעה (${item.feedingDoneCount}/${item.dailyTarget})`
                                  : 'בוצעה'
                                : item.scheduledFeeding
                                  ? item.dailyTarget > 1
                                    ? `ממתינה (${item.feedingDoneCount}/${item.dailyTarget})`
                                    : 'ממתינה'
                                  : 'לא מתוכננת'}
                            </span>
                          </div>

                          {/* Cleaning Row (when scheduled or done today) */}
                          {(item.scheduledCleaning || item.cleaningDone) && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                                <Sparkles className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                                ניקוי
                              </span>
                              <span
                                className={`font-extrabold ${
                                  item.cleaningDone
                                    ? 'text-emerald-800'
                                    : 'text-amber-900'
                                }`}
                              >
                                {item.cleaningDone ? 'בוצע' : 'ממתין לניקוי'}
                              </span>
                            </div>
                          )}

                          {/* Latest Temp Today */}
                          {(item.latestTempC !== null || aquarium.requires_temp_check) && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                                <Thermometer
                                  className={`h-3.5 w-3.5 ${
                                    item.tempOutOfRange
                                      ? 'text-rose-600'
                                      : 'text-orange-600'
                                  }`}
                                  aria-hidden="true"
                                />
                                טמפרטורה
                              </span>
                              {item.latestTempC !== null ? (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-extrabold ${
                                    item.tempOutOfRange
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-white/90 text-slate-900 ring-1 ring-slate-200'
                                  }`}
                                >
                                  <span dir="ltr">{item.latestTempC}°C</span>
                                  {item.tempOutOfRange && <span>חריגה!</span>}
                                </span>
                              ) : (
                                <span className="text-slate-500">
                                  {rangeLabel ? `טווח ${rangeLabel}` : 'טרם נמדדה'}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Open Issues Footer Strip */}
                        {item.openIssues.length > 0 && (
                          <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-rose-600 px-2.5 py-1.5 text-xs font-extrabold text-white">
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {item.openIssues.length === 1
                                ? item.openIssues[0].description
                                : `${item.openIssues.length} תקלות פתוחות`}
                            </span>
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
