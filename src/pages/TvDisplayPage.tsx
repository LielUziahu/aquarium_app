import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Droplets,
  Flame,
  GraduationCap,
  MapPin,
  Maximize2,
  Minimize2,
  Sparkles,
  Thermometer,
  Tv,
  User,
  Wifi,
} from 'lucide-react';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import schoolLogo from '../assets/logo_white.jpg';
import { db } from '../lib/firebase';
import {
  getAquariumDailyFeedingsCount,
  isCleaningCareLog,
} from '../services';
import type { Aquarium, CareLog, IssueReport } from '../types/models';
import {
  formatIsraelDateWithDay,
  getIsraelDateKey,
  isScheduledForDate,
} from '../utils/israelTime';
import {
  evaluateTemperatureRange,
  formatTempRangeLabel,
} from '../utils/tempRange';
import {
  TV_CARD_MAX_WIDTH_PX,
  TV_CARD_MIN_WIDTH_PX,
  getColumnWidthPx,
  packRoomsIntoRtlColumns,
} from '../utils/tvLayout';

type TileStatus = 'alert' | 'pending' | 'ok' | 'idle';

const TV_OUTER_PADDING_X_PX = 16; // px-2 (8px each side)
const TV_CHROME_HEIGHT_PX = 112; // compact header + room filter pills + footer

function getIsraelClockNow(): { time: string; dateHe: string; dateKey: string } {
  const now = new Date();
  const time = new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  const dateKey = getIsraelDateKey(now);
  return {
    time,
    dateHe: formatIsraelDateWithDay(dateKey),
    dateKey,
  };
}

export function TvDisplayPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedRoom = searchParams.get('room') || 'all';

  const [clock, setClock] = useState(getIsraelClockNow);
  const [aquariums, setAquariums] = useState<Aquarium[]>([]);
  const [todayLogs, setTodayLogs] = useState<CareLog[]>([]);
  const [openIssues, setOpenIssues] = useState<IssueReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewport, setViewport] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1920,
    height: typeof window !== 'undefined' ? window.innerHeight : 1080,
  }));
  const [tvZoom, setTvZoom] = useState<number>(() => {
    const paramZoom = Number(searchParams.get('zoom'));
    if (Number.isFinite(paramZoom) && paramZoom >= 0.35 && paramZoom <= 1.2) {
      return paramZoom;
    }
    try {
      const saved = Number(window.localStorage.getItem('mevoot_tv_zoom'));
      if (Number.isFinite(saved) && saved >= 0.35 && saved <= 1.2) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 0.6;
  });

  const adjustZoom = (delta: number) => {
    setTvZoom((prev) => {
      const next = Math.min(1.2, Math.max(0.4, Math.round((prev + delta) * 20) / 20));
      try {
        window.localStorage.setItem('mevoot_tv_zoom', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Live Israel clock + automatic midnight dateKey rollover (24/7 Smart TV safe)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(getIsraelClockNow());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Read-only real-time subscriptions (no auth required when enable_tv_display is active)
  useEffect(() => {
    if (!db) {
      setLoading(false);
      setLoadError('חיבור מסד הנתונים אינו מוגדר.');
      return;
    }

    setLoading(true);
    setLoadError(null);

    const aqQuery = query(
      collection(db, 'aquariums'),
      where('status', '==', 'active')
    );
    const logsQuery = query(
      collection(db, 'care_logs'),
      where('date_key', '==', clock.dateKey)
    );
    const issuesQuery = query(
      collection(db, 'issue_reports'),
      where('status', 'in', ['open', 'in_progress'])
    );

    const unsubAq = onSnapshot(
      aqQuery,
      (snap) => {
        const items: Aquarium[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Aquarium, 'id'>) }))
          .sort((a, b) =>
            (a.code_or_name || '').localeCompare(b.code_or_name || '', 'he', {
              numeric: true,
            })
          );
        setAquariums(items);
        setLoading(false);
      },
      () => {
        setLoadError(
          'מצב תצוגת הטלוויזיה כבוי כרגע בהגדרות המערכת או שאין חיבור לשרת.'
        );
        setLoading(false);
      }
    );

    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        const items: CareLog[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CareLog, 'id'>),
        }));
        setTodayLogs(items);
      },
      () => {
        // Non-fatal
      }
    );

    const unsubIssues = onSnapshot(
      issuesQuery,
      (snap) => {
        const items: IssueReport[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<IssueReport, 'id'>),
        }));
        setOpenIssues(items);
      },
      () => {
        // Non-fatal
      }
    );

    return () => {
      unsubAq();
      unsubLogs();
      unsubIssues();
    };
  }, [clock.dateKey]);

  const rooms = useMemo(() => {
    const set = new Set<string>();
    for (const aq of aquariums) {
      const loc = (aq.location || '').trim();
      if (loc) set.add(loc);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'he', { numeric: true }));
  }, [aquariums]);

  const enrichedTiles = useMemo(() => {
    const feedingCountByAq = new Map<string, number>();
    const cleaningDoneByAq = new Set<string>();
    const latestTempByAq = new Map<string, number>();
    const latestLoggerNameByAq = new Map<string, string>();

    for (const log of todayLogs) {
      if (!latestLoggerNameByAq.has(log.aquarium_id) && log.user_display_name) {
        latestLoggerNameByAq.set(log.aquarium_id, log.user_display_name);
      }
      if (isCleaningCareLog(log)) {
        cleaningDoneByAq.add(log.aquarium_id);
      } else {
        feedingCountByAq.set(
          log.aquarium_id,
          (feedingCountByAq.get(log.aquarium_id) ?? 0) + 1
        );
      }
      if (
        typeof log.temperature_c === 'number' &&
        Number.isFinite(log.temperature_c) &&
        !latestTempByAq.has(log.aquarium_id)
      ) {
        latestTempByAq.set(log.aquarium_id, log.temperature_c);
      }
    }

    const issuesByAq = new Map<string, IssueReport[]>();
    for (const issue of openIssues) {
      const list = issuesByAq.get(issue.aquarium_id) ?? [];
      list.push(issue);
      issuesByAq.set(issue.aquarium_id, list);
    }

    return aquariums
      .filter((aq) => {
        if (selectedRoom === 'all') return true;
        return (aq.location || '').trim() === selectedRoom;
      })
      .map((aq) => {
        const scheduledFeeding = isScheduledForDate(aq.schedule_days, clock.dateKey);
        const scheduledCleaning = isScheduledForDate(
          aq.cleaning_days ?? [],
          clock.dateKey
        );
        const dailyTarget = getAquariumDailyFeedingsCount(aq);
        const fedCount = feedingCountByAq.get(aq.id) ?? 0;
        const feedingDone = fedCount >= dailyTarget;
        const cleaningDone = cleaningDoneByAq.has(aq.id);
        const aqIssues = issuesByAq.get(aq.id) ?? [];
        const latestTemp = latestTempByAq.get(aq.id) ?? null;
        const tempEval = evaluateTemperatureRange(latestTemp, aq);
        const tempCheckMissing = Boolean(aq.requires_temp_check) && latestTemp === null;

        let status: TileStatus = 'idle';
        if (aqIssues.length > 0 || tempEval.outOfRange) {
          status = 'alert';
        } else if (
          (scheduledFeeding && !feedingDone) ||
          (scheduledCleaning && !cleaningDone) ||
          (scheduledFeeding && tempCheckMissing)
        ) {
          status = 'pending';
        } else if (scheduledFeeding || scheduledCleaning || (aq.requires_temp_check && latestTemp !== null)) {
          status = 'ok';
        }

        const cachedMembers = Array.isArray(aq.member_names)
          ? aq.member_names.map((n) => (n || '').trim()).filter(Boolean)
          : [];
        const fallbackLead =
          (aq.lead_student_name || '').trim() ||
          latestLoggerNameByAq.get(aq.id) ||
          '';
        const studentNamesLabel =
          cachedMembers.length > 0 ? cachedMembers.join(', ') : fallbackLead;
        const teacherNamesLabel = Array.isArray(aq.teacher_names)
          ? aq.teacher_names
              .map((n) => (n || '').trim())
              .filter(Boolean)
              .join(', ')
          : '';

        return {
          aq,
          room: (aq.location || '').trim() || 'ללא חדר מוגדר',
          studentNamesLabel,
          teacherNamesLabel,
          status,
          scheduledFeeding,
          scheduledCleaning,
          dailyTarget,
          fedCount,
          feedingDone,
          cleaningDone,
          aqIssues,
          latestTemp,
          tempOutOfRange: tempEval.outOfRange,
          tempRangeLabel: formatTempRangeLabel(aq.temp_min_c, aq.temp_max_c),
        };
      });
  }, [aquariums, todayLogs, openIssues, selectedRoom, clock.dateKey]);

  const counts = useMemo(() => {
    let ok = 0;
    let pending = 0;
    let alert = 0;
    for (const item of enrichedTiles) {
      if (item.status === 'ok') ok += 1;
      else if (item.status === 'pending') pending += 1;
      else if (item.status === 'alert') alert += 1;
    }
    return { ok, pending, alert, total: enrichedTiles.length };
  }, [enrichedTiles]);

  const groupedByRoom = useMemo(() => {
    const map = new Map<string, typeof enrichedTiles>();
    for (const tile of enrichedTiles) {
      const list = map.get(tile.room) ?? [];
      list.push(tile);
      map.set(tile.room, list);
    }
    return Array.from(map.entries()).sort(([roomA, tilesA], [roomB, tilesB]) => {
      // Pack largest rooms first so smaller room boxes fill the remaining row space evenly
      if (tilesB.length !== tilesA.length) {
        return tilesB.length - tilesA.length;
      }
      return roomA.localeCompare(roomB, 'he', { numeric: true });
    });
  }, [enrichedTiles]);

  const rtlColumns = useMemo(() => {
    const availWidthPx = viewport.width / tvZoom - TV_OUTER_PADDING_X_PX;
    const availHeightPx = viewport.height / tvZoom - TV_CHROME_HEIGHT_PX;
    return packRoomsIntoRtlColumns(groupedByRoom, availWidthPx, availHeightPx);
  }, [groupedByRoom, viewport.width, viewport.height, tvZoom]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore unsupported fullscreen environments on some Smart TVs
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-950">
      <div
        dir="rtl"
        style={{ zoom: tvZoom, minHeight: `${100 / tvZoom}vh` }}
        className="flex flex-col bg-slate-950 text-slate-100 px-2 py-2 text-right select-none"
      >
      {/* Top TV Wallboard Header (Ultra-Compact 4K Density) */}
      <header className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 shadow-lg">
        <div className="flex items-center gap-2">
          <img
            src={schoolLogo}
            alt="לוגו מבואות ים"
            className="h-8 w-8 rounded-full bg-white p-0.5 shadow object-contain"
          />
          <div>
            <div className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-400 leading-none">
              <Tv className="h-3 w-3" aria-hidden="true" />
              <span>תצוגת מסך בלבד • המגמה לחקלאות ימית, מבואות ים</span>
            </div>
            <h1 className="text-sm font-extrabold tracking-tight text-white sm:text-base leading-tight">
              לוח מצב אקווריומים בזמן אמת
            </h1>
          </div>
        </div>

        {/* Live KPI Summary + Israel Clock (Single Compact Row) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2 py-1 text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="text-xs font-extrabold">{counts.ok}</span>
            <span className="text-[10px] font-bold">תקין</span>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/15 px-2 py-1 text-amber-300">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="text-xs font-extrabold">{counts.pending}</span>
            <span className="text-[10px] font-bold">ממתין</span>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/20 px-2 py-1 text-rose-300">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="text-xs font-extrabold">{counts.alert}</span>
            <span className="text-[10px] font-bold">תקלה</span>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1 text-left">
            <span dir="ltr" className="font-mono text-sm font-extrabold text-white leading-none">
              {clock.time}
            </span>
            <span className="text-[10px] font-semibold text-slate-300">
              {clock.dateHe}
            </span>
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-800 text-[10px] font-bold text-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => adjustZoom(-0.05)}
              aria-label="הקטנת תצוגה"
              className="px-2 py-1 hover:bg-slate-700"
            >
              −
            </button>
            <span dir="ltr" className="px-1.5 py-1 text-slate-300">
              {Math.round(tvZoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => adjustZoom(0.05)}
              aria-label="הגדלת תצוגה"
              className="px-2 py-1 hover:bg-slate-700"
            >
              +
            </button>
          </div>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'יציאה ממסך מלא' : 'מסך מלא'}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 transition hover:bg-slate-700"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{isFullscreen ? 'יציאה' : 'מסך מלא'}</span>
          </button>
        </div>
      </header>

      {/* Optional Room Filter Pills */}
      {rooms.length > 1 && (
        <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
              selectedRoom === 'all'
                ? 'bg-teal-600 text-white shadow'
                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            כל החדרים ({aquariums.length})
          </button>
          {rooms.map((room) => (
            <button
              key={room}
              type="button"
              onClick={() => setSearchParams({ room })}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                selectedRoom === room
                  ? 'bg-teal-600 text-white shadow'
                  : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {room}
            </button>
          ))}
        </div>
      )}

      {/* Loading / Error / Wallboard Grid */}
      {loading ? (
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-slate-300">
          <div className="h-14 w-14 animate-spin rounded-full border-4 border-teal-900 border-t-teal-400" />
          <p className="text-lg font-bold">טוען נתוני אקווריומים בזמן אמת...</p>
        </div>
      ) : loadError ? (
        <div className="mx-auto mt-16 max-w-xl rounded-3xl border border-rose-500/40 bg-rose-950/50 p-8 text-center">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-rose-400" aria-hidden="true" />
          <h2 className="text-xl font-extrabold text-white">לא ניתן להציג את הלוח</h2>
          <p className="mt-2 text-sm text-rose-200">{loadError}</p>
        </div>
      ) : groupedByRoom.length === 0 ? (
        <div className="mx-auto mt-16 max-w-xl rounded-3xl border border-slate-800 bg-slate-900 p-8 text-center">
          <p className="text-lg font-bold text-slate-300">אין אקווריומים פעילים להצגה.</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-2">
          {rtlColumns.map((column, colIdx) => {
            const minColWidth = getColumnWidthPx(column.widthCols, TV_CARD_MIN_WIDTH_PX);
            const maxColWidth = getColumnWidthPx(column.widthCols, TV_CARD_MAX_WIDTH_PX);

            return (
              <div
                key={`col-${colIdx}`}
                style={{
                  flexGrow: column.widthCols,
                  flexShrink: 1,
                  flexBasis: `${minColWidth}px`,
                  maxWidth: `min(100%, ${maxColWidth}px)`,
                }}
                className="flex min-w-0 flex-col gap-2"
              >
                {column.rooms.map(({ room, tiles, cols }) => (
                  <section
                    key={room}
                    className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-slate-800/90 bg-slate-900/45 p-1.5 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-1.5 border-b border-slate-800/90 px-0.5 pb-1">
                      <div className="flex min-w-0 items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-400" aria-hidden="true" />
                        <h2 className="truncate text-xs font-extrabold text-white" title={room}>
                          {room}
                        </h2>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 leading-none">
                        {tiles.length}
                      </span>
                    </div>

                    <div
                      style={{
                        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                      }}
                      className="grid gap-1.5"
                    >
                      {tiles.map((tile) => {
                  const cardStyle =
                    tile.status === 'alert'
                      ? 'border-rose-500/80 bg-rose-950/65 ring-1 ring-rose-500/40'
                      : tile.status === 'pending'
                        ? 'border-amber-500/70 bg-amber-950/45'
                        : tile.status === 'ok'
                          ? 'border-emerald-500/70 bg-emerald-950/45'
                          : 'border-slate-800 bg-slate-900/85';

                  return (
                    <article
                      key={tile.aq.id}
                      className={`min-h-[132px] flex flex-col justify-between rounded-lg border p-2 shadow transition overflow-hidden ${cardStyle}`}
                    >
                      {/* Top: Aquarium Name + Student In Charge + Status */}
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-1.5">
                          <h3 className="line-clamp-2 text-xs font-extrabold leading-snug text-white">
                            {tile.aq.code_or_name}
                          </h3>
                          <span
                            className={`shrink-0 rounded-full px-1 py-0.5 text-[9px] font-extrabold leading-none ${
                              tile.status === 'alert'
                                ? 'bg-rose-500 text-white'
                                : tile.status === 'pending'
                                  ? 'bg-amber-400 text-slate-950'
                                  : tile.status === 'ok'
                                    ? 'bg-emerald-500 text-slate-950'
                                    : 'bg-slate-700 text-slate-200'
                            }`}
                          >
                            {tile.status === 'alert'
                              ? 'תקלה'
                              : tile.status === 'pending'
                                ? 'ממתין'
                                : tile.status === 'ok'
                                  ? 'טופל'
                                  : 'אינו דורש טיפול'}
                          </span>
                        </div>

                        {tile.studentNamesLabel && (
                          <div className="mt-0.5 flex items-start gap-0.5 text-[10px] font-semibold text-slate-200 leading-tight">
                            <User
                              className="mt-0.5 h-2.5 w-2.5 shrink-0 text-teal-400"
                              aria-hidden="true"
                            />
                            <span className="line-clamp-2">{tile.studentNamesLabel}</span>
                          </div>
                        )}

                        <div
                          className={`mt-0.5 flex items-start gap-0.5 text-[9.5px] font-medium leading-tight ${
                            tile.teacherNamesLabel ? 'text-sky-300' : 'text-slate-500'
                          }`}
                        >
                          <GraduationCap
                            className={`mt-0.5 h-2.5 w-2.5 shrink-0 ${
                              tile.teacherNamesLabel ? 'text-sky-400' : 'text-slate-600'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {tile.teacherNamesLabel || 'ללא מורה מלווה'}
                          </span>
                        </div>
                      </div>

                      {/* Bottom: Compact Status Pills */}
                      <div className="mt-1 space-y-0.5 text-[10px] leading-tight">
                        {/* Feeding status */}
                        {tile.scheduledFeeding && (
                          <div className="flex items-center justify-between rounded bg-black/30 px-1.5 py-0.5">
                            <span className="inline-flex items-center gap-0.5 text-slate-300">
                              <Droplets className="h-2.5 w-2.5 text-cyan-400" aria-hidden="true" />
                              האכלה
                            </span>
                            <span
                              className={`font-extrabold ${
                                tile.feedingDone ? 'text-emerald-300' : 'text-amber-300'
                              }`}
                            >
                              {tile.dailyTarget > 1
                                ? `${tile.fedCount}/${tile.dailyTarget}`
                                : tile.feedingDone
                                  ? 'בוצעה'
                                  : 'ממתין'}
                            </span>
                          </div>
                        )}

                        {/* Cleaning status */}
                        {tile.scheduledCleaning && (
                          <div className="flex items-center justify-between rounded bg-black/30 px-1.5 py-0.5">
                            <span className="inline-flex items-center gap-0.5 text-slate-300">
                              <Sparkles className="h-2.5 w-2.5 text-sky-400" aria-hidden="true" />
                              ניקוי
                            </span>
                            <span
                              className={`font-extrabold ${
                                tile.cleaningDone ? 'text-emerald-300' : 'text-amber-300'
                              }`}
                            >
                              {tile.cleaningDone ? 'בוצע' : 'ממתין'}
                            </span>
                          </div>
                        )}

                        {/* Temperature reading */}
                        {(tile.latestTemp !== null || tile.aq.requires_temp_check) && (
                          <div
                            className={`flex items-center justify-between gap-1 rounded px-1.5 py-0.5 ${
                              tile.tempOutOfRange
                                ? 'border border-rose-400/70 bg-rose-500/40 text-rose-100'
                                : tile.latestTemp !== null
                                  ? 'border border-emerald-400/50 bg-emerald-500/25 text-emerald-200'
                                  : 'border border-amber-400/50 bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            <span className="inline-flex items-center gap-0.5 truncate">
                              {tile.tempOutOfRange ? (
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0 text-rose-200" aria-hidden="true" />
                              ) : tile.latestTemp !== null ? (
                                <CheckCircle2 className="h-2.5 w-2.5 shrink-0 text-emerald-300" aria-hidden="true" />
                              ) : (
                                <Thermometer className="h-2.5 w-2.5 shrink-0 text-amber-300" aria-hidden="true" />
                              )}
                              {tile.latestTemp !== null
                                ? 'טמפ׳'
                                : tile.tempRangeLabel
                                  ? 'טמפ׳ רצויה (חסר)'
                                  : 'טמפ׳ (חסר)'}
                            </span>
                            <span dir="ltr" className="shrink-0 font-extrabold">
                              {tile.latestTemp !== null
                                ? `${tile.latestTemp}°C`
                                : tile.tempRangeLabel
                                  ? tile.tempRangeLabel
                                  : 'חסר'}
                            </span>
                          </div>
                        )}

                        {/* Open malfunction alert */}
                        {tile.aqIssues.length > 0 && (
                          <div className="flex items-center gap-0.5 rounded border border-rose-400/50 bg-rose-500/30 px-1.5 py-0.5 text-[9px] font-bold text-rose-100">
                            <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {tile.aqIssues.length === 1
                                ? tile.aqIssues[0].description
                                : `${tile.aqIssues.length} תקלות`}
                            </span>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* Subtle Live Sync Footer */}
      <footer className="mt-auto pt-4 flex items-center justify-between border-t border-slate-800/80 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Wifi className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          מחובר לעדכון אוטומטי בזמן אמת
        </span>
        <span>המגמה לחקלאות ימית • מבואות ים</span>
      </footer>
      </div>
    </div>
  );
}
