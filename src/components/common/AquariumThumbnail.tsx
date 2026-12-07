import React from 'react';
import { Fish } from 'lucide-react';

interface AquariumThumbnailProps {
  photoUrl?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; icon: string }> = {
  sm: { box: 'h-12 w-12 rounded-xl', icon: 'h-5 w-5' },
  md: { box: 'h-16 w-16 rounded-xl', icon: 'h-6 w-6' },
  lg: { box: 'h-20 w-20 sm:h-24 sm:w-24 rounded-2xl', icon: 'h-8 w-8' },
};

export function AquariumThumbnail({
  photoUrl,
  name,
  size = 'md',
  onClick,
  className = '',
}: AquariumThumbnailProps) {
  const styles = SIZE_CLASSES[size];

  if (!photoUrl) {
    return (
      <div
        aria-hidden="true"
        className={`flex aspect-square shrink-0 items-center justify-center border border-teal-200/80 bg-gradient-to-br from-teal-50 to-cyan-100 text-teal-700 ${styles.box} ${className}`}
      >
        <Fish className={styles.icon} aria-hidden="true" />
      </div>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`הגדלת תמונת ${name}`}
        title="לחצו להגדלת התמונה"
        className={`group relative aspect-square shrink-0 overflow-hidden border border-slate-200 bg-white shadow-sm transition hover:ring-2 hover:ring-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500 ${styles.box} ${className}`}
      >
        <img
          src={photoUrl}
          alt={`תמונת האקווריום ${name}`}
          className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
        />
      </button>
    );
  }

  return (
    <div
      className={`aspect-square shrink-0 overflow-hidden border border-slate-200 bg-white shadow-sm ${styles.box} ${className}`}
    >
      <img
        src={photoUrl}
        alt={`תמונת האקווריום ${name}`}
        className="h-full w-full object-cover"
      />
    </div>
  );
}
