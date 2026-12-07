import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  Printer,
} from 'lucide-react';
import logoWhite from '../assets/logo_white.jpg';
import { subscribeAquarium, subscribeUsers } from '../services';
import type { Aquarium, User } from '../types/models';
import { formatScheduleDaysHebrew } from '../utils/israelTime';
import {
  buildAquariumQrUrl,
  ErrorAlert,
  LoadingSpinner,
  useToast,
} from '../components/common';

const QR_LABEL_INSTRUCTION_HE =
  'סרקו במצלמת הטלפון לתיעוד האכלה או דיווח על תקלה';

export function PrintableQrPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const justCreated = searchParams.get('created') === '1';
  const { showToast } = useToast();

  const [aquarium, setAquarium] = useState<Aquarium | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubAq = subscribeAquarium(
      id,
      (data) => {
        setAquarium(data);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubUsers = subscribeUsers(
      (list) => setUsers(list),
      () => {
        // Non-fatal
      }
    );

    return () => {
      unsubAq();
      unsubUsers();
    };
  }, [id]);

  const qrUrl = useMemo(
    () => (aquarium ? buildAquariumQrUrl(aquarium.id) : ''),
    [aquarium]
  );

  const usersById = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const allStudentNames = useMemo(() => {
    if (!aquarium) return [];
    const orderedUids = [
      aquarium.lead_student_id,
      ...(aquarium.member_ids ?? []),
    ];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const uid of orderedUids) {
      if (!uid || seen.has(uid)) continue;
      seen.add(uid);
      const displayName = usersById.get(uid)?.display_name?.trim();
      if (displayName) {
        names.push(displayName);
      }
    }
    return names;
  }, [aquarium, usersById]);

  const supervisingTeacherNames = useMemo(() => {
    if (!aquarium) return [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const uid of aquarium.teacher_ids ?? []) {
      if (!uid || seen.has(uid)) continue;
      seen.add(uid);
      const displayName = usersById.get(uid)?.display_name?.trim();
      if (displayName) {
        names.push(displayName);
      }
    }
    return names;
  }, [aquarium, usersById]);

  const feedingDaysText = useMemo(() => {
    if (!aquarium) return '';
    const days = formatScheduleDaysHebrew(aquarium.schedule_days, true);
    return aquarium.needs_holiday_care ? `${days} • כולל חגים` : days;
  }, [aquarium]);

  const handlePrint = () => {
    window.print();
  };

  const handleCopyUrl = async () => {
    if (!qrUrl) return;
    try {
      await navigator.clipboard.writeText(qrUrl);
      showToast('קישור האקווריום הועתק ללוח', 'success');
    } catch {
      showToast('לא ניתן להעתיק אוטומטית בדפדפן זה', 'warning');
    }
  };

  if (loading) {
    return <LoadingSpinner fullPage label="מכין תווית QR להדפסה..." />;
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorAlert title="שגיאה בטעינת תווית QR" message={error} />
        <Link to="/aquariums" className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    );
  }

  if (!aquarium) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorAlert
          title="האקווריום לא נמצא"
          message="לא ניתן להפיק תווית QR עבור אקווריום שאינו קיים."
        />
        <Link to="/aquariums" className="btn-secondary">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    );
  }

  return (
    <div dir="rtl" className="mx-auto max-w-2xl space-y-6 text-right">
      {/* Screen-only creation confirmation banner */}
      {justCreated && (
        <div className="no-print flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 shadow-sm">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <div className="text-sm leading-relaxed">
            <p className="font-bold">
              האקווריום נוצר בהצלחה! קוד ה-QR הופק ונשלח אוטומטית בדוא״ל למנהל המערכת להדפסה.
            </p>
            <p className="mt-1 text-emerald-800">
              ניתן גם להדפיס את תווית ה-QR ישירות מכאן ולהצמיד אותה לאקווריום לצורך תיעוד מהיר בסריקה.
            </p>
          </div>
        </div>
      )}

      {/* Screen-only Closed Aquarium Notice */}
      {aquarium.status === 'closed' && (
        <div className="no-print flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            שימו לב: אקווריום זה סגור — לניסוי חדש יש להפיק אקווריום ותווית QR חדשים
          </span>
        </div>
      )}

      {/* Screen-only Action Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/aquariums/${aquarium.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-900"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          מעבר לדף האקווריום
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyUrl}
            className="btn-secondary"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            העתקת קישור
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="btn-primary px-5 py-2.5 text-base"
          >
            <Printer className="h-5 w-5" aria-hidden="true" />
            הדפס תווית QR
          </button>
        </div>
      </div>

      {/* Screen-only size guide */}
      <p className="no-print text-center text-xs font-medium text-slate-500">
        גודל תווית להדפסה: 5×10 ס״מ • מותאם להדפסה על דף A4 לרוחב (עד 10 תוויות בדף בהדפסה מרוכזת)
      </p>

      {/* Print-Ready Exact 5cm × 10cm Portrait RTL Label */}
      <div className="flex justify-center overflow-x-auto py-1 print:block print:overflow-visible print:py-0">
        <article
          dir="rtl"
          className="qr-label-5x10 shrink-0 shadow-md print:shadow-none"
        >
          {/* 1. Aquarium Name */}
          <h1 className="line-clamp-2 text-center text-[14px] font-extrabold leading-tight text-slate-950">
            {aquarium.code_or_name}
          </h1>

          {/* 2. Centered QR Code with embedded Mevo'ot Yam logo */}
          <div className="flex flex-col items-center justify-center gap-1.5">
            <div className="flex items-center justify-center bg-white">
              <QRCodeSVG
                value={qrUrl}
                size={146}
                level="H"
                includeMargin={false}
                bgColor="#ffffff"
                fgColor="#0f172a"
                imageSettings={{
                  src: logoWhite,
                  height: 30,
                  width: 30,
                  excavate: true,
                }}
              />
            </div>

            {/* 3. Exact scan instruction */}
            <p className="text-center text-[10px] font-bold leading-snug text-slate-800">
              {QR_LABEL_INSTRUCTION_HE}
            </p>
          </div>

          {/* 4-6. Students, Supervising Teachers & Feeding Days */}
          <div className="space-y-1 border-t border-slate-300 pt-1.5 text-right text-[10.5px] leading-snug text-slate-900">
            <p className="line-clamp-3">
              <span className="font-bold">תלמידים: </span>
              <span>
                {allStudentNames.length > 0
                  ? allStudentNames.join(', ')
                  : 'לא שויכו'}
              </span>
            </p>

            {supervisingTeacherNames.length > 0 && (
              <p className="line-clamp-2">
                <span className="font-bold">מורים: </span>
                <span>{supervisingTeacherNames.join(', ')}</span>
              </p>
            )}

            <p className="line-clamp-2">
              <span className="font-bold">ימי האכלה: </span>
              <span>{feedingDaysText}</span>
            </p>
          </div>
        </article>
      </div>

      {/* Screen-only bottom navigation */}
      <div className="no-print flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link to={`/aquariums/${aquarium.id}`} className="btn-secondary">
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          פתיחת מסך התיעוד של האקווריום
        </Link>
        <Link to="/aquariums" className="btn-secondary">
          חזרה לרשימת האקווריומים
        </Link>
      </div>
    </div>
  );
}
