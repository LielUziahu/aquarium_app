import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Thermometer } from 'lucide-react';
import type { CareLog } from '../../types/models';
import {
  formatIsraelDateWithDay,
  formatIsraelShortDate,
  formatIsraelTime,
  getIsraelDateKey,
  shiftIsraelDateKey,
  toMillis,
} from '../../utils/israelTime';
import {
  evaluateTemperatureRange,
  formatTempRangeLabel,
  type TempRangeStatus,
} from '../../utils/tempRange';

interface TemperatureChartProps {
  logs: CareLog[];
  tempMinC?: number | null;
  tempMaxC?: number | null;
}

interface TempPoint {
  log: CareLog;
  tempC: number;
  status: TempRangeStatus;
  x: number;
  y: number;
}

const CHART_W = 640;
const CHART_H = 230;
const PAD_LEFT = 46;
const PAD_RIGHT = 24;
const PAD_TOP = 18;
const PAD_BOTTOM = 34;

export function TemperatureChart({
  logs,
  tempMinC = null,
  tempMaxC = null,
}: TemperatureChartProps) {
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const todayKey = getIsraelDateKey();
  const minDateKey = useMemo(
    () => shiftIsraelDateKey(todayKey, -(rangeDays - 1)),
    [todayKey, rangeDays]
  );

  const rangeLabel = useMemo(
    () => formatTempRangeLabel(tempMinC, tempMaxC),
    [tempMinC, tempMaxC]
  );

  const filteredLogs = useMemo(() => {
    return logs
      .filter(
        (log) =>
          typeof log.temperature_c === 'number' &&
          Number.isFinite(log.temperature_c) &&
          log.date_key >= minDateKey
      )
      .sort((a, b) => {
        const msA = toMillis(a.performed_at) || toMillis(a.date_key);
        const msB = toMillis(b.performed_at) || toMillis(b.date_key);
        return msA - msB;
      });
  }, [logs, minDateKey]);

  const stats = useMemo(() => {
    if (filteredLogs.length === 0) {
      return null;
    }
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let anomalies = 0;

    for (const log of filteredLogs) {
      const t = log.temperature_c as number;
      if (t < min) min = t;
      if (t > max) max = t;
      sum += t;
      if (
        evaluateTemperatureRange(t, {
          temp_min_c: tempMinC,
          temp_max_c: tempMaxC,
        }).outOfRange
      ) {
        anomalies += 1;
      }
    }

    const avg = Math.round((sum / filteredLogs.length) * 10) / 10;
    return {
      min: Math.round(min * 10) / 10,
      max: Math.round(max * 10) / 10,
      avg,
      anomalies,
    };
  }, [filteredLogs, tempMinC, tempMaxC]);

  const { points, yTicks, bandRect, yScale } = useMemo(() => {
    const plotW = CHART_W - PAD_LEFT - PAD_RIGHT;
    const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;

    const values: number[] = filteredLogs.map((l) => l.temperature_c as number);
    if (typeof tempMinC === 'number' && Number.isFinite(tempMinC)) {
      values.push(tempMinC);
    }
    if (typeof tempMaxC === 'number' && Number.isFinite(tempMaxC)) {
      values.push(tempMaxC);
    }

    const rawMin = values.length > 0 ? Math.min(...values) : 20;
    const rawMax = values.length > 0 ? Math.max(...values) : 30;
    const span = Math.max(2, rawMax - rawMin);
    const padVal = Math.max(0.8, span * 0.18);
    const domainMin = Math.floor((rawMin - padVal) * 2) / 2;
    const domainMax = Math.ceil((rawMax + padVal) * 2) / 2;
    const domainSpan = Math.max(1, domainMax - domainMin);

    const scaleY = (v: number) =>
      PAD_TOP + ((domainMax - v) / domainSpan) * plotH;

    const computedPoints: TempPoint[] = filteredLogs.map((log, idx) => {
      const tempC = log.temperature_c as number;
      const x =
        filteredLogs.length === 1
          ? PAD_LEFT + plotW / 2
          : PAD_LEFT + (idx / (filteredLogs.length - 1)) * plotW;
      const y = scaleY(tempC);
      const status = evaluateTemperatureRange(tempC, {
        temp_min_c: tempMinC,
        temp_max_c: tempMaxC,
      });
      return { log, tempC, status, x, y };
    });

    const tickCount = 4;
    const ticks: Array<{ value: number; y: number }> = [];
    for (let i = 0; i <= tickCount; i += 1) {
      const value =
        Math.round((domainMin + (domainSpan * i) / tickCount) * 10) / 10;
      ticks.push({ value, y: scaleY(value) });
    }

    const hasMin = typeof tempMinC === 'number' && Number.isFinite(tempMinC);
    const hasMax = typeof tempMaxC === 'number' && Number.isFinite(tempMaxC);
    let safeBand: { y: number; height: number } | null = null;
    if (hasMin || hasMax) {
      const topVal = hasMax ? Math.min(domainMax, tempMaxC as number) : domainMax;
      const bottomVal = hasMin ? Math.max(domainMin, tempMinC as number) : domainMin;
      if (topVal > bottomVal) {
        const yTop = scaleY(topVal);
        const yBottom = scaleY(bottomVal);
        safeBand = {
          y: yTop,
          height: Math.max(1, yBottom - yTop),
        };
      }
    }

    return {
      points: computedPoints,
      yTicks: ticks,
      bandRect: safeBand,
      yScale: scaleY,
    };
  }, [filteredLogs, tempMinC, tempMaxC]);

  const activePoint = useMemo(() => {
    if (points.length === 0) return null;
    if (selectedId) {
      const match = points.find((p) => p.log.id === selectedId);
      if (match) return match;
    }
    return points[points.length - 1];
  }, [points, selectedId]);

  const xLabelIndices = useMemo(() => {
    if (points.length === 0) return [];
    if (points.length <= 5) return points.map((_, idx) => idx);
    const step = (points.length - 1) / 4;
    return Array.from(
      new Set([0, 1, 2, 3, 4].map((i) => Math.round(i * step)))
    );
  }, [points]);

  const polylinePoints = useMemo(
    () => points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
    [points]
  );

  const hasRangeDefined =
    (typeof tempMinC === 'number' && Number.isFinite(tempMinC)) ||
    (typeof tempMaxC === 'number' && Number.isFinite(tempMaxC));

  return (
    <section
      dir="rtl"
      aria-label="גרף מעקב טמפרטורה"
      className="card p-4 sm:p-5 space-y-4 text-right"
    >
      {/* Header & 7/30-day toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-700">
            <Thermometer className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">
                גרף טמפרטורה
              </h2>
              {rangeLabel && (
                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  טווח תקין: {rangeLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              לחצו על נקודה בגרף לצפייה בפרטי המדידה המלאים
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="טווח ימים לגרף טמפרטורה"
          className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
        >
          {(
            [
              { days: 7 as const, label: '7 ימים' },
              { days: 30 as const, label: '30 ימים' },
            ]
          ).map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => {
                setRangeDays(opt.days);
                setSelectedId(null);
              }}
              aria-pressed={rangeDays === opt.days}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                rangeDays === opt.days
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mini Stats Strip */}
      {stats && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-semibold text-slate-500">
              מינימום
            </div>
            <div className="mt-0.5 text-base font-extrabold text-slate-900" dir="ltr">
              {stats.min}°C
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-semibold text-slate-500">
              מקסימום
            </div>
            <div className="mt-0.5 text-base font-extrabold text-slate-900" dir="ltr">
              {stats.max}°C
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-semibold text-slate-500">
              ממוצע
            </div>
            <div className="mt-0.5 text-base font-extrabold text-teal-800" dir="ltr">
              {stats.avg}°C
            </div>
          </div>
          <div
            className={`rounded-xl border px-3 py-2 ${
              stats.anomalies > 0
                ? 'border-rose-200 bg-rose-50'
                : 'border-emerald-200 bg-emerald-50/70'
            }`}
          >
            <div
              className={`text-[11px] font-semibold ${
                stats.anomalies > 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              חריגות
            </div>
            <div
              className={`mt-0.5 text-base font-extrabold ${
                stats.anomalies > 0 ? 'text-rose-700' : 'text-emerald-800'
              }`}
            >
              {stats.anomalies}
            </div>
          </div>
        </div>
      )}

      {/* SVG Chart Body or Empty State */}
      {points.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500">
          אין מדידות טמפרטורה ב-{rangeDays} הימים האחרונים.
          {rangeDays === 7 && logs.some((l) => typeof l.temperature_c === 'number') && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setRangeDays(30)}
                className="text-xs font-bold text-teal-700 underline underline-offset-4 hover:text-teal-900"
              >
                הצגת 30 הימים האחרונים
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2">
            <svg
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              role="img"
              aria-label={`גרף טמפרטורה ל-${rangeDays} הימים האחרונים`}
              className="h-56 w-full min-w-[320px] select-none"
            >
              {/* Safe temperature range green shaded band */}
              {bandRect && (
                <rect
                  x={PAD_LEFT}
                  y={bandRect.y}
                  width={CHART_W - PAD_LEFT - PAD_RIGHT}
                  height={bandRect.height}
                  fill="#10b981"
                  fillOpacity={0.13}
                />
              )}

              {/* Optional dashed min/max threshold lines */}
              {typeof tempMinC === 'number' && Number.isFinite(tempMinC) && (
                <line
                  x1={PAD_LEFT}
                  x2={CHART_W - PAD_RIGHT}
                  y1={yScale(tempMinC)}
                  y2={yScale(tempMinC)}
                  stroke="#059669"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                />
              )}
              {typeof tempMaxC === 'number' && Number.isFinite(tempMaxC) && (
                <line
                  x1={PAD_LEFT}
                  x2={CHART_W - PAD_RIGHT}
                  y1={yScale(tempMaxC)}
                  y2={yScale(tempMaxC)}
                  stroke="#059669"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                />
              )}

              {/* Horizontal gridlines and Y-axis °C labels */}
              {yTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1={PAD_LEFT}
                    x2={CHART_W - PAD_RIGHT}
                    y1={tick.y}
                    y2={tick.y}
                    stroke="#e2e8f0"
                    strokeWidth={1}
                  />
                  <text
                    x={PAD_LEFT - 6}
                    y={tick.y + 3.5}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize={10}
                    fontWeight={600}
                  >
                    {tick.value}°
                  </text>
                </g>
              ))}

              {/* Connecting polyline */}
              {points.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={polylinePoints}
                />
              )}

              {/* Interactive data points */}
              {points.map((point) => {
                const isSelected = activePoint?.log.id === point.log.id;
                const fill = point.status.outOfRange
                  ? '#e11d48'
                  : hasRangeDefined
                    ? '#10b981'
                    : '#0d9488';

                return (
                  <g
                    key={point.log.id}
                    className="cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`מדידה מתאריך ${formatIsraelShortDate(point.log.date_key)}: ${point.tempC} מעלות צלזיוס`}
                    onClick={() => setSelectedId(point.log.id)}
                    onMouseEnter={() => setSelectedId(point.log.id)}
                    onFocus={() => setSelectedId(point.log.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(point.log.id);
                      }
                    }}
                  >
                    {isSelected && (
                      <circle
                        cx={point.x}
                        cy={point.y}
                        r={10}
                        fill={fill}
                        fillOpacity={0.2}
                      />
                    )}
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={isSelected ? 6 : 4.5}
                      fill={fill}
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                  </g>
                );
              })}

              {/* X-axis short date ticks */}
              {xLabelIndices.map((idx) => {
                const pt = points[idx];
                if (!pt) return null;
                const shortDate = formatIsraelShortDate(pt.log.date_key).slice(0, 5);
                return (
                  <text
                    key={`x-${idx}`}
                    x={pt.x}
                    y={CHART_H - 10}
                    textAnchor="middle"
                    fill="#64748b"
                    fontSize={10}
                    fontWeight={600}
                  >
                    {shortDate}
                  </text>
                );
              })}
            </svg>
          </div>

          {/* Interactive Selected Point Tooltip Strip */}
          {activePoint && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                activePoint.status.outOfRange
                  ? 'border-rose-300 bg-rose-50 text-rose-950'
                  : 'border-teal-200 bg-teal-50/70 text-teal-950'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {activePoint.status.outOfRange ? (
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 text-rose-600"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                )}
                <span className="text-sm font-extrabold" dir="ltr">
                  {activePoint.tempC}°C
                </span>
                {activePoint.status.outOfRange ? (
                  <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    {activePoint.status.direction === 'low'
                      ? 'חריגה — נמוכה מהטווח'
                      : 'חריגה — גבוהה מהטווח'}
                  </span>
                ) : (
                  hasRangeDefined && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                      בטווח התקין
                    </span>
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-slate-700">
                <span className="font-semibold">
                  {formatIsraelDateWithDay(activePoint.log.date_key)}
                </span>
                {formatIsraelTime(activePoint.log.performed_at) && (
                  <span>
                    • שעה {formatIsraelTime(activePoint.log.performed_at)}
                  </span>
                )}
                <span>• תועד ע״י {activePoint.log.user_display_name}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
