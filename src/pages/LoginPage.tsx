import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  LogOut,
  Mail,
  QrCode,
  Share,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import schoolLogo from '../assets/logo_white.jpg';
import { useAuth } from '../contexts/AuthContext';
import { FIREBASE_NOT_CONFIGURED_ERROR_HE } from '../lib/firebase';
import {
  hasInvalidHebrewNameChars,
  HEBREW_NAME_ERROR_HE,
  isValidGraduationYear,
  isValidHebrewNamePart,
} from '../services';
import { GRADUATION_YEARS } from '../types/models';
import {
  consumeReturnPath,
  ErrorAlert,
  getCurrentInstallPlatform,
  LoadingSpinner,
  peekReturnPath,
} from '../components/common';

function MicrosoftMarkIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

function GoogleMarkIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.3v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3A7.22 7.22 0 0 1 4.92 12c0-.8.14-1.57.38-2.3V6.61H1.3a12 12 0 0 0 0 10.78l4-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.61l4 3.09c.94-2.83 3.58-4.95 6.7-4.95z"
      />
    </svg>
  );
}

export function LoginPage() {
  const {
    firebaseUser,
    userProfile,
    loading,
    error,
    isConfigured,
    isTeacherOrAdmin,
    isDuty,
    isDeactivated,
    signInWithMicrosoft,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    signOut,
    clearError,
  } = useAuth();

  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [showPreLoginNameForm, setShowPreLoginNameForm] = useState(false);
  const [preLoginFirstName, setPreLoginFirstName] = useState('');
  const [preLoginLastName, setPreLoginLastName] = useState('');
  const [preLoginGraduationYear, setPreLoginGraduationYear] = useState('');
  const [showExtraOptions, setShowExtraOptions] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regFirstName, setRegFirstName] = useState('');
  const [regLastName, setRegLastName] = useState('');
  const [regGraduationYear, setRegGraduationYear] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const pendingReturnPath = peekReturnPath();
  const installPlatform = getCurrentInstallPlatform();
  const isIosBrowser =
    installPlatform === 'ios-safari' || installPlatform === 'ios-other';

  useEffect(() => {
    if (!loading && firebaseUser && userProfile && !isDeactivated) {
      const returnPath = consumeReturnPath();
      if (returnPath) {
        navigate(returnPath, { replace: true });
      } else {
        navigate(
          isTeacherOrAdmin ? '/daily' : isDuty ? '/duty' : '/aquariums',
          { replace: true }
        );
      }
    }
  }, [loading, firebaseUser, userProfile, isDeactivated, isTeacherOrAdmin, isDuty, navigate]);

  const preLoginFirstInvalid = hasInvalidHebrewNameChars(preLoginFirstName);
  const preLoginLastInvalid = hasInvalidHebrewNameChars(preLoginLastName);
  const regFirstInvalid = hasInvalidHebrewNameChars(regFirstName);
  const regLastInvalid = hasInvalidHebrewNameChars(regLastName);

  const resolvePreLoginName = (): {
    valid: boolean;
    nameInput?: {
      firstName: string;
      lastName: string;
      graduationYear?: number | null;
    };
  } => {
    const cleanFirst = preLoginFirstName.trim();
    const cleanLast = preLoginLastName.trim();
    const parsedGradYear = preLoginGraduationYear
      ? Number(preLoginGraduationYear)
      : null;

    if (parsedGradYear !== null && !isValidGraduationYear(parsedGradYear)) {
      setLocalError('יש לבחור שנת סיום לימודים תקינה (2027–2032).');
      return { valid: false };
    }

    if ((cleanFirst && !cleanLast) || (!cleanFirst && cleanLast)) {
      setLocalError(
        'יש להזין גם שם פרטי וגם שם משפחה, או להשאיר את שני השדות ריקים למשתמש קיים.'
      );
      return { valid: false };
    }

    if (parsedGradYear !== null && !cleanFirst && !cleanLast) {
      setLocalError(
        'אם בחרתם שנת סיום לימודים, יש להזין גם שם פרטי ושם משפחה.'
      );
      return { valid: false };
    }

    if (
      cleanFirst &&
      cleanLast &&
      (!isValidHebrewNamePart(cleanFirst) || !isValidHebrewNamePart(cleanLast))
    ) {
      setLocalError(HEBREW_NAME_ERROR_HE);
      return { valid: false };
    }

    return {
      valid: true,
      nameInput:
        cleanFirst && cleanLast
          ? {
              firstName: cleanFirst,
              lastName: cleanLast,
              graduationYear: parsedGradYear,
            }
          : undefined,
    };
  };

  const handleMicrosoftSignIn = async () => {
    setLocalError(null);
    clearError();

    const { valid, nameInput } = resolvePreLoginName();
    if (!valid) return;

    setSubmitting(true);
    try {
      await signInWithMicrosoft(nameInput);
    } catch {
      // Error is handled via AuthContext error state
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    clearError();

    const { valid, nameInput } = resolvePreLoginName();
    if (!valid) return;

    setSubmitting(true);
    try {
      await signInWithGoogle(nameInput);
    } catch {
      // Error is handled via AuthContext error state
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();

    if (!email.trim() || !password) {
      setLocalError('יש להזין כתובת דוא״ל וסיסמה.');
      return;
    }

    if (
      authMode === 'register' &&
      (!isValidHebrewNamePart(regFirstName) || !isValidHebrewNamePart(regLastName))
    ) {
      setLocalError(HEBREW_NAME_ERROR_HE);
      return;
    }

    const parsedRegYear = regGraduationYear ? Number(regGraduationYear) : null;
    if (
      authMode === 'register' &&
      parsedRegYear !== null &&
      !isValidGraduationYear(parsedRegYear)
    ) {
      setLocalError('יש לבחור שנת סיום לימודים תקינה (2027–2032).');
      return;
    }

    setSubmitting(true);
    try {
      if (authMode === 'register') {
        await registerWithEmail(
          email,
          password,
          regFirstName.trim(),
          regLastName.trim(),
          parsedRegYear
        );
      } else {
        await signInWithEmail(email, password);
      }
    } catch {
      // Error is displayed via AuthContext error state
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <LoadingSpinner fullPage label="בודק מצב התחברות..." />
      </div>
    );
  }

  // Deactivated user account view
  if (firebaseUser && isDeactivated) {
    return (
      <div
        dir="rtl"
        className="flex min-h-screen items-center justify-center bg-gradient-to-b from-teal-900 via-teal-800 to-slate-900 p-4"
      >
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-right shadow-2xl">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
            <ShieldAlert className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            חשבונך הושבת במערכת
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
            הגישה עבור החשבון{' '}
            <span className="font-bold text-slate-800">
              {userProfile?.email || firebaseUser.email}
            </span>{' '}
            הושבתה על ידי מנהל המערכת. לצורך הפעלה מחדש, יש לפנות למורה או למנהל
            המערכת במגמה לחקלאות ימית.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="btn-secondary mt-6 w-full py-3"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            התנתקות והחלפת חשבון
          </button>
        </div>
      </div>
    );
  }

  const displayedError = localError || error;

  return (
    <div
      dir="rtl"
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-teal-950 via-teal-900 to-cyan-950 px-4 py-10 text-right"
    >
      {/* Subtle decorative marine waves */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-cyan-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-teal-400/15 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-md">
        <div className="rounded-3xl border border-white/15 bg-white p-6 shadow-2xl sm:p-8">
          {/* Header Branding */}
          <div className="mb-6 flex flex-col items-center text-center">
            <img
              src={schoolLogo}
              alt="סמל המגמה לחקלאות ימית מבואות ים"
              className="mb-3 h-28 w-28 rounded-full bg-white p-1.5 shadow-md ring-1 ring-slate-200/90 object-contain"
            />
            <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800 ring-1 ring-inset ring-teal-200">
              המגמה לחקלאות ימית • מבואות ים
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
              מערכת ניהול אקווריומים
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              תיעוד האכלות וטיפולים, דיווח תקלות ומעקב יומי בזמן אמת
            </p>
          </div>

          {/* Deep-link preservation indicator (e.g. after scanning QR code) */}
          {pendingReturnPath && pendingReturnPath.startsWith('/aquariums/') && (
            <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-cyan-200 bg-cyan-50 p-3.5 text-right text-cyan-950">
              <QrCode className="mt-0.5 h-5 w-5 shrink-0 text-cyan-700" aria-hidden="true" />
              <div className="text-xs leading-relaxed">
                <p className="font-bold">זוהה קישור ישיר לאקווריום</p>
                <p className="mt-0.5 text-cyan-800">
                  לאחר ההתחברות תועברו אוטומטית למסך האקווריום שסרקתם.
                </p>
              </div>
            </div>
          )}

          {/* Missing Firebase Configuration Notice */}
          {!isConfigured && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-right text-amber-950"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
                <div className="text-sm leading-relaxed">
                  <h2 className="font-bold text-amber-950">
                    נדרשת הגדרת חיבור למסד הנתונים
                  </h2>
                  <p className="mt-1 text-xs text-amber-900">
                    {FIREBASE_NOT_CONFIGURED_ERROR_HE}
                  </p>
                </div>
              </div>
            </div>
          )}

          {displayedError && (
            <div className="mb-5">
              <ErrorAlert title="לא ניתן להתחבר" message={displayedError} />
            </div>
          )}

          {/* Pre-Login First-Time Registration Name Section */}
          <div className="mb-4 rounded-2xl border border-teal-100 bg-teal-50/50 p-3 text-right">
            <button
              type="button"
              onClick={() => {
                setShowPreLoginNameForm((prev) => !prev);
                setLocalError(null);
              }}
              aria-expanded={showPreLoginNameForm}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-1.5 py-1 text-xs font-bold text-teal-900 transition hover:text-teal-700"
            >
              <span className="inline-flex items-center gap-1.5">
                <UserPlus className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                נרשמים לראשונה? הזנת שם פרטי ושם משפחה
              </span>
              {showPreLoginNameForm ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              )}
            </button>

            {showPreLoginNameForm && (
              <div className="mt-3 space-y-3 border-t border-teal-100 pt-3">
                <p className="text-xs leading-relaxed text-teal-900/80">
                  הזנת השם כאן קובעת את שמכם המלא בעברית במערכת במקום שם החשבון
                  במיקרוסופט או בגוגל. משתמשים שכבר רשומים יכולים להשאיר ריק
                  ולהתחבר ישירות.
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="prelogin-first-name" className="label-field text-xs">
                      שם פרטי
                    </label>
                    <input
                      id="prelogin-first-name"
                      type="text"
                      maxLength={60}
                      value={preLoginFirstName}
                      onChange={(e) => {
                        setPreLoginFirstName(e.target.value);
                        if (localError) setLocalError(null);
                      }}
                      placeholder="הזינו שם פרטי"
                      autoComplete="given-name"
                      aria-invalid={preLoginFirstInvalid}
                      className={`input-field py-2 text-sm ${
                        preLoginFirstInvalid
                          ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                          : ''
                      }`}
                      disabled={submitting || !isConfigured}
                    />
                  </div>
                  <div>
                    <label htmlFor="prelogin-last-name" className="label-field text-xs">
                      שם משפחה
                    </label>
                    <input
                      id="prelogin-last-name"
                      type="text"
                      maxLength={60}
                      value={preLoginLastName}
                      onChange={(e) => {
                        setPreLoginLastName(e.target.value);
                        if (localError) setLocalError(null);
                      }}
                      placeholder="הזינו שם משפחה"
                      autoComplete="family-name"
                      aria-invalid={preLoginLastInvalid}
                      className={`input-field py-2 text-sm ${
                        preLoginLastInvalid
                          ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                          : ''
                      }`}
                      disabled={submitting || !isConfigured}
                    />
                  </div>
                </div>
                {preLoginFirstInvalid || preLoginLastInvalid ? (
                  <p role="alert" className="text-xs font-bold text-rose-700">
                    יש להזין באותיות עברית בלבד
                  </p>
                ) : (
                  <p className="text-[11px] text-teal-800/80">
                    יש להזין באותיות עברית בלבד
                  </p>
                )}

                <div>
                  <label
                    htmlFor="prelogin-graduation-year"
                    className="label-field text-xs"
                  >
                    שנת סיום לימודים
                  </label>
                  <select
                    id="prelogin-graduation-year"
                    value={preLoginGraduationYear}
                    onChange={(e) => {
                      setPreLoginGraduationYear(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    disabled={submitting || !isConfigured}
                    className="input-field py-2 text-sm"
                  >
                    <option value="">בחר שנת סיום לימודים</option>
                    {GRADUATION_YEARS.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-teal-800/80">
                    לתלמידים — מורים ומנהלים יכולים להשאיר ריק
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Primary 1-Tap Microsoft 365 Sign-In Button */}
          <button
            type="button"
            onClick={handleMicrosoftSignIn}
            disabled={submitting || !isConfigured}
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-teal-700 px-5 py-3.5 text-base font-extrabold text-white shadow-md transition hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white p-1 shadow-sm">
              <MicrosoftMarkIcon />
            </span>
            <span>
              {submitting ? 'מתחבר לחשבון...' : 'התחברות באמצעות מיקרוסופט 365'}
            </span>
          </button>

          <p className="mt-3 text-center text-xs text-slate-500">
            החיבור נשמר במכשיר כדי לאפשר תיעוד מהיר בסריקות QR הבאות
          </p>

          {/* iOS Home-Screen Add Guidance (shown only on iOS browser, never standalone/Android/desktop) */}
          {isIosBrowser && (
            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 text-right text-teal-950">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-teal-700 shadow-sm ring-1 ring-inset ring-teal-200">
                <Share className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="text-xs leading-relaxed">
                <p className="font-extrabold text-teal-950">הוספה למסך הבית</p>
                <p className="mt-0.5 text-teal-900">
                  יש ללחוץ בחלונית התחתונה ליד כתובת האתר על שיתוף, ואז הוספה למסך הבית
                </p>
              </div>
            </div>
          )}

          {/* Collapsible Extra Login Options (Google + Email/Password) */}
          <div className="mt-6 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => {
                setShowExtraOptions((prev) => !prev);
                setLocalError(null);
                clearError();
              }}
              aria-expanded={showExtraOptions}
              className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-4 w-4 text-slate-400" aria-hidden="true" />
                אפשרויות התחברות נוספות
              </span>
              {showExtraOptions ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {showExtraOptions && (
              <div className="mt-4 space-y-4 text-right">
                {/* Secondary Google Sign-In */}
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={submitting || !isConfigured}
                  className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-sm transition hover:border-teal-500 hover:bg-teal-50/40 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99]"
                >
                  <GoogleMarkIcon />
                  <span>
                    {submitting ? 'מתחבר לחשבון...' : 'התחברות באמצעות גוגל'}
                  </span>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="mx-3 shrink-0 text-xs font-medium text-slate-400">
                    או עם דוא״ל וסיסמה
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>

                <form onSubmit={handleEmailSubmit} className="space-y-3.5 text-right">
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setLocalError(null);
                    }}
                    className={`rounded-lg py-1.5 text-xs font-bold transition ${
                      authMode === 'login'
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    כניסה לחשבון קיים
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setLocalError(null);
                    }}
                    className={`rounded-lg py-1.5 text-xs font-bold transition ${
                      authMode === 'register'
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    הרשמה חדשה
                  </button>
                </div>

                {authMode === 'register' && (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="register-first-name" className="label-field">
                          שם פרטי <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="register-first-name"
                          type="text"
                          required
                          maxLength={60}
                          value={regFirstName}
                          onChange={(e) => {
                            setRegFirstName(e.target.value);
                            if (localError) setLocalError(null);
                          }}
                          placeholder="הזינו שם פרטי"
                          autoComplete="given-name"
                          aria-invalid={regFirstInvalid}
                          className={`input-field ${
                            regFirstInvalid
                              ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                              : ''
                          }`}
                          disabled={submitting || !isConfigured}
                        />
                      </div>
                      <div>
                        <label htmlFor="register-last-name" className="label-field">
                          שם משפחה <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="register-last-name"
                          type="text"
                          required
                          maxLength={60}
                          value={regLastName}
                          onChange={(e) => {
                            setRegLastName(e.target.value);
                            if (localError) setLocalError(null);
                          }}
                          placeholder="הזינו שם משפחה"
                          autoComplete="family-name"
                          aria-invalid={regLastInvalid}
                          className={`input-field ${
                            regLastInvalid
                              ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                              : ''
                          }`}
                          disabled={submitting || !isConfigured}
                        />
                      </div>
                    </div>
                    {regFirstInvalid || regLastInvalid ? (
                      <p role="alert" className="text-xs font-bold text-rose-700">
                        יש להזין באותיות עברית בלבד
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500">
                        יש להזין באותיות עברית בלבד
                      </p>
                    )}

                    <div className="pt-1.5">
                      <label
                        htmlFor="register-graduation-year"
                        className="label-field"
                      >
                        שנת סיום לימודים
                      </label>
                      <select
                        id="register-graduation-year"
                        value={regGraduationYear}
                        onChange={(e) => {
                          setRegGraduationYear(e.target.value);
                          if (localError) setLocalError(null);
                        }}
                        disabled={submitting || !isConfigured}
                        className="input-field"
                      >
                        <option value="">בחר שנת סיום לימודים</option>
                        {GRADUATION_YEARS.map((year) => (
                          <option key={year} value={year}>
                            {year}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-slate-500">
                        לתלמידים — מורים ומנהלים יכולים להשאיר ריק
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="login-email" className="label-field">
                    כתובת דוא״ל
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="הזינו כתובת דוא״ל"
                    autoComplete="email"
                    className="input-field"
                    disabled={submitting || !isConfigured}
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="label-field">
                    סיסמה
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="הזינו סיסמה"
                    autoComplete={
                      authMode === 'register' ? 'new-password' : 'current-password'
                    }
                    className="input-field"
                    disabled={submitting || !isConfigured}
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || !isConfigured}
                  className="btn-primary w-full py-3"
                >
                  {submitting
                    ? 'מעבד בקשה...'
                    : authMode === 'register'
                      ? 'יצירת חשבון וכניסה'
                      : 'כניסה למערכת'}
                </button>
              </form>
              </div>
            )}
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-teal-100/80">
          המגמה לחקלאות ימית • בית הספר מבואות ים
        </p>
      </div>
    </div>
  );
}
