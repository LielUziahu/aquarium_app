import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Share,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  enablePushNotificationsForUser,
  getNotificationPermissionState,
  isIosNonStandalone,
  isPushApiSupported,
  markCooldownPromptDismissed,
  PUSH_DENIED_DISMISSED_KEY,
  PUSH_IOS_HINT_DISMISSED_KEY,
  PUSH_PROMPT_DISMISSED_KEY,
  shouldShowCooldownPrompt,
  syncPushTokenIfGranted,
} from '../../services';
import { Modal } from './Modal';
import { useToast } from './ToastContext';

type PromptMode = 'default' | 'denied' | 'ios-hint' | null;

export function PushNotificationPrompt() {
  const { userProfile, isDeactivated, needsProfileCompletion } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<PromptMode>(null);
  const [requesting, setRequesting] = useState(false);
  const syncedUidRef = useRef<string | null>(null);
  const evaluatedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userProfile || !userProfile.is_active || isDeactivated || needsProfileCompletion) {
      setMode(null);
      syncedUidRef.current = null;
      evaluatedUidRef.current = null;
      return;
    }

    const permission = getNotificationPermissionState();

    // Case D: Permission already granted — silently sync/refresh device token in Firestore
    if (permission === 'granted' && !isIosNonStandalone()) {
      setMode(null);
      if (syncedUidRef.current !== userProfile.uid) {
        syncedUidRef.current = userProfile.uid;
        void syncPushTokenIfGranted(userProfile);
      }
      return;
    }

    // Evaluate modal prompt once per authenticated session
    if (evaluatedUidRef.current === userProfile.uid) {
      return;
    }
    evaluatedUidRef.current = userProfile.uid;

    const timer = window.setTimeout(() => {
      // Case A: iOS/iPadOS running in regular browser tab (not standalone Home Screen)
      if (isIosNonStandalone()) {
        if (shouldShowCooldownPrompt(PUSH_IOS_HINT_DISMISSED_KEY)) {
          setMode('ios-hint');
        }
        return;
      }

      if (!isPushApiSupported()) {
        return;
      }

      const currentPermission = getNotificationPermissionState();

      // Case B: Default (pending) — prompt user to allow notifications
      if (currentPermission === 'default') {
        if (shouldShowCooldownPrompt(PUSH_PROMPT_DISMISSED_KEY)) {
          setMode('default');
        }
        return;
      }

      // Case C: Denied — inform user with recovery instructions (re-checked every 24h)
      if (currentPermission === 'denied') {
        if (shouldShowCooldownPrompt(PUSH_DENIED_DISMISSED_KEY)) {
          setMode('denied');
        }
      }
    }, 600);

    return () => {
      window.clearTimeout(timer);
    };
  }, [userProfile, isDeactivated, needsProfileCompletion]);

  const handleDismiss = () => {
    if (requesting) return;
    if (mode === 'default') {
      markCooldownPromptDismissed(PUSH_PROMPT_DISMISSED_KEY);
    } else if (mode === 'denied') {
      markCooldownPromptDismissed(PUSH_DENIED_DISMISSED_KEY);
    } else if (mode === 'ios-hint') {
      markCooldownPromptDismissed(PUSH_IOS_HINT_DISMISSED_KEY);
    }
    setMode(null);
  };

  const handleAllowNotifications = () => {
    if (!userProfile || requesting) return;

    // MUST invoke Notification.requestPermission() synchronously inside onClick
    // before any await to satisfy iOS Safari's strict user-gesture requirement.
    const permissionPromise =
      typeof window !== 'undefined' && 'Notification' in window
        ? window.Notification.requestPermission()
        : Promise.resolve('denied' as NotificationPermission);

    setRequesting(true);
    void permissionPromise
      .then((perm) => enablePushNotificationsForUser(userProfile, perm))
      .then((result) => {
        if (result.ok) {
          syncedUidRef.current = userProfile.uid;
          setMode(null);
          showToast('ההתראות הופעלו בהצלחה במכשיר זה!', 'success');
        } else if (result.permission === 'denied') {
          setMode('denied');
          showToast(
            result.error ||
              'ההתראות נחסמו בדפדפן. ניתן לאפשר אותן דרך הגדרות הדפדפן או המכשיר.',
            'warning'
          );
        } else {
          setMode(null);
          showToast(
            result.error || 'לא ניתן היה להפעיל התראות כרגע. נסו שוב.',
            'warning'
          );
        }
      })
      .catch(() => {
        showToast('שגיאה בהפעלת ההתראות. נסו שוב מאוחר יותר.', 'error');
      })
      .finally(() => {
        setRequesting(false);
      });
  };

  if (!mode || !userProfile) {
    return null;
  }

  if (mode === 'ios-hint') {
    return (
      <Modal
        isOpen
        onClose={handleDismiss}
        title="הפעלת התראות באייפון ובאייפד"
        subtitle="המגמה לחקלאות ימית • מבואות ים"
        maxWidthClass="max-w-md"
        footer={
          <button
            type="button"
            onClick={handleDismiss}
            className="btn-primary w-full py-2.5"
          >
            הבנתי, אמשיך לאפליקציה
          </button>
        }
      >
        <div className="space-y-4 text-right text-sm text-slate-700">
          <div className="flex items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 text-teal-950">
            <Smartphone
              className="mt-0.5 h-5 w-5 shrink-0 text-teal-700"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              כדי לקבל עדכונים בזמן אמת על משימות והתראות במתקן במכשירי אייפון
              ואייפד, יש להוסיף קודם את האפליקציה למסך הבית ולפתוח אותה משם.
            </p>
          </div>

          <ol className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-800">
            <li className="flex items-start gap-2">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[11px] font-extrabold text-white">
                1
              </span>
              <span>
                לחצו על כפתור ה<strong>שיתוף</strong>{' '}
                <Share
                  className="mx-0.5 inline h-3.5 w-3.5 text-teal-700"
                  aria-hidden="true"
                />{' '}
                בתחתית דפדפן ספארי.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[11px] font-extrabold text-white">
                2
              </span>
              <span>
                גללו מטה ובחרו <strong>הוספה למסך הבית</strong> ולחצו{' '}
                <strong>הוספה</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[11px] font-extrabold text-white">
                3
              </span>
              <span>
                פתחו את האפליקציה מהאייקון במסך הבית ואשרו קבלת התראות.
              </span>
            </li>
          </ol>
        </div>
      </Modal>
    );
  }

  if (mode === 'denied') {
    return (
      <Modal
        isOpen
        onClose={handleDismiss}
        title="ההתראות חסומות בדפדפן"
        subtitle="כיצד להפעיל מחדש התראות במכשיר"
        maxWidthClass="max-w-md"
        footer={
          <button
            type="button"
            onClick={handleDismiss}
            className="btn-secondary w-full py-2.5"
          >
            הבנתי, סגירה
          </button>
        }
      >
        <div className="space-y-4 text-right text-sm text-slate-700">
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 p-3.5 text-rose-950">
            <BellOff
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              ההתראות עבור אתר זה חסומות כרגע במכשיר שלך, ולכן לא יתקבלו עדכונים
              מיידיים על משימות, תקלות וחריגות טמפרטורה.
            </p>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-800">
            <div className="flex items-center gap-1.5 font-extrabold text-slate-900">
              <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <span>הפעלה מחדש של ההתראות:</span>
            </div>
            <p>
              <strong>באנדרואיד (כרום):</strong> לחצו על סמל המנעול / ההגדרות
              בשורת הכתובת ← <strong>הרשאות</strong> ←{' '}
              <strong>התראות</strong> ← בחרו <strong>אישור</strong> ורעננו את
              הדף.
            </p>
            <p>
              <strong>באייפון / אייפד:</strong> פתחו את{' '}
              <strong>הגדרות המכשיר</strong> ← <strong>התראות</strong> ← בחרו
              באפליקציית <strong>אקווריומים</strong> ← הפעילו{' '}
              <strong>אפשר התראות</strong>.
            </p>
            <p className="text-[11px] text-slate-500">
              הגדרות המכשיר / הדפדפן ← התראות ← אפשור התראות לאתר.
            </p>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen
      onClose={handleDismiss}
      title="הפעלת התראות בזמן אמת"
      subtitle="המגמה לחקלאות ימית • מבואות ים"
      maxWidthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={handleDismiss}
            disabled={requesting}
            className="btn-secondary"
          >
            אולי אחר כך
          </button>
          <button
            type="button"
            onClick={handleAllowNotifications}
            disabled={requesting}
            className="btn-primary px-5"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span>{requesting ? 'מפעיל התראות...' : 'אפשר התראות'}</span>
          </button>
        </>
      }
    >
      <div className="space-y-4 text-right text-sm text-slate-700">
        <div className="flex items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-4 text-teal-950">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
            <Bell className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="font-bold leading-relaxed">
            כדי לקבל עדכונים בזמן אמת על משימות והתראות במתקן, יש לאשר קבלת
            התראות
          </p>
        </div>

        <ul className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
          <li className="flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>תזכורות האכלה וניקוי לאקווריומים המשויכים אליכם</span>
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>התראות מיידיות על תקלות וחריגות טמפרטורה דחופות</span>
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>עדכונים על שיוך למשימות או אקווריומים חדשים</span>
          </li>
        </ul>
      </div>
    </Modal>
  );
}
