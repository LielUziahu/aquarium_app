import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Copy,
  ExternalLink,
  ListChecks,
  Mail,
  Monitor,
  Plus,
  RotateCcw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  DEFAULT_SYSTEM_SETTINGS,
  type SystemSettings,
} from '../../types/models';
import { useAuth } from '../../contexts/AuthContext';
import { isWebPushConfigured } from '../../lib/firebase';
import { updateSystemSettings } from '../../services/settingsService';
import { syncAquariumLeadStudentNames } from '../../services/aquariumsService';
import {
  isValidInstantEmailWebhookUrl,
  sendInstantTestEmail,
} from '../../services/instantEmailService';
import {
  enablePushNotificationsForUser,
  getNotificationPermissionState,
  isIosNonStandalone,
  isPushApiSupported,
} from '../../services/pushNotificationsService';
import { translateFirestoreError } from '../../services/errors';
import { ErrorAlert, useToast } from '../../components/common';

interface AdminSettingsTabProps {
  settings: SystemSettings;
}

interface PresetListEditorProps {
  title: string;
  description: string;
  items: string[];
  placeholder: string;
  minItems?: number;
  maxItems?: number;
  maxItemLength?: number;
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
}

function PresetListEditor({
  title,
  description,
  items,
  placeholder,
  minItems = 0,
  maxItems,
  maxItemLength = 100,
  onAdd,
  onRemove,
}: PresetListEditorProps) {
  const [inputValue, setInputValue] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputValue.trim();
    if (!cleaned) {
      setLocalError('יש להזין ערך לפני ההוספה.');
      return;
    }
    if (cleaned.length > maxItemLength) {
      setLocalError(`הערך ארוך מדי (עד ${maxItemLength} תווים).`);
      return;
    }
    if (maxItems !== undefined && items.length >= maxItems) {
      setLocalError(`ניתן להגדיר עד ${maxItems} ערכים ברשימה זו.`);
      return;
    }
    if (items.some((item) => item.trim() === cleaned)) {
      setLocalError('ערך זה כבר קיים ברשימה.');
      return;
    }
    setLocalError(null);
    onAdd(cleaned);
    setInputValue('');
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{description}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {items.length === 0 ? (
          <p className="text-xs text-slate-400">אין ערכים ברשימה כרגע.</p>
        ) : (
          items.map((item) => {
            const canRemove = items.length > minItems;
            return (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-semibold text-slate-800 shadow-sm"
              >
                <span>{item}</span>
                {canRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(item)}
                    aria-label={`הסרת ${item}`}
                    className="rounded-full p-0.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </span>
            );
          })
        )}
      </div>

      <form onSubmit={handleAdd} className="flex items-center gap-2">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            if (localError) setLocalError(null);
          }}
          placeholder={placeholder}
          className="input-field py-2 text-xs"
        />
        <button
          type="submit"
          className="btn-secondary shrink-0 px-3 py-2 text-xs"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          הוספה
        </button>
      </form>

      {localError && (
        <p className="text-xs font-semibold text-rose-700">{localError}</p>
      )}
      {minItems > 0 && items.length <= minItems && (
        <p className="text-[11px] text-slate-500">
          נדרש להשאיר לפחות ערך אחד ברשימה זו.
        </p>
      )}
    </div>
  );
}

interface PolicyToggleRowProps {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function PolicyToggleRow({
  id,
  title,
  description,
  checked,
  onChange,
}: PolicyToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 transition hover:border-teal-200">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <p className="text-sm font-bold text-slate-900">{title}</p>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed">{description}</p>
      </label>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 ${
          checked ? 'bg-teal-600' : 'bg-slate-300'
        }`}
      >
        <span className="sr-only">{title}</span>
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform ${
            checked ? '-translate-x-5' : '-translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

export function AdminSettingsTab({ settings }: AdminSettingsTabProps) {
  const { showToast } = useToast();
  const { userProfile } = useAuth();

  const [studentsViewAll, setStudentsViewAll] = useState(
    settings.students_view_all_aquariums
  );
  const [membersCanEdit, setMembersCanEdit] = useState(
    settings.group_members_can_edit_aquarium
  );
  const [leadCanRemove, setLeadCanRemove] = useState(
    settings.lead_student_can_remove_members
  );
  const [enableReminder1300, setEnableReminder1300] = useState(
    settings.enable_daily_reminder_1300
  );
  const [purposes, setPurposes] = useState<string[]>(settings.purposes);
  const [malfunctionPresets, setMalfunctionPresets] = useState<string[]>(
    settings.malfunction_presets
  );
  const [locations, setLocations] = useState<string[]>(settings.locations);
  const [instantEmailWebhookUrl, setInstantEmailWebhookUrl] = useState(
    settings.instant_email_webhook_url ?? ''
  );
  const [enableTvDisplay, setEnableTvDisplay] = useState(
    settings.enable_tv_display !== false
  );

  const [saving, setSaving] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationPermissionState());
  const [enablingPush, setEnablingPush] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const webPushConfigured = isWebPushConfigured();
  const iosNonStandalone = isIosNonStandalone();
  const pushSupported = isPushApiSupported();
  const adminTokenCount = userProfile?.fcmTokens?.length ?? 0;

  useEffect(() => {
    setPushPermission(getNotificationPermissionState());
  }, [adminTokenCount, userProfile?.notificationsEnabled]);

  // Silently keep cached lead_student_name in sync for Smart TV wallboard
  useEffect(() => {
    if (userProfile?.role !== 'admin') return;
    void syncAquariumLeadStudentNames().catch(() => {
      // Non-blocking background sync
    });
  }, [userProfile?.role]);

  // Sync draft when live Firestore settings change
  useEffect(() => {
    setStudentsViewAll(settings.students_view_all_aquariums);
    setMembersCanEdit(settings.group_members_can_edit_aquarium);
    setLeadCanRemove(settings.lead_student_can_remove_members);
    setEnableReminder1300(settings.enable_daily_reminder_1300);
    setPurposes(settings.purposes);
    setMalfunctionPresets(settings.malfunction_presets);
    setLocations(settings.locations);
    setInstantEmailWebhookUrl(settings.instant_email_webhook_url ?? '');
    setEnableTvDisplay(settings.enable_tv_display !== false);
  }, [settings]);

  const hasUnsavedChanges = useMemo(() => {
    return (
      studentsViewAll !== settings.students_view_all_aquariums ||
      membersCanEdit !== settings.group_members_can_edit_aquarium ||
      leadCanRemove !== settings.lead_student_can_remove_members ||
      enableReminder1300 !== settings.enable_daily_reminder_1300 ||
      instantEmailWebhookUrl.trim() !==
        (settings.instant_email_webhook_url ?? '').trim() ||
      enableTvDisplay !== (settings.enable_tv_display !== false) ||
      JSON.stringify(purposes) !== JSON.stringify(settings.purposes) ||
      JSON.stringify(malfunctionPresets) !==
        JSON.stringify(settings.malfunction_presets) ||
      JSON.stringify(locations) !== JSON.stringify(settings.locations)
    );
  }, [
    studentsViewAll,
    membersCanEdit,
    leadCanRemove,
    enableReminder1300,
    instantEmailWebhookUrl,
    enableTvDisplay,
    purposes,
    malfunctionPresets,
    locations,
    settings,
  ]);

  const handleSave = async () => {
    setError(null);
    if (purposes.length === 0) {
      setError('יש להשאיר לפחות ייעוד אקווריום אחד ברשימה.');
      return;
    }

    setSaving(true);
    try {
      await updateSystemSettings({
        students_view_all_aquariums: studentsViewAll,
        group_members_can_edit_aquarium: membersCanEdit,
        lead_student_can_remove_members: leadCanRemove,
        enable_daily_reminder_1300: enableReminder1300,
        purposes,
        action_types:
          settings.action_types.length > 0
            ? settings.action_types
            : DEFAULT_SYSTEM_SETTINGS.action_types,
        malfunction_presets: malfunctionPresets,
        locations,
        instant_email_webhook_url: instantEmailWebhookUrl.trim(),
        enable_tv_display: enableTvDisplay,
      });
      showToast('הגדרות המערכת נשמרו בהצלחה ומוחלות מיידית על כלל המשתמשים', 'success');
    } catch (err) {
      const message = translateFirestoreError(err, 'שגיאה בשמירת הגדרות המערכת.');
      setError(message);
      showToast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestInstantEmail = async () => {
    const recipient = userProfile?.email ?? '';
    setTestingEmail(true);
    try {
      const res = await sendInstantTestEmail(instantEmailWebhookUrl, recipient);
      if (res.ok) {
        showToast(`מייל בדיקה נשלח מיידית אל ${recipient}`, 'success');
      } else {
        setError(
          res.error || 'שליחת מייל הבדיקה נכשלה. בדקו את כתובת השירות וההרשאות.'
        );
        showToast(
          res.error || 'שליחת מייל הבדיקה נכשלה. בדקו את כתובת השירות וההרשאות.',
          'error'
        );
      }
    } catch {
      showToast('שליחת מייל הבדיקה נכשלה. בדקו את החיבור לאינטרנט.', 'error');
    } finally {
      setTestingEmail(false);
    }
  };

  const handleEnableAdminPush = async () => {
    if (!userProfile) return;

    // Invoke Notification.requestPermission() directly inside the click handler (required by iOS Safari)
    let preRequestedPermission: NotificationPermission | undefined;
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'default'
    ) {
      setEnablingPush(true);
      try {
        preRequestedPermission = await window.Notification.requestPermission();
      } catch {
        setEnablingPush(false);
        showToast('לא ניתן היה לבקש הרשאת התראות מהדפדפן. נסו שוב.', 'error');
        return;
      }
    } else {
      setEnablingPush(true);
    }

    try {
      const res = await enablePushNotificationsForUser(
        userProfile,
        preRequestedPermission
      );
      setPushPermission(res.permission);
      if (res.ok) {
        showToast('המכשיר שלך נרשם בהצלחה לקבלת התראות דחיפה!', 'success');
      } else {
        showToast(
          res.error || 'לא ניתן היה להפעיל התראות דחיפה במכשיר זה.',
          res.permission === 'denied' ? 'warning' : 'error'
        );
      }
    } catch {
      showToast('אירעה שגיאה בהפעלת התראות הדחיפה. נסו שוב.', 'error');
    } finally {
      setEnablingPush(false);
    }
  };

  const handleRestoreDefaults = () => {
    setStudentsViewAll(DEFAULT_SYSTEM_SETTINGS.students_view_all_aquariums);
    setMembersCanEdit(DEFAULT_SYSTEM_SETTINGS.group_members_can_edit_aquarium);
    setLeadCanRemove(DEFAULT_SYSTEM_SETTINGS.lead_student_can_remove_members);
    setEnableReminder1300(DEFAULT_SYSTEM_SETTINGS.enable_daily_reminder_1300);
    setPurposes([...DEFAULT_SYSTEM_SETTINGS.purposes]);
    setMalfunctionPresets([...DEFAULT_SYSTEM_SETTINGS.malfunction_presets]);
    setLocations([...DEFAULT_SYSTEM_SETTINGS.locations]);
    setError(null);
  };

  return (
    <div dir="rtl" className="space-y-6 text-right">
      {error && (
        <ErrorAlert
          title="לא ניתן לשמור את ההגדרות"
          message={error}
          onRetry={handleSave}
        />
      )}

      {/* Policy Toggles */}
      <section className="card p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              מדיניות הרשאות וצפייה
            </h2>
            <p className="text-xs text-slate-500">
              שליטה בזמן אמת בכללי הצפייה והעריכה של תלמידים וקבוצות
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <PolicyToggleRow
            id="toggle-students-view-all"
            title="צפיית תלמידים בכל האקווריומים (קריאה בלבד)"
            description="כאשר מופעל, תלמידים יכולים לצפות ברשימת כל האקווריומים במגמה לצפייה בלבד, אך עדיין יכולים לתעד טיפול או תקלה רק באקווריומים שאליהם הם משויכים."
            checked={studentsViewAll}
            onChange={setStudentsViewAll}
          />

          <PolicyToggleRow
            id="toggle-group-members-edit"
            title="אפשר לחברי קבוצה (שאינם אחראים) לערוך פרטי אקווריום"
            description="כאשר מופעל, גם תלמידים בקבוצה שאינם התלמיד האחראי יכולים לעדכן תיאור, תכולה וימי טיפול של האקווריום שלהם."
            checked={membersCanEdit}
            onChange={setMembersCanEdit}
          />

          <PolicyToggleRow
            id="toggle-lead-remove-members"
            title="אפשר לתלמיד אחראי להסיר חברי קבוצה"
            description="כאשר מופעל, התלמיד האחראי על האקווריום רשאי להסיר תלמידים אחרים מהקבוצה. כאשר כבוי, רק מורים ומנהלים יכולים להסיר חברים."
            checked={leadCanRemove}
            onChange={setLeadCanRemove}
          />
        </div>
      </section>

      {/* Daily Reminder Section */}
      <section className="card p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Bell className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              הגדרות תזכורות יומיות
            </h2>
            <p className="text-xs text-slate-500">
              הגדרת מדיניות תזכורת לאקווריומים שמתוכננים להיום וטרם טופלו
            </p>
          </div>
        </div>

        <PolicyToggleRow
          id="toggle-daily-reminder-1300"
          title="הפעל תזכורת יומית בשעה 13:00 לאקווריומים שלא טופלו"
          description="כאשר מופעל, המערכת שולחת באופן אוטומטי מדי יום בשעה 13:00 (שעון ישראל) דוא״ל סיכום למורים ולמנהלים עם רשימת האקווריומים המתוכננים שטרם טופלו והתקלות הפתוחות במגמה."
          checked={enableReminder1300}
          onChange={setEnableReminder1300}
        />
      </section>

      {/* Instant Free Email Delivery (Google Apps Script) */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                שליחת מיילים מיידית (חינמי)
              </h2>
              <p className="text-xs text-slate-500">
                שליחת מייל תוך שניות בפתיחת אקווריום חדש ובדיווח תקלה באמצעות Google Apps Script
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
              isValidInstantEmailWebhookUrl(instantEmailWebhookUrl)
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            {isValidInstantEmailWebhookUrl(instantEmailWebhookUrl)
              ? 'מחובר לשליחה מיידית'
              : 'טרם הוגדר'}
          </span>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="instant-email-webhook-url"
            className="block text-xs font-bold text-slate-700"
          >
            כתובת שירות השליחה המיידית (Web App URL)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="instant-email-webhook-url"
              type="url"
              dir="ltr"
              value={instantEmailWebhookUrl}
              onChange={(e) => setInstantEmailWebhookUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="input-field flex-1 text-left text-xs font-mono"
            />
            <button
              type="button"
              disabled={
                testingEmail ||
                !isValidInstantEmailWebhookUrl(instantEmailWebhookUrl)
              }
              onClick={handleTestInstantEmail}
              className="btn-secondary shrink-0 py-2 text-xs"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {testingEmail ? 'שולח בדיקה...' : 'שליחת מייל בדיקה'}
            </button>
          </div>
          <p className="text-xs text-slate-500">
            לאחר הדבקת הכתובת יש ללחוץ על <strong>שמירת הגדרות</strong> למטה. השליחה המתוזמנת ממשיכה לפעול אוטומטית כגיבוי ללא כפילויות.
          </p>
        </div>
      </section>

      {/* Standalone Smart TV View-Only Display */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Monitor className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                תצוגת מסך טלוויזיה (קריאה בלבד)
              </h2>
              <p className="text-xs text-slate-500">
                קישור ייעודי למסך טלוויזיה חכמה במעבדה — מתעדכן בזמן אמת ללא צורך בהתחברות וללא אפשרויות עריכה
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${
              enableTvDisplay
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-slate-100 text-slate-600'
            }`}
          >
            {enableTvDisplay ? 'פעיל לצפייה' : 'מושבת'}
          </span>
        </div>

        <PolicyToggleRow
          id="enable-tv-display"
          title="הפעלת תצוגת טלוויזיה ציבורית (קריאה בלבד)"
          description="מאפשר פתיחת לוח הסטטוס של האקווריומים הפעילים במסך טלוויזיה חכמה ללא התחברות. אינו חושף פרטי תלמידים, אימיילים או הגדרות מערכת."
          checked={enableTvDisplay}
          onChange={setEnableTvDisplay}
        />

        <div className="space-y-2">
          <label
            htmlFor="smart-tv-url"
            className="block text-xs font-bold text-slate-700"
          >
            קישור ישיר למסך הטלוויזיה
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="smart-tv-url"
              type="text"
              dir="ltr"
              readOnly
              value="https://lieluziahu.github.io/aquarium_app/#/tv"
              onFocus={(e) => e.currentTarget.select()}
              className="input-field flex-1 bg-slate-50 text-left text-xs font-mono text-slate-700"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    'https://lieluziahu.github.io/aquarium_app/#/tv'
                  );
                  showToast('קישור הטלוויזיה הועתק ללוח', 'success');
                } catch {
                  showToast('לא ניתן להעתיק אוטומטית — סמנו והעתיקו מהשדה', 'info');
                }
              }}
              className="btn-secondary shrink-0 py-2 text-xs"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              העתקת קישור
            </button>
            <a
              href="#/tv"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary shrink-0 py-2 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              פתיחה בלשונית חדשה
            </a>
          </div>
          <p className="text-xs text-slate-500">
            לסינון לפי חדר ספציפי ניתן להוסיף בסוף הכתובת <code dir="ltr" className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">?room=מעבדה</code>.
          </p>
        </div>
      </section>

      {/* Web Push Notifications Status & Admin Device Registration */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                התראות דחיפה לטלפונים (Android ו-iOS)
              </h2>
              <p className="text-xs text-slate-500">
                התראות דחיפה ממוקדות לטלפונים על תקלות, חריגות טמפרטורה, שיוך לאקווריום ותזכורות יומיות — במקביל לדוא״ל
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${
              webPushConfigured
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {webPushConfigured
              ? 'מפתח VAPID מוגדר ופעיל'
              : 'ממתין להגדרת מפתח VAPID ב-GitHub Secrets'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-bold text-slate-900">
              סטטוס התראות במכשיר המנהל הנוכחי
            </p>
            {pushPermission === 'granted' ? (
              <p className="inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>המכשיר שלך רשום לקבלת התראות</span>
                {adminTokenCount > 0 && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                    {adminTokenCount === 1
                      ? 'מכשיר פעיל אחד'
                      : `${adminTokenCount} מכשירים פעילים`}
                  </span>
                )}
              </p>
            ) : iosNonStandalone ? (
              <p className="text-xs text-amber-800 leading-relaxed">
                במכשירי iPhone ו-iPad יש להוסיף תחילה את האפליקציה למסך הבית (שיתוף ← הוספה למסך הבית) ולפתוח אותה ממסך הבית כדי להפעיל התראות.
              </p>
            ) : pushPermission === 'denied' ? (
              <p className="text-xs text-rose-700 leading-relaxed">
                ההתראות חסומות כרגע בהגדרות הדפדפן במכשיר זה. יש לאפשר התראות לאתר בהגדרות הדפדפן או המכשיר ולנסות שוב.
              </p>
            ) : !pushSupported ? (
              <p className="text-xs text-slate-500">
                הדפדפן או המכשיר הנוכחי אינם תומכים בהתראות דחיפה.
              </p>
            ) : (
              <p className="text-xs text-slate-600">
                טרם אושרו התראות דחיפה במכשיר זה. לחצו להפעלה ורישום מהיר.
              </p>
            )}
          </div>

          {pushPermission !== 'granted' ? (
            <button
              type="button"
              disabled={enablingPush || !webPushConfigured || !pushSupported || iosNonStandalone}
              onClick={() => void handleEnableAdminPush()}
              className="btn-primary shrink-0 py-2 text-xs"
            >
              <BellRing className="h-4 w-4" aria-hidden="true" />
              {enablingPush ? 'מפעיל התראות...' : 'הפעל התראות במכשיר זה'}
            </button>
          ) : (
            webPushConfigured &&
            adminTokenCount === 0 && (
              <button
                type="button"
                disabled={enablingPush}
                onClick={() => void handleEnableAdminPush()}
                className="btn-secondary shrink-0 py-2 text-xs"
              >
                <BellRing className="h-4 w-4 text-teal-700" aria-hidden="true" />
                {enablingPush ? 'מסנכרן...' : 'סנכרון רישום מכשיר'}
              </button>
            )
          )}
        </div>
      </section>

      {/* Preset Dropdown Lists */}
      <section className="card p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
            <ListChecks className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              ניהול רשימות מוגדרות מראש
            </h2>
            <p className="text-xs text-slate-500">
              אפשרויות הבחירה המוצגות בטופסי יצירת אקווריום ודיווח תקלות מהיר
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <PresetListEditor
            title="מיקומים / חדרים וחממות"
            description="חדרי המגמה, אולמות, חממות וחצרות לבחירה ולסינון במעקב היומי"
            items={locations}
            placeholder="הוספת חדר או חממה..."
            minItems={0}
            maxItems={20}
            maxItemLength={100}
            onAdd={(val) => setLocations((prev) => [...prev, val])}
            onRemove={(val) =>
              setLocations((prev) => prev.filter((item) => item !== val))
            }
          />

          <PresetListEditor
            title="ייעודי אקווריום"
            description="לדוגמה: תצוגה, עבודת גמר, ביוחקר, ניסוי"
            items={purposes}
            placeholder="הוספת ייעוד חדש..."
            minItems={1}
            onAdd={(val) => setPurposes((prev) => [...prev, val])}
            onRemove={(val) => setPurposes((prev) => prev.filter((item) => item !== val))}
          />

          <PresetListEditor
            title="תקלות נפוצות לדיווח מהיר"
            description="כפתורי קיצור המופיעים במסך דיווח תקלה"
            items={malfunctionPresets}
            placeholder="הוספת תקלה נפוצה..."
            minItems={0}
            onAdd={(val) => setMalfunctionPresets((prev) => [...prev, val])}
            onRemove={(val) =>
              setMalfunctionPresets((prev) => prev.filter((item) => item !== val))
            }
          />
        </div>
      </section>

      {/* Save Action Bar */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
        <div className="flex items-center gap-2 text-sm">
          {hasUnsavedChanges ? (
            <>
              <Settings className="h-4 w-4 animate-spin text-amber-600" aria-hidden="true" />
              <span className="font-bold text-amber-800">
                ישנם שינויים שטרם נשמרו
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span className="font-medium text-slate-600">
                כל ההגדרות מעודכנות ושמורות
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={handleRestoreDefaults}
            className="btn-secondary py-2 text-xs"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            שחזור ברירות מחדל
          </button>

          <button
            type="button"
            disabled={saving || !hasUnsavedChanges}
            onClick={handleSave}
            className="btn-primary py-2"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? 'שומר הגדרות...' : 'שמירת הגדרות'}
          </button>
        </div>
      </div>
    </div>
  );
}
