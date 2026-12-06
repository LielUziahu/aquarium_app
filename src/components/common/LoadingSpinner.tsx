import React from 'react';
import { Waves } from 'lucide-react';

interface LoadingSpinnerProps {
  label?: string;
  fullPage?: boolean;
}

export function LoadingSpinner({
  label = 'טוען נתונים...',
  fullPage = false,
}: LoadingSpinnerProps) {
  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 text-center ${
        fullPage ? 'min-h-[60vh] py-16' : 'py-10'
      }`}
    >
      <div className="relative flex h-12 w-12 items-center justify-center">
        <span className="absolute inset-0 animate-spin rounded-full border-4 border-teal-100 border-t-teal-600" />
        <Waves className="h-5 w-5 text-teal-700" aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-slate-600">{label}</p>
    </div>
  );
}
