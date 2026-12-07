import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  Keyboard,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { extractAquariumIdFromQr } from '../../utils/qrParse';
import { Modal } from './Modal';
import { useToast } from './ToastContext';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (aquariumId: string) => void;
}

export function QrScannerModal({
  isOpen,
  onClose,
  onDetected,
}: QrScannerModalProps) {
  const { showToast } = useToast();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDecodeAtRef = useRef<number>(0);
  const handledMatchRef = useRef<boolean>(false);

  const [cameraState, setCameraState] = useState<
    'starting' | 'active' | 'error'
  >('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanHint, setScanHint] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const [manualInput, setManualInput] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    stopCamera();
    onClose();
  }, [stopCamera, onClose]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;
    handledMatchRef.current = false;
    setCameraState('starting');
    setCameraError(null);
    setScanHint(null);
    setManualError(null);

    const startCamera = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setCameraState('error');
          setCameraError(
            'הדפדפן או המכשיר אינם תומכים בסריקת מצלמה ישירה. ניתן להזין את מזהה האקווריום או הקישור ידנית למטה.'
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play();

        if (cancelled) return;
        setCameraState('active');

        const scanLoop = (timestamp: number) => {
          if (cancelled || handledMatchRef.current) return;

          const currentVideo = videoRef.current;
          const canvas = canvasRef.current;

          if (
            currentVideo &&
            canvas &&
            currentVideo.readyState === currentVideo.HAVE_ENOUGH_DATA &&
            currentVideo.videoWidth > 0 &&
            currentVideo.videoHeight > 0 &&
            timestamp - lastDecodeAtRef.current >= 140
          ) {
            lastDecodeAtRef.current = timestamp;
            const width = currentVideo.videoWidth;
            const height = currentVideo.videoHeight;

            if (canvas.width !== width || canvas.height !== height) {
              canvas.width = width;
              canvas.height = height;
            }

            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(currentVideo, 0, 0, width, height);
              const imageData = ctx.getImageData(0, 0, width, height);
              const decoded = jsQR(imageData.data, width, height, {
                inversionAttempts: 'dontInvert',
              });

              if (decoded?.data) {
                const aquariumId = extractAquariumIdFromQr(decoded.data);
                if (aquariumId) {
                  handledMatchRef.current = true;
                  stopCamera();
                  onClose();
                  showToast('קוד QR זוהה בהצלחה — פותח אקווריום...', 'success');
                  onDetected(aquariumId);
                  return;
                }
                setScanHint(
                  'קוד ה-QR שנסרק אינו תואם לאקווריום במערכת. נסו לסרוק תווית אקווריום.'
                );
              }
            }
          }

          rafRef.current = window.requestAnimationFrame(scanLoop);
        };

        rafRef.current = window.requestAnimationFrame(scanLoop);
      } catch (err) {
        if (cancelled) return;
        setCameraState('error');
        const errName =
          typeof err === 'object' && err !== null && 'name' in err
            ? String((err as { name?: unknown }).name)
            : '';

        if (
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError'
        ) {
          setCameraError(
            'לא ניתנה הרשאת גישה למצלמה. אפשרו גישה למצלמה בהגדרות הדפדפן ונסו שוב, או הזינו מזהה ידנית למטה.'
          );
        } else if (
          errName === 'NotFoundError' ||
          errName === 'DevicesNotFoundError'
        ) {
          setCameraError(
            'לא נמצאה מצלמה פעילה במכשיר זה. ניתן להזין מזהה אקווריום או קישור ידנית למטה.'
          );
        } else {
          setCameraError(
            'לא ניתן להפעיל את המצלמה כרגע. ודאו שאין יישום אחר שמשתמש בה, או הזינו מזהה ידנית למטה.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, retryToken, stopCamera, onClose, onDetected, showToast]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const aquariumId = extractAquariumIdFromQr(manualInput);
    if (!aquariumId) {
      setManualError('המזהה או הקישור שהוזנו אינם תקינים. נסו שוב.');
      return;
    }

    stopCamera();
    setManualInput('');
    onClose();
    onDetected(aquariumId);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="סריקת QR לאקווריום"
      subtitle="כוונו את מצלמת המכשיר לעבר תווית ה-QR שעל האקווריום"
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4 text-right">
        {/* Live Camera Viewfinder */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 aspect-[4/3] flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`h-full w-full object-cover ${
              cameraState === 'active' ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

          {/* Scanning Frame Overlay */}
          {cameraState === 'active' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="h-48 w-48 rounded-2xl border-2 border-teal-400 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
            </div>
          )}

          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center text-white">
              <Camera className="h-8 w-8 animate-pulse text-teal-300" aria-hidden="true" />
              <p className="text-sm font-semibold">מפעיל מצלמה לסריקת QR...</p>
            </div>
          )}

          {cameraState === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 p-5 text-center text-white">
              <AlertCircle className="h-9 w-9 text-amber-400" aria-hidden="true" />
              <p className="max-w-xs text-xs leading-relaxed text-slate-200">
                {cameraError}
              </p>
              <button
                type="button"
                onClick={() => setRetryToken((prev) => prev + 1)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-teal-700"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                נסו להפעיל מצלמה שוב
              </button>
            </div>
          )}
        </div>

        {scanHint && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900"
          >
            <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>{scanHint}</span>
          </div>
        )}

        {/* Manual Fallback Input */}
        <form
          onSubmit={handleManualSubmit}
          className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5"
        >
          <label
            htmlFor="manual-qr-input"
            className="flex items-center gap-1.5 text-xs font-bold text-slate-700"
          >
            <Keyboard className="h-4 w-4 text-teal-700" aria-hidden="true" />
            הזנת מזהה ידנית (או הדבקת קישור אקווריום)
          </label>
          <div className="flex items-center gap-2">
            <input
              id="manual-qr-input"
              type="text"
              value={manualInput}
              onChange={(e) => {
                setManualInput(e.target.value);
                setManualError(null);
              }}
              placeholder="הזינו מזהה אקווריום או הדביקו קישור..."
              className="input-field flex-1 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={!manualInput.trim()}
              className="btn-primary shrink-0 py-2 px-4 text-xs"
            >
              פתיחה
            </button>
          </div>
          {manualError && (
            <p className="text-xs font-semibold text-rose-700">{manualError}</p>
          )}
        </form>
      </div>
    </Modal>
  );
}
