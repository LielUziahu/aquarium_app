import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  ClipboardCheck,
  Download,
  Eye,
  Fish,
  LayoutGrid,
  LogOut,
  Menu,
  Pencil,
  Plus,
  QrCode,
  Shield,
  Sun,
  X,
} from 'lucide-react';
import schoolLogo from '../../assets/logo_white.jpg';
import { useAuth } from '../../contexts/AuthContext';
import {
  disablePushOnCurrentDevice,
  enablePushNotificationsForUser,
  getCurrentDeviceFcmToken,
  getNotificationPermissionState,
  hasInvalidHebrewNameChars,
  HEBREW_NAME_ERROR_HE,
  isIosNonStandalone,
  isPushApiSupported,
  isValidGraduationYear,
  isValidHebrewNamePart,
  subscribeForegroundPushMessages,
} from '../../services';
import {
  GRADUATION_YEARS,
  ROLE_LABELS_HE,
  type UserRole,
} from '../../types/models';
import {
  ErrorAlert,
  getCurrentInstallPlatform,
  getDeferredInstallPrompt,
  InstallAppPrompt,
  isPwaMarkedInstalled,
  Modal,
  OfflineBanner,
  QrScannerModal,
  RoleBadge,
  subscribeInstallPrompt,
  useToast,
} from '../common';

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const {
    userProfile,
    isAdmin,
    isRealAdmin,
    viewAsRole,
    isImpersonatingRole,
    setViewAsRole,
    isTeacherOrAdmin,
    isDuty,
    canAccessDuty,
    completeProfileName,
    signOut,
  } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Edit user first/last name & graduation year modal state
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editGraduationYear, setEditGraduationYear] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // Per-device Web Push notifications state inside Profile modal
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationPermissionState());
  const [devicePushToken, setDevicePushToken] = useState<string | null>(() =>
    getCurrentDeviceFcmToken()
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);

  // PWA install prompt state
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [isInstalledPwa, setIsInstalledPwa] = useState<boolean>(
    () => getCurrentInstallPlatform() === 'standalone' || isPwaMarkedInstalled()
  );
  const [hasNativeInstallPrompt, setHasNativeInstallPrompt] = useState<boolean>(
    () => Boolean(getDeferredInstallPrompt())
  );

  useEffect(() => {
    const syncPwaState = () => {
      setIsInstalledPwa(
        getCurrentInstallPlatform() === 'standalone' || isPwaMarkedInstalled()
      );
      setHasNativeInstallPrompt(Boolean(getDeferredInstallPrompt()));
    };
    syncPwaState();
    return subscribeInstallPrompt(syncPwaState);
  }, []);

  // Display crisp in-app Hebrew toast when foreground FCM push notifications arrive
  useEffect(() => {
    if (!userProfile?.is_active) return;
    let active = true;
    let unsubscribe: (() => void) | null = null;

    void subscribeForegroundPushMessages(({ title, body }) => {
      if (!active) return;
      const text = body ? `${title} — ${body}` : title;
      showToast(text, 'info');
    }).then((unsub) => {
      if (!active) {
        unsub();
      } else {
        unsubscribe = unsub;
      }
    });

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [userProfile?.uid, userProfile?.is_active, showToast]);

  const refreshDevicePushState = () => {
    setPushPermission(getNotificationPermissionState());
    setDevicePushToken(getCurrentDeviceFcmToken());
  };

  const openEditNameModal = () => {
    if (!userProfile) return;
    if (userProfile.first_name || userProfile.last_name) {
      setEditFirstName(userProfile.first_name ?? '');
      setEditLastName(userProfile.last_name ?? '');
    } else {
      const parts = userProfile.display_name.trim().split(/\s+/).filter(Boolean);
      setEditFirstName(parts[0] ?? '');
      setEditLastName(parts.slice(1).join(' '));
    }
    setEditGraduationYear(
      userProfile.graduation_year ? String(userProfile.graduation_year) : ''
    );
    setNameError(null);
    setPushFeedback(null);
    refreshDevicePushState();
    setMobileMenuOpen(false);
    setNameModalOpen(true);
  };

  const handleEnablePushInProfile = () => {
    if (!userProfile || pushBusy) return;
    setPushFeedback(null);

    // Invoke Notification.requestPermission() synchronously inside onClick for iOS Safari
    const permissionPromise =
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'default'
        ? window.Notification.requestPermission()
        : Promise.resolve(
            typeof window !== 'undefined' && 'Notification' in window
              ? window.Notification.permission
              : ('denied' as NotificationPermission)
          );

    setPushBusy(true);
    void permissionPromise
      .then((perm) => enablePushNotificationsForUser(userProfile, perm))
      .then((result) => {
        refreshDevicePushState();
        if (result.ok) {
          showToast('ההתראות הופעלו בהצלחה במכשיר זה!', 'success');
        } else {
          setPushFeedback(
            result.error || 'לא ניתן היה להפעיל התראות כרגע. נסו שוב.'
          );
        }
      })
      .catch(() => {
        setPushFeedback('שגיאה בהפעלת ההתראות במכשיר זה.');
      })
      .finally(() => {
        setPushBusy(false);
      });
  };

  const handleDisablePushInProfile = async () => {
    if (!userProfile || pushBusy) return;
    setPushFeedback(null);
    setPushBusy(true);
    try {
      await disablePushOnCurrentDevice(userProfile);
      refreshDevicePushState();
      showToast('התראות הדחיפה הושבתו במכשיר זה', 'info');
    } catch {
      setPushFeedback('שגיאה בהשבתת ההתראות במכשיר זה.');
    } finally {
      setPushBusy(false);
    }
  };

  const editFirstInvalid = hasInvalidHebrewNameChars(editFirstName);
  const editLastInvalid = hasInvalidHebrewNameChars(editLastName);
  const editNameHasInvalidChars = editFirstInvalid || editLastInvalid;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    const cleanFirst = editFirstName.trim();
    const cleanLast = editLastName.trim();
    if (!isValidHebrewNamePart(cleanFirst) || !isValidHebrewNamePart(cleanLast)) {
      setNameError(HEBREW_NAME_ERROR_HE);
      return;
    }

    const parsedYear = editGraduationYear ? Number(editGraduationYear) : null;
    if (parsedYear !== null && !isValidGraduationYear(parsedYear)) {
      setNameError('יש לבחור שנת סיום לימודים תקינה (2027–2032).');
      return;
    }

    setSavingName(true);
    try {
      await completeProfileName(cleanFirst, cleanLast, parsedYear);
      setNameModalOpen(false);
      showToast('הפרטים עודכנו בהצלחה', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'שגיאה בעדכון הפרטים. נסו שוב.';
      setNameError(msg);
    } finally {
      setSavingName(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      showToast('התנתקת מהמערכת בהצלחה', 'info');
      navigate('/login', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'שגיאה בהתנתקות מהמערכת';
      showToast(msg, 'error');
    } finally {
      setSigningOut(false);
    }
  };

  const navLinks = [
    {
      to: '/aquariums',
      label: 'אקווריומים',
      icon: Fish,
      visible: true,
      end: true,
    },
    {
      to: '/aquariums/new',
      label: 'אקווריום חדש',
      icon: Plus,
      visible: !isTeacherOrAdmin && !isDuty,
      end: true,
    },
    {
      to: '/daily',
      label: 'מעקב יומי',
      icon: ClipboardCheck,
      visible: isTeacherOrAdmin,
      end: false,
    },
    {
      to: '/duty',
      label: 'תורנות סופ״ש וחגים',
      icon: Sun,
      visible: canAccessDuty,
      end: false,
    },
    {
      to: '/board',
      label: 'לוח חדרים',
      icon: LayoutGrid,
      visible: canAccessDuty,
      end: false,
    },
    {
      to: '/compliance',
      label: 'דוח עמידה',
      icon: BarChart3,
      visible: isTeacherOrAdmin,
      end: false,
    },
    {
      to: '/admin',
      label: 'לוח מנהל',
      icon: Shield,
      visible: isAdmin,
      end: false,
    },
    {
      to: '/guide',
      label: 'מדריך שימוש',
      icon: BookOpen,
      visible: true,
      end: false,
    },
  ].filter((item) => item.visible);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 text-right text-slate-900 flex flex-col">
      {/* Top sticky navigation header */}
      <header className="no-print sticky top-0 z-40 border-b border-teal-900/10 bg-white/95 backdrop-blur-md shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand + Desktop Nav */}
          <div className="flex items-center gap-6">
            <Link
              to={isTeacherOrAdmin ? '/daily' : isDuty ? '/duty' : '/aquariums'}
              className="flex items-center gap-2.5 group"
            >
              <img
                src={schoolLogo}
                alt="סמל המגמה לחקלאות ימית מבואות ים"
                className="h-11 w-11 shrink-0 rounded-full bg-white p-0.5 shadow-sm ring-1 ring-slate-200 object-contain transition group-hover:ring-teal-400"
              />
              <div className="leading-tight">
                <div className="text-base font-extrabold tracking-tight text-slate-900">
                  אקווריומים • מבואות ים
                </div>
                <div className="text-xs font-medium text-teal-700">
                  המגמה לחקלאות ימית
                </div>
              </div>
            </Link>

            <nav aria-label="ניווט ראשי" className="hidden md:flex items-center gap-1.5">
              {navLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                        isActive
                          ? 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          {/* Desktop User Info & Logout */}
          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-teal-800"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>סריקת QR</span>
            </button>

            {!isInstalledPwa && hasNativeInstallPrompt && (
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800 transition hover:bg-teal-100"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>התקנת אפליקציה</span>
              </button>
            )}

            {userProfile && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5">
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-800 leading-tight">
                    {userProfile.display_name}
                  </div>
                </div>
                <RoleBadge role={userProfile.role} />
                <button
                  type="button"
                  onClick={openEditNameModal}
                  title="עדכון שם"
                  aria-label="עדכון שם פרטי ושם משפחה"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white hover:text-teal-700"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>התנתקות</span>
            </button>
          </div>

          {/* Mobile Hamburger Menu Button */}
          <div className="flex items-center gap-2 md:hidden">
            {userProfile && <RoleBadge role={userProfile.role} />}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'סגירת תפריט' : 'פתיחת תפריט'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 shadow-lg md:hidden">
            {userProfile && (
              <div className="mb-3 rounded-xl bg-slate-50 px-3.5 py-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900">
                      {userProfile.display_name}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {userProfile.email}
                    </div>
                  </div>
                  <RoleBadge role={userProfile.role} />
                </div>
                <button
                  type="button"
                  onClick={openEditNameModal}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-teal-800 shadow-sm transition hover:bg-teal-50"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  עדכון שם
                </button>
              </div>
            )}

            <nav aria-label="תפריט ניווט נייד" className="flex flex-col gap-1">
              {navLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                        isActive
                          ? 'bg-teal-50 text-teal-800'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setScannerOpen(true);
                }}
                className="mt-1 flex items-center gap-2.5 rounded-xl bg-teal-700 px-3.5 py-2.5 text-sm font-bold text-white"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                סריקת QR לאקווריום
              </button>

              {(isTeacherOrAdmin || isDuty) && (
                <Link
                  to="/aquariums/new"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-1 flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm font-semibold text-teal-800"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  אקווריום חדש
                </Link>
              )}

              {!isInstalledPwa && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setInstallModalOpen(true);
                  }}
                  className="mt-1 flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm font-bold text-teal-800"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  הוספה למסך הבית
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleSignOut();
                }}
                disabled={signingOut}
                className="mt-2 flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-700"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                התנתקות
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* Sticky Offline Banner */}
      <OfflineBanner />

      {/* System Manager Role Preview / QA Bar */}
      {isRealAdmin && (
        <div
          dir="rtl"
          className={`no-print border-b px-4 py-2 text-xs ${
            isImpersonatingRole
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-slate-200 bg-slate-100/80 text-slate-700'
          }`}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <Eye className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                {isImpersonatingRole && viewAsRole
                  ? `מצב תצוגה מקדימה / בדיקה: צופה במערכת בתור "${ROLE_LABELS_HE[viewAsRole]}"`
                  : 'תצוגה לפי תפקיד (להדרכה ולבדיקות):'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { role: 'admin', label: 'מנהל מערכת', path: '/admin' },
                  { role: 'teacher', label: 'מורה', path: '/daily' },
                  { role: 'duty', label: 'תורן', path: '/duty' },
                  { role: 'student', label: 'תלמיד', path: '/aquariums' },
                ] as const
              ).map((opt) => {
                const currentRole: UserRole = viewAsRole ?? 'admin';
                const active = currentRole === opt.role;
                return (
                  <button
                    key={opt.role}
                    type="button"
                    onClick={() => {
                      setViewAsRole(opt.role === 'admin' ? null : opt.role);
                      navigate(opt.path);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      active
                        ? 'bg-teal-700 text-white shadow-sm'
                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-24 sm:px-6 md:py-7 md:pb-10">
        <InstallAppPrompt
          manualOpen={installModalOpen}
          onManualClose={() => setInstallModalOpen(false)}
        />
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar for Fast 1-Handed Field Use */}
      <nav
        aria-label="ניווט מהיר בתחתית המסך"
        className="no-print pb-safe fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto flex max-w-lg items-center justify-around px-1 pt-2">
          <NavLink
            to="/aquariums"
            end
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                isActive ? 'text-teal-700' : 'text-slate-500'
              }`
            }
          >
            <Fish className="h-5 w-5" aria-hidden="true" />
            <span>אקווריומים</span>
          </NavLink>

          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="flex flex-col items-center gap-1 rounded-2xl bg-teal-700 px-3.5 py-1.5 text-[11px] font-bold text-white shadow-sm transition active:scale-95"
          >
            <QrCode className="h-5 w-5" aria-hidden="true" />
            <span>סריקת QR</span>
          </button>

          {isDuty && (
            <NavLink
              to="/duty"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  isActive ? 'text-teal-700' : 'text-slate-500'
                }`
              }
            >
              <Sun className="h-5 w-5" aria-hidden="true" />
              <span>תורנות</span>
            </NavLink>
          )}

          {isDuty && (
            <NavLink
              to="/board"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  isActive ? 'text-teal-700' : 'text-slate-500'
                }`
              }
            >
              <LayoutGrid className="h-5 w-5" aria-hidden="true" />
              <span>לוח חדרים</span>
            </NavLink>
          )}

          {!isTeacherOrAdmin && !isDuty && (
            <NavLink
              to="/aquariums/new"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-teal-700 hover:bg-teal-50/70'
                }`
              }
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              <span>אקווריום חדש</span>
            </NavLink>
          )}

          {isTeacherOrAdmin && (
            <NavLink
              to="/daily"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  isActive ? 'text-teal-700' : 'text-slate-500'
                }`
              }
            >
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              <span>מעקב יומי</span>
            </NavLink>
          )}

          {isTeacherOrAdmin && (
            <NavLink
              to="/compliance"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  isActive ? 'text-teal-700' : 'text-slate-500'
                }`
              }
            >
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
              <span>דוח עמידה</span>
            </NavLink>
          )}

          {isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  isActive ? 'text-teal-700' : 'text-slate-500'
                }`
              }
            >
              <Shield className="h-5 w-5" aria-hidden="true" />
              <span>מנהל</span>
            </NavLink>
          )}
        </div>
      </nav>
      {/* Built-in Camera QR Scanner Modal */}
      <QrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(aquariumId) => {
          navigate(`/aquariums/${encodeURIComponent(aquariumId)}`);
        }}
      />

      {/* Edit User Name Modal */}
      <Modal
        isOpen={nameModalOpen}
        onClose={() => !savingName && setNameModalOpen(false)}
        title="עדכון שם פרטי ושם משפחה"
        subtitle="השם שיוגדר כאן יוצג בתיעוד הטיפולים, בטבלת המעקב היומי ובקבוצות האקווריומים."
        footer={
          <>
            <button
              type="button"
              onClick={() => setNameModalOpen(false)}
              disabled={savingName}
              className="btn-secondary"
            >
              ביטול
            </button>
            <button
              type="submit"
              form="edit-user-name-form"
              disabled={savingName || editNameHasInvalidChars}
              className="btn-primary"
            >
              {savingName ? 'שומר...' : 'שמירת שם'}
            </button>
          </>
        }
      >
        <form
          id="edit-user-name-form"
          onSubmit={handleSaveName}
          className="space-y-4"
        >
          {nameError && (
            <ErrorAlert title="שגיאה בעדכון השם" message={nameError} />
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-profile-first-name" className="label-field">
                שם פרטי <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-profile-first-name"
                type="text"
                required
                maxLength={60}
                value={editFirstName}
                onChange={(e) => {
                  setEditFirstName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="הזינו שם פרטי"
                autoComplete="given-name"
                aria-invalid={editFirstInvalid}
                disabled={savingName}
                className={`input-field ${
                  editFirstInvalid
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                    : ''
                }`}
              />
            </div>
            <div>
              <label htmlFor="edit-profile-last-name" className="label-field">
                שם משפחה <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-profile-last-name"
                type="text"
                required
                maxLength={60}
                value={editLastName}
                onChange={(e) => {
                  setEditLastName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="הזינו שם משפחה"
                autoComplete="family-name"
                aria-invalid={editLastInvalid}
                disabled={savingName}
                className={`input-field ${
                  editLastInvalid
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                    : ''
                }`}
              />
            </div>
          </div>

          {editNameHasInvalidChars ? (
            <p role="alert" className="text-xs font-bold text-rose-700">
              {HEBREW_NAME_ERROR_HE}
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              יש להזין באותיות עברית בלבד
            </p>
          )}

          <div>
            <label htmlFor="edit-profile-graduation-year" className="label-field">
              שנת סיום לימודים
            </label>
            <select
              id="edit-profile-graduation-year"
              value={editGraduationYear}
              onChange={(e) => {
                setEditGraduationYear(e.target.value);
                if (nameError) setNameError(null);
              }}
              disabled={savingName}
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
              לתלמידים — מורים, מנהלים ותורנים יכולים להשאיר ריק
            </p>
          </div>

          {/* Per-device Push Notifications Section */}
          {(() => {
            const iosBrowserOnly = isIosNonStandalone();
            const pushSupported = isPushApiSupported();
            const isActiveOnDevice =
              !iosBrowserOnly &&
              pushSupported &&
              pushPermission === 'granted' &&
              (Boolean(devicePushToken) ||
                ((userProfile?.fcmTokens?.length ?? 0) > 0 &&
                  userProfile?.notificationsEnabled !== false));

            const statusLabel = isActiveOnDevice
              ? 'פעיל במכשיר זה'
              : iosBrowserOnly
                ? 'נדרשת הוספה למסך הבית'
                : !pushSupported
                  ? 'לא נתמך במכשיר'
                  : pushPermission === 'denied'
                    ? 'חסום בדפדפן'
                    : 'ממתין לאישור';

            const statusClasses = isActiveOnDevice
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : iosBrowserOnly
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : pushPermission === 'denied'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : !pushSupported
                    ? 'border-slate-200 bg-slate-100 text-slate-600'
                    : 'border-sky-200 bg-sky-50 text-sky-900';

            return (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <Bell className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    <span>התראות דחיפה למכשיר</span>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusClasses}`}
                  >
                    {statusLabel}
                  </span>
                </div>

                {pushFeedback && (
                  <p role="alert" className="text-xs font-bold text-rose-700">
                    {pushFeedback}
                  </p>
                )}

                {iosBrowserOnly ? (
                  <p className="text-xs leading-relaxed text-amber-900">
                    באייפון ובאייפד יש להוסיף קודם את האפליקציה למסך הבית דרך
                    כפתור השיתוף ← <strong>הוספה למסך הבית</strong>, ולאחר מכן
                    להפעיל התראות מהאפליקציה המותקנת.
                  </p>
                ) : !pushSupported ? (
                  <p className="text-xs leading-relaxed text-slate-600">
                    הדפדפן או המכשיר הנוכחי אינם תומכים בהתראות דחיפה.
                  </p>
                ) : pushPermission === 'denied' ? (
                  <p className="text-xs leading-relaxed text-rose-900">
                    ההתראות חסומות כרגע בדפדפן. פתחו את{' '}
                    <strong>הגדרות המכשיר / הדפדפן ← התראות ← אפשור התראות לאתר</strong>{' '}
                    ורעננו את העמוד.
                  </p>
                ) : isActiveOnDevice ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600">
                      מכשיר זה רשום לקבלת עדכונים והתראות בזמן אמת.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleDisablePushInProfile()}
                      disabled={pushBusy}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                    >
                      <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {pushBusy ? 'מעדכן...' : 'השבת התראות במכשיר זה'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs leading-relaxed text-slate-600">
                      הפעילו התראות כדי לקבל עדכונים מיידיים על משימות, תזכורות
                      ותקלות במכשיר זה.
                    </p>
                    <button
                      type="button"
                      onClick={handleEnablePushInProfile}
                      disabled={pushBusy}
                      className="btn-primary w-full py-2 text-xs font-extrabold"
                    >
                      <Bell className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {pushBusy ? 'מפעיל התראות...' : 'הפעל התראות'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
        </form>
      </Modal>
    </div>
  );
}
