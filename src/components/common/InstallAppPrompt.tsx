import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
} from 'lucide-react';
import schoolLogo from '../../assets/logo_white.jpg';
import { useAuth } from '../../contexts/AuthContext';
import { recordUserPwaInstalled } from '../../services/usersService';
import { Modal } from './Modal';
import { useToast } from './ToastContext';
import {
  getCurrentInstallPlatform,
  getDeferredInstallPrompt,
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
  const { userProfile } = useAuth();
  const [platform, setPlatform] = useState<InstallPlatform>(() =>
    getCurrentInstallPlatform()
  );
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() => getDeferredInstallPrompt());
  const [dismissedThisLoad, setDismissedThisLoad] = useState<boolean>(false);
  const [installing, setInstalling] = useState(false);
  const recordedStandaloneRef = useRef<string | null>(null);

  const isStandalone = platform === 'standalone';

  useEffect(() => {
    const syncState = () => {
      const currentPlatform = getCurrentInstallPlatform();
      setPlatform(currentPlatform);
      setDeferredPrompt(getDeferredInstallPrompt());
    };

    syncState();
    return subscribeInstallPrompt(syncState);
  }, []);

  // Automatically record Home Screen installation in Firestore whenever opened in standalone mode
  useEffect(() => {
    if (!userProfile?.uid || !userProfile.is_active) return;
    if (!isStandalone) return;
    if (recordedStandaloneRef.current === userProfile.uid) return;
    recordedStandaloneRef.current = userProfile.uid;
    void recordUserPwaInstalled(userProfile.uid);
  }, [userProfile?.uid, userProfile?.is_active, isStandalone]);

  const handleNativeInstall = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const outcome = await triggerNativeInstall();
      if (outcome === 'accepted') {
        if (userProfile?.uid && userProfile.is_active) {
          void recordUserPwaInstalled(userProfile.uid);
        }
        setDismissedThisLoad(true);
        onManualClose?.();
        showToast('האפליקציה נוספה למסך הבית בהצלחה!', 'success');
      } else if (outcome === 'dismissed') {
        setDismissedThisLoad(true);
        onManualClose?.();
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleDismissForThisVisit = () => {
    setDismissedThisLoad(true);
    onManualClose?.();
  };

  const renderInstallBody = () => {
    // 1. Native Android / Chromium 1-tap install prompt
    if (deferredPrompt) {
      return (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
            כדי להשתמש במערכת בנוחות ולקבל התראות לטלפון, יש לשמור את האפליקציה
            במסך הבית של המכשיר.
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
                , ופתחו את האפליקציה מהאייקון במסך הבית.
              </span>
            </li>
          </ol>

          {platform === 'ios-other' && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              בספארי הפעולה זמינה ישירות מכפתור השיתוף בתחתית המסך.
            </p>
          )}
        </div>
      );
    }

    // 3. Android fallback when native beforeinstallprompt wasn't fired (e.g., Firefox / in-app browser)
    if (platform === 'android') {
      return (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
            כדי להשתמש במערכת בנוחות ולקבל התראות לטלפון, יש לשמור את האפליקציה
            במסך הבית ב-2 צעדים:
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

  // Show popup on EVERY app load when NOT running from Home Screen (standalone) on mobile or installable browsers
  const shouldAutoPopup =
    !isStandalone &&
    !dismissedThisLoad &&
    (Boolean(deferredPrompt) ||
      platform === 'android' ||
      platform === 'ios-safari' ||
      platform === 'ios-other');

  const isModalOpen = (manualOpen && !isStandalone) || shouldAutoPopup;

  return (
    <Modal
      isOpen={isModalOpen}
      onClose={handleDismissForThisVisit}
      title="יש להוסיף את האפליקציה למסך הבית"
      subtitle="מערכת ניהול אקווריומים • המגמה לחקלאות ימית, מבואות ים"
      footer={
        <button
          type="button"
          onClick={handleDismissForThisVisit}
          className="btn-secondary"
        >
          {manualOpen ? 'סגירה' : 'הבנתי, אמשיך בינתיים'}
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
              גישה מהירה ממסך הבית וקבלת התראות לטלפון
            </div>
          </div>
        </div>
        {renderInstallBody()}
      </div>
    </Modal>
  );
}
