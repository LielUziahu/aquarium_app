import React, { useEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useToast } from './ToastContext';

export function OfflineBanner() {
  const { showToast } = useToast();
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const wasOfflineRef = useRef<boolean>(isOffline);

  useEffect(() => {
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setIsOffline(true);
    };

    const handleOnline = () => {
      setIsOffline(false);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        showToast('החיבור לאינטרנט חזר — הנתונים מסתנכרנים אוטומטית', 'success');
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [showToast]);

  if (!isOffline) return null;

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="assertive"
      className="no-print sticky top-[65px] z-30 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-right text-amber-950 shadow-sm"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2.5 text-xs font-bold sm:text-sm">
        <WifiOff className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <span>
          אין קליטה — התיעוד יישמר ויסתנכרן אוטומטית עם חזרת החיבור
        </span>
      </div>
    </div>
  );
}
