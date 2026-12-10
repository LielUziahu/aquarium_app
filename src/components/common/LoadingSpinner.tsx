import React from 'react';
import logoWhite from '../../assets/logo_white.jpg';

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
      className={`flex flex-col items-center justify-center gap-3.5 text-center ${
        fullPage ? 'min-h-[60vh] py-16' : 'py-10'
      }`}
    >
      <div
        className={`relative flex items-center justify-center ${
          fullPage ? 'h-20 w-20' : 'h-16 w-16'
        }`}
      >
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-spin rounded-full border-4 border-teal-100 border-t-teal-600"
        />
        <div className="flex h-[calc(100%-12px)] w-[calc(100%-12px)] items-center justify-center overflow-hidden rounded-full bg-white p-1 shadow-sm">
          <img
            src={logoWhite}
            alt="לוגו מבואות ים"
            className="h-full w-full rounded-full object-contain"
          />
        </div>
      </div>
      <p className="text-sm font-medium text-slate-600">{label}</p>
    </div>
  );
}
