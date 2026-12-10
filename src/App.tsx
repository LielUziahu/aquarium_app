import React, { useEffect, useState } from 'react';
import {
  HashRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { BookOpen, CheckCircle2, LogOut, ShieldAlert } from 'lucide-react';
import schoolLogo from './assets/logo_white.jpg';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import {
  acknowledgeUserGuide,
  hasInvalidHebrewNameChars,
  HEBREW_NAME_ERROR_HE,
  isValidGraduationYear,
  isValidHebrewNamePart,
} from './services';
import { GRADUATION_YEARS } from './types/models';
import {
  ErrorAlert,
  LoadingSpinner,
  PushNotificationPrompt,
  saveReturnPath,
  ToastProvider,
  useToast,
} from './components/common';
import { AppLayout } from './components/layout';
import { LoginPage } from './pages/LoginPage';
import { AquariumsListPage } from './pages/AquariumsListPage';
import { AquariumFormPage } from './pages/AquariumFormPage';
import { AquariumDetailPage } from './pages/AquariumDetailPage';
import { AquariumHistoryPage } from './pages/AquariumHistoryPage';
import { PrintableQrPage } from './pages/PrintableQrPage';
import { DailyTrackingPage } from './pages/DailyTrackingPage';
import { ComplianceReportPage } from './pages/ComplianceReportPage';
import { DutyTrackingPage } from './pages/DutyTrackingPage';
import { LabBoardPage } from './pages/LabBoardPage';
import { TvDisplayPage } from './pages/TvDisplayPage';
import { UserGuidePage } from './pages/UserGuidePage';
import AdminPortalPage from './pages/admin/AdminPortalPage';

function RedirectToLoginWithReturn() {
  const location = useLocation();
  const fullPath = `${location.pathname}${location.search}`;

  // Persist deep link synchronously before navigation so QR scan target is never lost
  saveReturnPath(fullPath);

  useEffect(() => {
    saveReturnPath(fullPath);
  }, [fullPath]);

  return <Navigate to="/login" replace />;
}

function DeactivatedAccountScreen() {
  const { userProfile, firebaseUser, signOut } = useAuth();

  return (
    <div
      dir="rtl"
      className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-right"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-lg">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-extrabold text-slate-900">
          חשבונך הושבת במערכת
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          הגישה עבור{' '}
          <span className="font-bold text-slate-800">
            {userProfile?.email || firebaseUser?.email}
          </span>{' '}
          אינה פעילה כרגע. יש לפנות למורה או למנהל המערכת להפעלה מחדש.
        </p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="btn-secondary mt-5 w-full"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          התנתקות מהחשבון
        </button>
      </div>
    </div>
  );
}

function AccessDeniedView({
  title,
  message,
  fallbackPath,
  fallbackLabel,
}: {
  title: string;
  message: string;
  fallbackPath: string;
  fallbackLabel: string;
}) {
  return (
    <div
      dir="rtl"
      className="mx-auto mt-10 max-w-lg rounded-3xl border border-rose-200 bg-white p-7 text-right shadow-sm"
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-extrabold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">{message}</p>
      <div className="mt-6">
        <Link to={fallbackPath} className="btn-primary">
          {fallbackLabel}
        </Link>
      </div>
    </div>
  );
}

function CompleteProfileScreen() {
  const { userProfile, firebaseUser, completeProfileName, signOut } = useAuth();
  const { showToast } = useToast();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [graduationYearInput, setGraduationYearInput] = useState<string>(() =>
    userProfile?.graduation_year ? String(userProfile.graduation_year) : ''
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const firstInvalidChars = hasInvalidHebrewNameChars(firstName);
  const lastInvalidChars = hasInvalidHebrewNameChars(lastName);
  const hasInvalidChars = firstInvalidChars || lastInvalidChars;
  const requiresGraduationYear = userProfile?.role === 'student';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    if (!isValidHebrewNamePart(cleanFirst) || !isValidHebrewNamePart(cleanLast)) {
      setFormError(HEBREW_NAME_ERROR_HE);
      return;
    }

    const parsedYear = graduationYearInput ? Number(graduationYearInput) : null;
    if (!isValidGraduationYear(parsedYear)) {
      setFormError('יש לבחור שנת סיום לימודים (2027–2032).');
      return;
    }

    setSaving(true);
    try {
      await completeProfileName(cleanFirst, cleanLast, parsedYear);
      showToast('הפרטים נשמרו בהצלחה! ברוכים הבאים למערכת', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בשמירת הפרטים. נסו שוב.';
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-teal-950 via-teal-900 to-cyan-950 px-4 py-10 text-right"
    >
      <div className="relative z-10 w-full max-w-md">
        <div className="rounded-3xl border border-white/15 bg-white p-6 shadow-2xl sm:p-8">
          <div className="mb-6 flex flex-col items-center text-center">
            <img
              src={schoolLogo}
              alt="סמל המגמה לחקלאות ימית מבואות ים"
              className="mb-3 h-24 w-24 rounded-full bg-white p-1.5 shadow-md ring-1 ring-slate-200/90 object-contain"
            />
            <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800 ring-1 ring-inset ring-teal-200">
              המגמה לחקלאות ימית • מבואות ים
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
              השלמת פרטים להרשמה
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              כדי שהמורים והתלמידים יזהו אתכם במדויק ולא לפי שם החשבון במיקרוסופט
              או בגוגל, יש להזין שם פרטי ושם משפחה.
            </p>
            {(userProfile?.email || firebaseUser?.email) && (
              <div className="mt-3 inline-flex items-center rounded-xl bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {userProfile?.email || firebaseUser?.email}
              </div>
            )}
          </div>

          {formError && (
            <div className="mb-4">
              <ErrorAlert title="שגיאה בשמירת הפרטים" message={formError} />
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="complete-first-name" className="label-field">
                  שם פרטי <span className="text-rose-600">*</span>
                </label>
                <input
                  id="complete-first-name"
                  type="text"
                  required
                  maxLength={60}
                  value={firstName}
                  onChange={(e) => {
                    setFirstName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="לדוגמה: נועה"
                  autoComplete="given-name"
                  aria-invalid={firstInvalidChars}
                  disabled={saving}
                  className={`input-field ${
                    firstInvalidChars
                      ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                      : ''
                  }`}
                />
              </div>

              <div>
                <label htmlFor="complete-last-name" className="label-field">
                  שם משפחה <span className="text-rose-600">*</span>
                </label>
                <input
                  id="complete-last-name"
                  type="text"
                  required
                  maxLength={60}
                  value={lastName}
                  onChange={(e) => {
                    setLastName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="לדוגמה: כהן"
                  autoComplete="family-name"
                  aria-invalid={lastInvalidChars}
                  disabled={saving}
                  className={`input-field ${
                    lastInvalidChars
                      ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                      : ''
                  }`}
                />
              </div>
            </div>

            {hasInvalidChars ? (
              <p role="alert" className="text-xs font-bold text-rose-700">
                {HEBREW_NAME_ERROR_HE}
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                יש להזין באותיות עברית בלבד
              </p>
            )}

            <div>
              <label htmlFor="complete-graduation-year" className="label-field">
                שנת סיום לימודים <span className="text-rose-600">*</span>
              </label>
              <select
                id="complete-graduation-year"
                required
                value={graduationYearInput}
                onChange={(e) => {
                  setGraduationYearInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                disabled={saving}
                className="input-field"
              >
                <option value="" disabled>
                  בחר שנת סיום לימודים
                </option>
                {GRADUATION_YEARS.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={saving || hasInvalidChars}
              className="btn-primary w-full py-3.5 text-base"
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <span>{saving ? 'שומר פרטים...' : 'שמירה והמשך למערכת'}</span>
            </button>
          </form>

          <div className="mt-5 border-t border-slate-100 pt-4 text-center">
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              התנתקות והחלפת חשבון
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MandatoryGuideGate() {
  const { userProfile, signOut } = useAuth();
  const { showToast } = useToast();
  const [openedGuide, setOpenedGuide] = useState(false);

  const handleAcknowledge = async () => {
    if (!userProfile?.uid) return;
    try {
      await acknowledgeUserGuide(userProfile.uid);
      showToast('ברוכים הבאים למערכת ניהול האקווריומים!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בשמירת האישור. נסו שוב.';
      showToast(msg, 'error');
    }
  };

  if (openedGuide) {
    return (
      <div dir="rtl" className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
        <div className="mx-auto mb-4 max-w-5xl rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-right text-sm font-bold text-teal-950">
          שלב אחרון לפני השימוש הראשון: קראו את מדריך השימוש לתפקיד שלכם ולאחר מכן
          לחצו בתחתית הדף על &quot;קראתי והבנתי — כניסה למערכת&quot;.
        </div>
        <UserGuidePage onboardingMode onAcknowledge={handleAcknowledge} />
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className="flex min-h-screen items-center justify-center bg-gradient-to-b from-teal-900 via-teal-800 to-slate-900 p-4"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-right shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-100 text-teal-800">
            <BookOpen className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              לפני השימוש הראשון — מדריך שימוש
            </h1>
            <p className="text-xs font-medium text-teal-700">
              המגמה לחקלאות ימית • מבואות ים
            </p>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-600">
          שלום{' '}
          <strong className="font-bold text-slate-900">
            {userProfile?.display_name}
          </strong>
          ! כדי לוודא שימוש נכון ובטוח במערכת האקווריומים, יש ללחוץ על כפתור
          <strong> מדריך השימוש </strong>
          ולקרוא את ההנחיות לתפקיד שלך לפני הכניסה הראשונה.
        </p>

        <button
          type="button"
          onClick={() => setOpenedGuide(true)}
          className="btn-primary w-full py-3.5 text-base"
        >
          <BookOpen className="h-5 w-5" aria-hidden="true" />
          לחצו כאן לקריאת מדריך השימוש
        </button>

        <div className="border-t border-slate-100 pt-3 text-center">
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            התנתקות והחלפת חשבון
          </button>
        </div>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const {
    firebaseUser,
    userProfile,
    loading,
    isDeactivated,
    needsProfileCompletion,
  } = useAuth();

  if (loading) {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoadingSpinner fullPage label="טוען את פרטי המשתמש..." />
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <RedirectToLoginWithReturn />;
  }

  if (isDeactivated) {
    return <DeactivatedAccountScreen />;
  }

  if (needsProfileCompletion) {
    return <CompleteProfileScreen />;
  }

  if (userProfile.guide_acknowledged === false) {
    return <MandatoryGuideGate />;
  }

  return (
    <AppLayout>
      <PushNotificationPrompt />
      {children}
    </AppLayout>
  );
}

function TeacherAdminRoute({ children }: { children: React.ReactNode }) {
  const { isTeacherOrAdmin } = useAuth();

  return (
    <ProtectedRoute>
      {isTeacherOrAdmin ? (
        children
      ) : (
        <AccessDeniedView
          title="גישה למורים ולמנהלים בלבד"
          message="מסך המעקב היומי מיועד למורים ולמנהלי המערכת בלבד. תוכלו לצפות באקווריומים שלכם במסך האקווריומים."
          fallbackPath="/aquariums"
          fallbackLabel="מעבר לרשימת האקווריומים"
        />
      )}
    </ProtectedRoute>
  );
}

function DutyRoute({ children }: { children: React.ReactNode }) {
  const { canAccessDuty } = useAuth();

  return (
    <ProtectedRoute>
      {canAccessDuty ? (
        children
      ) : (
        <AccessDeniedView
          title="גישה לתורנים, מורים ומנהלים בלבד"
          message="מסך תורנות סופ״ש וחגים מיועד לתורנים, מורים ומנהלי מערכת בלבד."
          fallbackPath="/aquariums"
          fallbackLabel="מעבר לרשימת האקווריומים"
        />
      )}
    </ProtectedRoute>
  );
}

function AdminOnlyRoute({ children }: { children: React.ReactNode }) {
  const { isAdmin, isTeacherOrAdmin, isDuty } = useAuth();

  return (
    <ProtectedRoute>
      {isAdmin ? (
        children
      ) : (
        <AccessDeniedView
          title="אין הרשאת גישה ללוח המנהל"
          message="אזור הניהול מיועד למנהלי מערכת מורשים בלבד."
          fallbackPath={
            isTeacherOrAdmin ? '/daily' : isDuty ? '/duty' : '/aquariums'
          }
          fallbackLabel={
            isTeacherOrAdmin
              ? 'חזרה למעקב היומי'
              : isDuty
                ? 'חזרה לתורנות סופ״ש וחגים'
                : 'חזרה לרשימת האקווריומים'
          }
        />
      )}
    </ProtectedRoute>
  );
}

function HomeRedirect() {
  const { isTeacherOrAdmin, isDuty } = useAuth();
  return (
    <Navigate
      to={isTeacherOrAdmin ? '/daily' : isDuty ? '/duty' : '/aquariums'}
      replace
    />
  );
}

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <HomeRedirect />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums"
              element={
                <ProtectedRoute>
                  <AquariumsListPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/new"
              element={
                <ProtectedRoute>
                  <AquariumFormPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/:id/edit"
              element={
                <ProtectedRoute>
                  <AquariumFormPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/:id/qr"
              element={
                <ProtectedRoute>
                  <PrintableQrPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/:id/history"
              element={
                <ProtectedRoute>
                  <AquariumHistoryPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/:id"
              element={
                <ProtectedRoute>
                  <AquariumDetailPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/daily"
              element={
                <TeacherAdminRoute>
                  <DailyTrackingPage />
                </TeacherAdminRoute>
              }
            />

            <Route
              path="/compliance"
              element={
                <TeacherAdminRoute>
                  <ComplianceReportPage />
                </TeacherAdminRoute>
              }
            />

            <Route
              path="/duty"
              element={
                <DutyRoute>
                  <DutyTrackingPage />
                </DutyRoute>
              }
            />

            <Route
              path="/board"
              element={
                <DutyRoute>
                  <LabBoardPage />
                </DutyRoute>
              }
            />

            <Route path="/tv" element={<TvDisplayPage />} />

            <Route
              path="/guide"
              element={
                <ProtectedRoute>
                  <UserGuidePage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/admin/*"
              element={
                <AdminOnlyRoute>
                  <AdminPortalPage />
                </AdminOnlyRoute>
              }
            />

            <Route
              path="*"
              element={
                <ProtectedRoute>
                  <HomeRedirect />
                </ProtectedRoute>
              }
            />
          </Routes>
        </HashRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
