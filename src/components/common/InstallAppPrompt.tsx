import React, { useEffect, useState } from 'react';
import {
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import schoolLogo from '../../assets/logo_white.jpg';
import { Modal } from './Modal';
import { useToast } from './ToastContext';
import {
  dismissInstallPrompt,
  getCurrentInstallPlatform,
  getDeferredInstallPrompt,
  isInstallPromptDismissed,
  isPwaMarkedInstalled,
  subscribeInstallPrompt,
  triggerNativeInstall,
  type BeforeInstallPromptEvent,
  type InstallPlatform,
} from './pwaInstall';

interface InstallAppPromptProps {
  manualOpen?: boolean;
  onManualClose?: () => void;
}

export function InstallAppPrompt({
  manualOpen = false,
  onManualClose,
}: InstallAppPromptProps) {
  const { showToast } = useToast();
  const [platform, setPlatform] = useState<InstallPlatform>(() =>
    getCurrentInstallPlatform()
  );
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() => getDeferredInstallPrompt());
  const [installed, setInstalled] = useState<boolean>(
    () => getCurrentInstallPlatform() === 'standalone' || isPwaMarkedInstalled()
  );
  const [dismissed, setDismissed] = useState<boolean>(() =>
    isInstallPromptDismissed()
  );
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const syncState = () => {
      const currentPlatform = getCurrentInstallPlatform();
      setPlatform(currentPlatform);
      setDeferredPrompt(getDeferredInstallPrompt());
      setInstalled(
        currentPlatform === 'standalone' || isPwaMarkedInstalled()
      );
    };

    syncState();
    return subscribeInstallPrompt(syncState);
  }, []);

  const handleNativeInstall = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const outcome = await triggerNativeInstall();
      if (outcome === 'accepted') {
        setInstalled(true);
        onManualClose?.();
        showToast('האפליקציה נוספה למסך הבית בהצלחה!', 'success');
      } else if (outcome === 'dismissed') {
        dismissInstallPrompt();
        setDismissed(true);
        onManualClose?.();
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleDismissAutoBanner = () => {
    dismissInstallPrompt();
    setDismissed(true);
  };

  const renderInstallBody = (isModal: boolean) => {
    // 1. Native Android / Chromium 1-tap install prompt
    if (deferredPrompt) {
      return (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
            הוסיפו את מערכת האקווריומים למסך הבית של המכשיר לגישה מהירה בלחיצה
            אחת, בדיוק כמו אפליקציה.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleNativeInstall()}
              disabled={installing}
              className="btn-primary py-2.5 px-4 text-sm"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>
                {installing ? 'פותח חלון התקנה...' : 'הוספה למסך הבית'}
              </span>
            </button>
            {!isModal && (
              <button
                type="button"
                onClick={handleDismissAutoBanner}
                disabled={installing}
                className="btn-secondary py-2.5 px-3.5 text-xs"
              >
                לא עכשיו
              </button>
            )}
          </div>
        </div>
      );
    }

    // 2. iOS Safari or other iOS browsers Hebrew guide
    if (platform === 'ios-safari' || platform === 'ios-other') {
      return (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 rounded-xl bg-teal-50/70 px-3 py-2.5 text-xs leading-relaxed text-teal-950 sm:text-sm">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white text-teal-800 shadow-sm ring-1 ring-inset ring-teal-200">
              <Share className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <p className="font-semibold">
              יש ללחוץ בחלונית התחתונה ליד כתובת האתר על שיתוף, ואז הוספה למסך הבית
            </p>
          </div>
          <ol className="space-y-2 text-xs text-slate-700 sm:text-sm">
            <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-800">
                <Share className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span>
                <strong className="font-bold text-slate-900">שלב 1: </strong>
                לחצו על כפתור השיתוף בחלונית התחתונה ליד כתובת האתר.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-800">
                <PlusSquare className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span>
                <strong className="font-bold text-slate-900">שלב 2: </strong>
                בחרו{' '}
                <strong className="font-bold text-slate-900">
                  &quot;הוספה למסך הבית&quot;
                </strong>{' '}
                ולאחר מכן{' '}
                <strong className="font-bold text-slate-900">
                  &quot;הוספה&quot;
                </strong>
                .
              </span>
            </li>
          </ol>

          {platform === 'ios-other' && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              בספארי הפעולה זמינה ישירות מכפתור השיתוף בתחתית המסך.
            </p>
          )}

          {!isModal && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleDismissAutoBanner}
                className="btn-secondary py-2 px-3.5 text-xs"
              >
                לא עכשיו
              </button>
            </div>
          )}
        </div>
      );
    }

    // 3. Android fallback when native beforeinstallprompt wasn't fired (e.g., Firefox / in-app browser)
    if (platform === 'android') {
      return (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
            שמרו את המערכת במסך הבית של הטלפון לגישה מהירה ב-2 צעדים:
          </p>
          <ol className="space-y-2 text-xs text-slate-700 sm:text-sm">
            <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-800">
                <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span>
                <strong className="font-bold text-slate-900">שלב 1: </strong>
                פתחו את תפריט הדפדפן (⋮) בחלק העליון של המסך.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-800">
                <PlusSquare className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span>
                <strong className="font-bold text-slate-900">שלב 2: </strong>
                בחרו{' '}
                <strong className="font-bold text-slate-900">
                  &quot;הוספה למסך הבית&quot;
                </strong>{' '}
                או{' '}
                <strong className="font-bold text-slate-900">
                  &quot;התקנת אפליקציה&quot;
                </strong>{' '}
                ואשרו.
              </span>
            </li>
          </ol>
          {!isModal && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleDismissAutoBanner}
                className="btn-secondary py-2 px-3.5 text-xs"
              >
                לא עכשיו
              </button>
            </div>
          )}
        </div>
      );
    }

    // 4. Desktop manual instructions fallback
    return (
      <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
        <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
          <Smartphone
            className="mt-0.5 h-5 w-5 shrink-0 text-teal-700"
            aria-hidden="true"
          />
          <p>
            ניתן להתקין את האפליקציה דרך סמל ההתקנה בשורת הכתובת של הדפדפן, או
            לפתוח את המערכת מהטלפון ולהוסיף אותה ישירות למסך הבית.
          </p>
        </div>
      </div>
    );
  };

  // Automatic post-login banner shows only when not installed, not dismissed, and either mobile or installable
  const shouldShowAutoBanner =
    !installed &&
    !dismissed &&
    (Boolean(deferredPrompt) ||
      platform === 'android' ||
      platform === 'ios-safari' ||
      platform === 'ios-other');

  return (
    <>
      {shouldShowAutoBanner && (
        <aside
          dir="rtl"
          aria-label="התקנת האפליקציה במסך הבית"
          className="no-print mb-5 rounded-2xl border border-teal-200 bg-white p-4 text-right shadow-sm ring-1 ring-teal-500/10"
        >
          <div className="flex items-start gap-3">
            <img
              src={schoolLogo}
              alt="סמל המגמה לחקלאות ימית מבואות ים"
              className="h-12 w-12 shrink-0 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm object-contain"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    הוספת האפליקציה למסך הבית
                  </h2>
                  <p className="text-xs font-medium text-teal-700">
                    מערכת ניהול אקווריומים • מבואות ים
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDismissAutoBanner}
                  aria-label="סגירת הצעת התקנה"
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {renderInstallBody(false)}
            </div>
          </div>
        </aside>
      )}

      {/* Manual install modal triggered from navigation menu/header */}
      <Modal
        isOpen={manualOpen && !installed}
        onClose={() => onManualClose?.()}
        title="התקנת האפליקציה במסך הבית"
        subtitle="מערכת ניהול אקווריומים • המגמה לחקלאות ימית, מבואות ים"
        footer={
          <button
            type="button"
            onClick={() => onManualClose?.()}
            className="btn-secondary"
          >
            סגירה
          </button>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl border border-teal-100 bg-teal-50/50 p-3">
            <img
              src={schoolLogo}
              alt="סמל המגמה לחקלאות ימית מבואות ים"
              className="h-14 w-14 shrink-0 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm object-contain"
            />
            <div>
              <div className="text-sm font-extrabold text-slate-900">
                אקווריומים • מבואות ים
              </div>
              <div className="text-xs text-teal-800">
                גישה ישירה ומהירה ממסך הבית
              </div>
            </div>
          </div>
          {renderInstallBody(true)}
        </div>
      </Modal>
    </>
  );
}
