import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Flame, Thermometer } from 'lucide-react';
import type { Aquarium } from '../../types/models';
import {
  evaluateTemperatureRange,
  formatTempRangeLabel,
} from '../../utils/tempRange';
import { Modal } from './Modal';

interface TempCheckPromptModalProps {
  aquarium: Aquarium | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (temperatureC: number) => Promise<void> | void;
}

export function TempCheckPromptModal({
  aquarium,
  submitting,
  onClose,
  onConfirm,
}: TempCheckPromptModalProps) {
  const [tempInput, setTempInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (aquarium) {
      setTempInput('');
      setError(null);
    }
  }, [aquarium]);

  const parsedTemp = useMemo(() => {
    const trimmed = tempInput.trim().replace(',', '.');
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return null;
    return Math.round(num * 10) / 10;
  }, [tempInput]);

  const isValidTemp =
    parsedTemp !== null && parsedTemp >= -10 && parsedTemp <= 60;

  const rangeLabel = useMemo(
    () =>
      aquarium
        ? formatTempRangeLabel(aquarium.temp_min_c, aquarium.temp_max_c)
        : null,
    [aquarium]
  );

  const tempEval = useMemo(() => {
    if (!aquarium || !isValidTemp || parsedTemp === null) return null;
    return evaluateTemperatureRange(parsedTemp, aquarium);
  }, [aquarium, isValidTemp, parsedTemp]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidTemp || parsedTemp === null) {
      setError('נא להזין טמפרטורה תקינה במעלות צלזיוס (בין 10- ל-60).');
      return;
    }
    setError(null);
    await onConfirm(parsedTemp);
  };

  return (
    <Modal
      isOpen={Boolean(aquarium)}
      onClose={submitting ? () => {} : onClose}
      title="נדרשת בדיקת טמפרטורה לפני אישור"
      maxWidthClass="max-w-md"
    >
      {aquarium && (
        <form onSubmit={handleSubmit} className="space-y-4 text-right" dir="rtl">
          <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3.5 text-sm text-rose-950">
            <div className="flex items-start gap-2.5">
              <Thermometer
                className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
                aria-hidden="true"
              />
              <div>
                <p className="font-extrabold">
                  האקווריום &quot;{aquarium.code_or_name}&quot; דורש בדיקת טמפרטורה
                </p>
                <p className="mt-1 text-xs text-rose-800">
                  לא ניתן לאשר {aquarium.action_type || 'האכלה'} ללא הזנת טמפרטורת המים הנוכחית.
                  {rangeLabel ? (
                    <>
                      {' '}
                      טווח רצוי:{' '}
                      <strong dir="ltr" className="inline-block">
                        {rangeLabel}
                      </strong>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="modal-temp-check-input"
              className="block text-sm font-bold text-slate-800"
            >
              נא למלא את הטמפרטורה במיכל (°C) <span className="text-rose-600">*</span>
            </label>
            <input
              id="modal-temp-check-input"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="-10"
              max="60"
              required
              autoFocus
              dir="ltr"
              value={tempInput}
              onChange={(e) => {
                setTempInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="לדוגמה: 24.5"
              disabled={submitting}
              className="input-field text-left text-base font-bold"
            />
          </div>

          {tempEval && tempEval.outOfRange && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-100/80 p-3 text-xs font-bold text-rose-900">
              <Flame className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>
                שימו לב: הטמפרטורה ({parsedTemp}°C) חורגת מהטווח התקין ({rangeLabel}). תישלח התראת חריגה לצוות.
              </span>
            </div>
          )}

          {tempEval && !tempEval.outOfRange && rangeLabel && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>הטמפרטורה ({parsedTemp}°C) בטווח התקין ({rangeLabel}).</span>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-bold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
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
              disabled={submitting || !isValidTemp}
              className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'שומר...' : `אישור ${aquarium.action_type || 'האכלה'}`}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
