import React, { useState } from 'react';
import { ArrowRight, Printer, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Aquarium, User } from '../../types/models';
import {
  formatIsraelShortDate,
  formatScheduleDaysHebrew,
} from '../../utils/israelTime';
import schoolLogo from '../../assets/logo_white.jpg';
import { buildAquariumQrUrl } from './adminTypes';

interface BulkQrPrintViewProps {
  aquariums: Aquarium[];
  usersById: Record<string, User>;
  onClose: () => void;
}

export function BulkQrPrintView({
  aquariums,
  usersById,
  onClose,
}: BulkQrPrintViewProps) {
  const [columns, setColumns] = useState<2 | 3>(2);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div dir="rtl" className="rounded-2xl bg-slate-50 text-right print:rounded-none print:bg-white">
      {/* Control bar - hidden when printing */}
      <div className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3.5 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary py-2"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              חזרה לניהול אקווריומים
            </button>
            <div>
              <h1 className="flex items-center gap-2 text-base font-extrabold text-slate-900 sm:text-lg">
                <QrCode className="h-5 w-5 text-teal-700" aria-hidden="true" />
                הדפסת קודי QR מרוכזת
              </h1>
              <p className="text-xs text-slate-500">
                נבחרו {aquariums.length} אקווריומים להדפסה על גבי מדבקות / תוויות
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setColumns(2)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  columns === 2
                    ? 'bg-white text-teal-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2 תוויות בשורה (גדול)
              </button>
              <button
                type="button"
                onClick={() => setColumns(3)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  columns === 3
                    ? 'bg-white text-teal-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                3 תוויות בשורה (קומפקטי)
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="btn-primary py-2"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              הדפסת דף תוויות
            </button>
          </div>
        </div>
      </div>

      {/* Printable Grid */}
      <div className="mx-auto max-w-6xl px-4 py-6 print:max-w-none print:p-0">
        <div className="mb-4 hidden text-center print:mb-3 print:block">
          <p className="text-sm font-bold text-slate-800">
            המגמה לחקלאות ימית - מבואות ים • תוויות קוד QR לאקווריומים
          </p>
        </div>

        <div
          className={`grid gap-4 print:gap-3 ${
            columns === 2
              ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3'
          }`}
        >
          {aquariums.map((aq) => {
            const qrUrl = buildAquariumQrUrl(aq.id);
            const leadName = usersById[aq.lead_student_id]?.display_name || 'לא משויך';
            const groupMemberNames = (aq.member_ids ?? [])
              .filter((uid) => uid && uid !== aq.lead_student_id)
              .map((uid) => usersById[uid]?.display_name)
              .filter((name): name is string => Boolean(name));
            const teacherNames = (aq.teacher_ids ?? [])
              .map((uid) => usersById[uid]?.display_name)
              .filter((name): name is string => Boolean(name));
            const createdDateText = formatIsraelShortDate(aq.created_at);
            const scheduleText = formatScheduleDaysHebrew(aq.schedule_days, true);

            return (
              <article
                key={aq.id}
                className="qr-print-card flex flex-col items-center justify-between rounded-2xl border-2 border-slate-800 bg-white p-5 text-center shadow-sm print:rounded-xl print:p-3.5 print:shadow-none"
              >
                <div className="w-full border-b border-slate-200 pb-2.5 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <img
                      src={schoolLogo}
                      alt="סמל המגמה לחקלאות ימית מבואות ים"
                      className="h-9 w-9 shrink-0 rounded-full border border-slate-200 bg-white p-0.5 object-contain"
                    />
                    <p className="text-[11px] font-bold text-teal-800">
                      המגמה לחקלאות ימית • מבואות ים
                    </p>
                  </div>
                  <h2 className="mt-1 text-xl font-extrabold text-slate-950 print:text-lg">
                    {aq.code_or_name}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-xs font-semibold text-slate-700">
                    {aq.location && (
                      <span className="rounded-md border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-cyan-950">
                        מיקום: {aq.location}
                      </span>
                    )}
                    <span className="rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5">
                      ייעוד: {aq.purpose || 'כללי'}
                    </span>
                    {aq.needs_holiday_care && (
                      <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-900">
                        כולל חגים
                      </span>
                    )}
                  </div>
                </div>

                <div className="my-4 flex items-center justify-center rounded-xl border border-slate-200 bg-white p-3 print:my-2.5 print:p-2">
                  <QRCodeSVG
                    value={qrUrl}
                    size={columns === 2 ? 176 : 138}
                    level="M"
                    includeMargin={false}
                  />
                </div>

                <div className="w-full space-y-1 border-t border-slate-200 pt-2.5 text-right text-xs text-slate-700">
                  <p>
                    <span className="font-bold text-slate-900">תלמיד אחראי:</span>{' '}
                    {leadName}
                  </p>
                  {groupMemberNames.length > 0 && (
                    <p>
                      <span className="font-bold text-slate-900">חברי קבוצה:</span>{' '}
                      {groupMemberNames.join(', ')}
                    </p>
                  )}
                  {teacherNames.length > 0 && (
                    <p>
                      <span className="font-bold text-slate-900">מורים מלווים:</span>{' '}
                      {teacherNames.join(', ')}
                    </p>
                  )}
                  {createdDateText && (
                    <p>
                      <span className="font-bold text-slate-900">תאריך פתיחה:</span>{' '}
                      {createdDateText}
                    </p>
                  )}
                  <p>
                    <span className="font-bold text-slate-900">ימי טיפול:</span>{' '}
                    {scheduleText}
                    {aq.needs_holiday_care ? ' • כולל חגים' : ''}
                  </p>
                  <p className="pt-1 text-center text-[11px] font-semibold text-slate-600">
                    סרקו עם מצלמת הטלפון לתיעוד טיפול או דיווח תקלה
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
