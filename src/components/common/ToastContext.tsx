import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastContextValue {
  showToast: (
    message: string,
    variant?: ToastVariant,
    options?: { durationMs?: number; actionLabel?: string; onAction?: () => void }
  ) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; icon: React.ReactNode }
> = {
  success: {
    container: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    icon: <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />,
  },
  error: {
    container: 'border-rose-200 bg-rose-50 text-rose-950',
    icon: <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />,
  },
  warning: {
    container: 'border-amber-200 bg-amber-50 text-amber-950',
    icon: <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />,
  },
  info: {
    container: 'border-teal-200 bg-teal-50 text-teal-950',
    icon: <Info className="h-5 w-5 shrink-0 text-teal-600" aria-hidden="true" />,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      variant: ToastVariant = 'success',
      options?: { durationMs?: number; actionLabel?: string; onAction?: () => void }
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const item: ToastItem = {
        id,
        message,
        variant,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      };
      setToasts((prev) => [...prev.slice(-3), item]);
      const duration = options?.durationMs ?? (variant === 'error' ? 6000 : 4000);
      if (duration > 0) {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, duration);
      }
    },
    []
  );

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div
        dir="rtl"
        aria-live="polite"
        aria-atomic="true"
        className="no-print pointer-events-none fixed bottom-20 left-4 right-4 z-50 flex flex-col items-stretch gap-2.5 sm:bottom-6 sm:left-6 sm:right-auto sm:w-96"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-3.5 text-right shadow-lg backdrop-blur-sm transition-all ${style.container}`}
            >
              <div className="mt-0.5">{style.icon}</div>
              <div className="min-w-0 flex-1 text-sm font-medium leading-relaxed">
                <p>{toast.message}</p>
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onAction?.();
                      dismissToast(toast.id);
                    }}
                    className="mt-2 inline-flex items-center rounded-lg bg-white/80 px-2.5 py-1 text-xs font-bold text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 hover:bg-white"
                  >
                    {toast.actionLabel}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="סגירת הודעה"
                className="rounded-lg p-1 text-slate-500 transition hover:bg-black/5 hover:text-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('שגיאה פנימית: חסר רכיב הודעות במערכת');
  }
  return ctx;
}
