import { ArrowRight, Printer, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Aquarium, User } from '../../types/models';
import { formatScheduleDaysHebrew } from '../../utils/israelTime';
import logoWhite from '../../assets/logo_white.jpg';
import { buildAquariumQrUrl } from './adminTypes';

const QR_LABEL_INSTRUCTION_HE =
  'סרקו במצלמת הטלפון לתיעוד האכלה או דיווח על תקלה';

interface BulkQrPrintViewProps {
  aquariums: Aquarium[];
  usersById: Record<string, User>;
  onClose: () => void;
}

function resolveAllStudentNames(
  aq: Aquarium,
  usersById: Record<string, User>
): string[] {
  const orderedUids = [aq.lead_student_id, ...(aq.member_ids ?? [])];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const uid of orderedUids) {
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    const displayName = usersById[uid]?.display_name?.trim();
    if (displayName) {
      names.push(displayName);
    }
  }
  return names;
}

function resolveTeacherNames(
  aq: Aquarium,
  usersById: Record<string, User>
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const uid of aq.teacher_ids ?? []) {
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    const displayName = usersById[uid]?.display_name?.trim();
    if (displayName) {
      names.push(displayName);
    }
  }
  return names;
}

export function BulkQrPrintView({
  aquariums,
  usersById,
  onClose,
}: BulkQrPrintViewProps) {
  const pageCount = Math.max(1, Math.ceil(aquariums.length / 12));

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      dir="rtl"
      className="rounded-2xl bg-slate-50 text-right print:rounded-none print:bg-white"
    >
      {/* Screen-only control bar - hidden when printing */}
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
                הדפסת תוויות QR מרוכזת ({aquariums.length})
              </h1>
              <p className="text-xs text-slate-500">
                גודל כל תווית: 5×7 ס״מ • עד 12 תוויות בדף A4 עם מרווח וקווי גזירה מקווקווים (
                {pageCount === 1 ? 'דף A4 אחד' : `${pageCount} דפי A4`})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handlePrint}
            className="btn-primary px-5 py-2.5"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            הדפסת דף תוויות
          </button>
        </div>
      </div>

      {/* Exact 3×4 A4 Portrait Printable Grid of 5cm × 7cm Portrait RTL Labels with Slim Cutting Margins */}
      <div className="mx-auto overflow-x-auto px-4 py-6 print:overflow-visible print:p-0">
        <div className="qr-bulk-grid-a4">
          {aquariums.map((aq) => {
            const qrUrl = buildAquariumQrUrl(aq.id);
            const allStudentNames = resolveAllStudentNames(aq, usersById);
            const teacherNames = resolveTeacherNames(aq, usersById);
            const scheduleDays = formatScheduleDaysHebrew(aq.schedule_days, true);
            const feedingDaysText = aq.needs_holiday_care
              ? `${scheduleDays} • כולל שבתות וחגים`
              : scheduleDays;
            const cleaningDaysText =
              aq.cleaning_days && aq.cleaning_days.length > 0
                ? formatScheduleDaysHebrew(aq.cleaning_days, true)
                : '';

            return (
              <article
                key={aq.id}
                dir="rtl"
                className="qr-label-5x7 shadow-sm print:shadow-none"
              >
                <div className="flex h-full min-h-0 w-full flex-col justify-between gap-[1mm] overflow-hidden">
                  {/* 1. Aquarium Name */}
                  <h2 className="shrink-0 truncate text-center text-[12px] font-extrabold leading-tight text-slate-950">
                    {aq.code_or_name}
                  </h2>

                  {/* 2. Centered QR Code with Enlarged Embedded Mevo'ot Yam Logo */}
                  <div className="flex shrink-0 items-center justify-center bg-white">
                    <QRCodeSVG
                      value={qrUrl}
                      size={112}
                      level="H"
                      includeMargin={false}
                      bgColor="#ffffff"
                      fgColor="#0f172a"
                      imageSettings={{
                        src: logoWhite,
                        height: 34,
                        width: 34,
                        excavate: true,
                      }}
                    />
                  </div>

                  {/* 3. Exact Scan Instruction */}
                  <p className="shrink-0 text-center text-[8.5px] font-bold leading-tight text-slate-800">
                    {QR_LABEL_INSTRUCTION_HE}
                  </p>

                  {/* 4-7. Students, Teachers, Feeding Days, Cleaning Days */}
                  <div className="min-h-0 space-y-0.5 overflow-hidden border-t border-slate-300 pt-1 text-right text-[8px] leading-[1.18] text-slate-900">
                    <p className="line-clamp-2">
                      <span className="font-bold">תלמידים: </span>
                      <span>
                        {allStudentNames.length > 0
                          ? allStudentNames.join(', ')
                          : 'לא שויכו'}
                      </span>
                    </p>

                    {teacherNames.length > 0 && (
                      <p className="line-clamp-1">
                        <span className="font-bold">מורים: </span>
                        <span>{teacherNames.join(', ')}</span>
                      </p>
                    )}

                    <p className="line-clamp-2">
                      <span className="font-bold">ימי האכלה: </span>
                      <span>{feedingDaysText}</span>
                    </p>

                    {cleaningDaysText && (
                      <p className="line-clamp-1">
                        <span className="font-bold">ימי ניקוי: </span>
                        <span>{cleaningDaysText}</span>
                      </p>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
