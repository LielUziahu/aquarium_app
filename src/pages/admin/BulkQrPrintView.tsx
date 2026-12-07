import { ArrowRight, Printer, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Aquarium, User } from '../../types/models';
import { formatScheduleDaysHebrew } from '../../utils/israelTime';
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
  const pageCount = Math.max(1, Math.ceil(aquariums.length / 10));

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
                גודל כל תווית: 10×5 ס״מ • עד 10 תוויות בדף A4 לחיסכון בנייר (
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

      {/* Exact 2×5 A4 Printable Grid of 10cm × 5cm Horizontal RTL Labels */}
      <div className="mx-auto overflow-x-auto px-4 py-6 print:overflow-visible print:p-0">
        <div className="qr-bulk-grid-a4">
          {aquariums.map((aq) => {
            const qrUrl = buildAquariumQrUrl(aq.id);
            const allStudentNames = resolveAllStudentNames(aq, usersById);
            const teacherNames = resolveTeacherNames(aq, usersById);
            const scheduleDays = formatScheduleDaysHebrew(aq.schedule_days, true);
            const feedingDaysText = aq.needs_holiday_care
              ? `${scheduleDays} • כולל חגים`
              : scheduleDays;

            return (
              <article
                key={aq.id}
                dir="rtl"
                className="qr-label-10x5 shadow-sm print:shadow-none"
              >
                {/* Right side: Name, Students, Teachers, Feeding Days & Scan Instruction */}
                <div className="flex h-full min-w-0 flex-1 flex-col justify-between text-right">
                  <div className="space-y-1">
                    <h2 className="truncate text-[15px] font-extrabold leading-tight text-slate-950">
                      {aq.code_or_name}
                    </h2>

                    <div className="space-y-0.5 text-[11px] leading-snug text-slate-900">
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

                      <p className="line-clamp-1">
                        <span className="font-bold">ימי האכלה: </span>
                        <span>{feedingDaysText}</span>
                      </p>
                    </div>
                  </div>

                  <p className="border-t border-slate-300 pt-1 text-[10px] font-bold leading-tight text-slate-800">
                    {QR_LABEL_INSTRUCTION_HE}
                  </p>
                </div>

                {/* Left side: Crisp QR Code */}
                <div className="flex shrink-0 items-center justify-center bg-white">
                  <QRCodeSVG
                    value={qrUrl}
                    size={132}
                    level="M"
                    includeMargin={false}
                    bgColor="#ffffff"
                    fgColor="#0f172a"
                  />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
