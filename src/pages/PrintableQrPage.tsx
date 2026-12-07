import React, { useEffect, useMemo, useState } from 'react';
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
import schoolLogo from '../assets/logo_white.jpg';
import { subscribeAquarium, subscribeUsers } from '../services';
import type { Aquarium, User } from '../types/models';
import {
  formatIsraelShortDate,
  formatScheduleDaysHebrew,
  formatWeeklyFrequencyHebrew,
  getIsraelDateKey,
} from '../utils/israelTime';
import {
  buildAquariumQrUrl,
  ErrorAlert,
  LoadingSpinner,
  LocationBadge,
  useToast,
} from '../components/common';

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

  const leadStudentName = useMemo(() => {
    if (!aquarium) return '';
    return (
      usersById.get(aquarium.lead_student_id)?.display_name ?? 'לא שויך'
    );
  }, [aquarium, usersById]);

  const groupMemberNames = useMemo(() => {
    if (!aquarium) return [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const uid of aquarium.member_ids ?? []) {
      if (!uid || uid === aquarium.lead_student_id || seen.has(uid)) continue;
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

  const printDateText = useMemo(
    () => formatIsraelShortDate(getIsraelDateKey()),
    []
  );

  const createdDateText = useMemo(() => {
    if (!aquarium) return '';
    return formatIsraelShortDate(aquarium.created_at) || printDateText;
  }, [aquarium, printDateText]);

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

      {/* Print-Ready RTL Label Card */}
      <div className="qr-print-sheet mx-auto max-w-lg rounded-3xl border-2 border-slate-900 bg-white p-6 sm:p-8 shadow-md text-right">
        {/* School & Track Header */}
        <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4">
          <div className="flex items-center gap-2.5">
            <img
              src={schoolLogo}
              alt="סמל המגמה לחקלאות ימית מבואות ים"
              className="h-14 w-14 shrink-0 rounded-full border border-slate-300 bg-white p-0.5 object-contain"
            />
            <div>
              <div className="text-sm font-extrabold text-teal-900">
                המגמה לחקלאות ימית • מבואות ים
              </div>
              <div className="text-xs font-semibold text-slate-600">
                תווית זיהוי ומעקב אקווריום
              </div>
            </div>
          </div>

          {aquarium.purpose && (
            <span className="rounded-full border border-slate-800 px-3 py-1 text-xs font-bold text-slate-900">
              {aquarium.purpose}
            </span>
          )}
        </div>

        {/* Closed Aquarium Warning Stamp */}
        {aquarium.status === 'closed' && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border-2 border-rose-600 bg-rose-50 px-3.5 py-2 text-xs font-extrabold text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>שימו לב: אקווריום זה סגור — לניסוי חדש יש להפיק אקווריום ותווית QR חדשים</span>
          </div>
        )}

        {/* Aquarium Title */}
        <div className="mt-5 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            {aquarium.code_or_name}
          </h1>
          {aquarium.location?.trim() && (
            <div className="mt-2 flex justify-center">
              <LocationBadge location={aquarium.location} />
            </div>
          )}
          {aquarium.description && (
            <p className="mt-1 text-sm font-medium text-slate-600">
              {aquarium.description}
            </p>
          )}
        </div>

        {/* Centered QR Code */}
        <div className="my-5 flex flex-col items-center justify-center">
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-3.5">
            <QRCodeSVG
              value={qrUrl}
              size={212}
              level="M"
              includeMargin={false}
              bgColor="#ffffff"
              fgColor="#0f172a"
            />
          </div>
          <p className="mt-2.5 text-center text-sm font-bold text-slate-800">
            סרקו במצלמת הטלפון לתיעוד {aquarium.action_type} או דיווח על תקלה
          </p>
        </div>

        {/* Metadata Grid */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-slate-300 bg-slate-50 p-4 text-xs">
          <div>
            <dt className="font-semibold text-slate-500">תלמיד אחראי</dt>
            <dd className="mt-0.5 text-sm font-bold text-slate-900">
              {leadStudentName}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-500">תאריך פתיחה</dt>
            <dd className="mt-0.5 text-sm font-bold text-slate-900">
              {createdDateText}
            </dd>
          </div>

          {groupMemberNames.length > 0 && (
            <div className="col-span-2 border-t border-slate-200 pt-2.5">
              <dt className="font-semibold text-slate-500">חברי קבוצה</dt>
              <dd className="mt-0.5 text-sm font-bold text-slate-900">
                {groupMemberNames.join(', ')}
              </dd>
            </div>
          )}

          {supervisingTeacherNames.length > 0 && (
            <div className="col-span-2 border-t border-slate-200 pt-2.5">
              <dt className="font-semibold text-slate-500">מורים מלווים</dt>
              <dd className="mt-0.5 text-sm font-bold text-slate-900">
                {supervisingTeacherNames.join(', ')}
              </dd>
            </div>
          )}

          <div className="col-span-2 border-t border-slate-200 pt-2.5">
            <dt className="font-semibold text-slate-500">ימי טיפול</dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
              <span>
                {formatScheduleDaysHebrew(aquarium.schedule_days, false)} (
                {formatWeeklyFrequencyHebrew(aquarium.schedule_days)})
              </span>
              {aquarium.needs_holiday_care && (
                <span className="inline-flex items-center rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  כולל חגים
                </span>
              )}
            </dd>
          </div>
        </dl>

        {/* Bottom Footer Note */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>תאריך הדפסה: {printDateText}</span>
          <span>מזהה אקווריום: {aquarium.id}</span>
        </div>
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
