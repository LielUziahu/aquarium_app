import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  MessageCircle,
  Send,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { createIssueReport } from '../../services';
import type { Aquarium } from '../../types/models';
import { compressIssuePhoto } from '../../utils/imageCompress';
import { buildIssueWhatsAppUrl } from '../../utils/whatsappShare';
import { buildAquariumQrUrl } from './deepLink';
import { ErrorAlert } from './ErrorAlert';
import { Modal } from './Modal';
import { PhotoLightboxModal } from './PhotoLightboxModal';
import { useToast } from './ToastContext';

interface ReportIssueModalProps {
  isOpen: boolean;
  onClose: () => void;
  aquarium: Aquarium | null;
}

export function ReportIssueModal({
  isOpen,
  onClose,
  aquarium,
}: ReportIssueModalProps) {
  const { userProfile, systemSettings } = useAuth();
  const { showToast } = useToast();

  const [selectedPresets, setSelectedPresets] = useState<string[]>([]);
  const [freeText, setFreeText] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedIssue, setSubmittedIssue] = useState<{
    description: string;
    queuedOffline: boolean;
  } | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedPresets([]);
    setFreeText('');
    setPhotoDataUrl(null);
    setPhotoError(null);
    setSubmitError(null);
    setSubmittedIssue(null);
    setLightboxOpen(false);
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
    }
  }, [isOpen, aquarium?.id]);

  const togglePreset = (preset: string) => {
    setSelectedPresets((prev) =>
      prev.includes(preset)
        ? prev.filter((item) => item !== preset)
        : [...prev, preset]
    );
    if (submitError) setSubmitError(null);
  };

  const composedDescription = useMemo(() => {
    const parts = [...selectedPresets];
    const trimmed = freeText.trim();
    if (trimmed) parts.push(trimmed);
    return parts.join(' • ');
  }, [selectedPresets, freeText]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setCompressingPhoto(true);
    try {
      const compressed = await compressIssuePhoto(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'לא ניתן לעבד את התמונה שנבחרה. נסו שוב.'
      );
      setPhotoDataUrl(null);
    } finally {
      setCompressingPhoto(false);
      if (photoInputRef.current) {
        photoInputRef.current.value = '';
      }
    }
  };

  const handleRemovePhoto = () => {
    setPhotoDataUrl(null);
    setPhotoError(null);
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!aquarium || !userProfile || submitting || compressingPhoto) return;
    setSubmitError(null);

    if (!composedDescription.trim()) {
      setSubmitError('יש לכתוב מה הבעיה או לבחור תקלה מהרשימה.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createIssueReport(
        {
          aquarium_id: aquarium.id,
          description: composedDescription,
          photo_data_url: photoDataUrl,
        },
        userProfile,
        aquarium
      );
      setSubmittedIssue({
        description: composedDescription,
        queuedOffline: Boolean(created.queuedOffline),
      });
      if (created.queuedOffline) {
        showToast(
          'אין קליטה — דיווח התקלה נשמר במכשיר ויסתנכרן אוטומטית עם חזרת החיבור',
          'warning'
        );
      } else {
        showToast(
          'דיווח התקלה נשלח בהצלחה! הודעה תישלח למורים ולמנהלי המערכת.',
          'warning'
        );
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'שגיאה בשליחת דיווח התקלה. נסו שוב.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const subtitle = aquarium
    ? `${aquarium.code_or_name}${aquarium.location?.trim() ? ` • ${aquarium.location}` : ''}`
    : undefined;

  const whatsappUrl = useMemo(() => {
    if (!aquarium || !submittedIssue) return '';
    return buildIssueWhatsAppUrl({
      aquariumName: aquarium.code_or_name,
      location: aquarium.location,
      description: submittedIssue.description,
      reportedByName: userProfile?.display_name,
      aquariumUrl: buildAquariumQrUrl(aquarium.id),
    });
  }, [aquarium, submittedIssue, userProfile?.display_name]);

  return (
    <>
      <Modal
        isOpen={isOpen && Boolean(aquarium)}
        onClose={() => !submitting && onClose()}
        title={submittedIssue ? 'דיווח התקלה נשלח' : 'דיווח תקלה'}
        subtitle={subtitle}
        maxWidthClass="max-w-lg"
        footer={
          submittedIssue ? (
            <>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>שיתוף ב-WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary"
              >
                סגירה
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="btn-secondary"
              >
                ביטול
              </button>
              <button
                type="submit"
                form="report-issue-modal-form"
                disabled={
                  submitting || compressingPhoto || !composedDescription.trim()
                }
                className="btn-danger px-5"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>
                  {submitting ? 'שולח דיווח תקלה...' : 'שליחת דיווח תקלה'}
                </span>
              </button>
            </>
          )
        }
      >
        {submittedIssue ? (
          <div className="space-y-4 text-right">
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <div className="space-y-1 text-sm leading-relaxed">
                <p className="font-extrabold">
                  {submittedIssue.queuedOffline
                    ? 'דיווח התקלה נשמר במכשיר ויסתנכרן עם חזרת החיבור.'
                    : 'דיווח התקלה נשלח בהצלחה למורים ולמנהלי המערכת!'}
                </p>
                <p className="text-xs text-emerald-900">
                  <span className="font-bold">פירוט שדווח: </span>
                  {submittedIssue.description}
                </p>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              במקרה דחוף ניתן לשתף את פרטי התקלה מיד בקבוצת ה-WhatsApp של
              המגמה או המורים בלחיצה על הכפתור למטה.
            </p>
          </div>
        ) : (
        <form
          id="report-issue-modal-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 text-right"
        >
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs leading-relaxed text-rose-950">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <span>
              הדיווח נשלח לצוות ההוראה ומנהלי המערכת ומוצג מיד בלוח המעקב היומי,
              גם ללא קשר לביצוע ההאכלה.
            </span>
          </div>

          {submitError && (
            <ErrorAlert
              title="שגיאה בשליחת הדיווח"
              message={submitError}
              onRetry={() => void handleSubmit()}
              retryLabel="נסה שוב"
            />
          )}

          {/* Quick Malfunction Preset Chips */}
          {systemSettings.malfunction_presets.length > 0 && (
            <div>
              <span className="label-field text-xs">
                בחירה מהירה של תקלות נפוצות (אופציונלי)
              </span>
              <div className="flex flex-wrap gap-2">
                {systemSettings.malfunction_presets.map((preset) => {
                  const active = selectedPresets.includes(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => togglePreset(preset)}
                      aria-pressed={active}
                      disabled={submitting}
                      className={`rounded-xl border-2 px-3 py-2 text-xs font-bold transition ${
                        active
                          ? 'border-rose-600 bg-rose-600 text-white shadow-sm'
                          : 'border-rose-200 bg-rose-50/60 text-rose-900 hover:border-rose-400 hover:bg-rose-100/70'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Prominent Free-Text Description */}
          <div>
            <label htmlFor="report-issue-description" className="label-field">
              פירוט התקלה — כתבו מה הבעיה{' '}
              {selectedPresets.length === 0 && (
                <span className="text-rose-600">*</span>
              )}
            </label>
            <textarea
              id="report-issue-description"
              rows={3}
              required={selectedPresets.length === 0}
              value={freeText}
              onChange={(e) => {
                setFreeText(e.target.value);
                if (submitError) setSubmitError(null);
              }}
              placeholder="תארו מה הבעיה באקווריום (לדוגמה: צינור האוויר התנתק, נזילה קלה, טמפרטורה חריגה)..."
              disabled={submitting}
              className="input-field resize-y"
            />
          </div>

          {/* Optional Photo Attachment */}
          <div className="space-y-2">
            <span className="label-field text-xs">צילום תקלה (אופציונלי)</span>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhotoChange(e)}
              className="hidden"
              aria-label="צילום או העלאת תמונת תקלה"
            />

            {!photoDataUrl ? (
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={submitting || compressingPhoto}
                className="btn-secondary w-full border-dashed border-rose-300 bg-rose-50/30 py-2.5 text-xs text-rose-900 hover:bg-rose-50"
              >
                <Camera className="h-4 w-4 text-rose-600" aria-hidden="true" />
                <span>
                  {compressingPhoto
                    ? 'מעבד ודוחס צילום...'
                    : 'הוספת צילום תקלה (אופציונלי)'}
                </span>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-2.5">
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="flex items-center gap-3 text-right"
                >
                  <img
                    src={photoDataUrl}
                    alt="תצוגה מקדימה של צילום התקלה"
                    className="h-14 w-14 rounded-xl object-cover shadow-sm"
                  />
                  <div className="text-xs">
                    <div className="font-bold text-slate-800">
                      הצילום מוכן לשליחה
                    </div>
                    <div className="text-teal-700 underline">לחצו להגדלה</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  הסרת צילום
                </button>
              </div>
            )}

            {photoError && (
              <p role="alert" className="text-xs font-bold text-rose-700">
                {photoError}
              </p>
            )}
          </div>
        </form>
        )}
      </Modal>

      <PhotoLightboxModal
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        photoUrl={photoDataUrl}
        title="תצוגה מקדימה של צילום התקלה"
      />
    </>
  );
}
