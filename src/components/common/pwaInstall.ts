export type InstallPlatform =
  | 'standalone'
  | 'ios-safari'
  | 'ios-other'
  | 'android'
  | 'desktop';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt: () => Promise<void>;
}

export const PWA_DISMISSED_STORAGE_KEY = 'aquarium_pwa_prompt_dismissed_at';
export const PWA_INSTALLED_STORAGE_KEY = 'aquarium_pwa_installed';
export const PWA_DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Pure platform classifier for mobile/desktop PWA home-screen installation UX.
 */
export function detectInstallPlatform(
  userAgent: string,
  maxTouchPoints = 0,
  isStandalone = false
): InstallPlatform {
  if (isStandalone) {
    return 'standalone';
  }

  const ua = (userAgent || '').trim();
  if (/Android/i.test(ua)) {
    return 'android';
  }

  const isIPhoneOrIPod = /iPhone|iPod/i.test(ua);
  const isIPad =
    /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);

  if (isIPhoneOrIPod || isIPad) {
    const isNonSafariIosBrowser =
      /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|FBAN|FBAV|Instagram|Line|WhatsApp/i.test(
        ua
      );
    const hasSafariToken = /Safari/i.test(ua);
    return hasSafariToken && !isNonSafariIosBrowser ? 'ios-safari' : 'ios-other';
  }

  return 'desktop';
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches
    );
  }
  return false;
}

export function getCurrentInstallPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  return detectInstallPlatform(
    navigator.userAgent ?? '',
    navigator.maxTouchPoints ?? 0,
    isRunningStandalone()
  );
}

export function isPwaMarkedInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PWA_INSTALLED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPwaInstalled(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PWA_INSTALLED_STORAGE_KEY, '1');
  } catch {
    // Ignore storage unavailability
  }
}

export function isInstallPromptDismissed(nowMs = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(PWA_DISMISSED_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
    return nowMs - timestamp < PWA_DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function dismissInstallPrompt(nowMs = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PWA_DISMISSED_STORAGE_KEY, String(nowMs));
  } catch {
    // Ignore storage unavailability
  }
}

export function clearInstallPromptDismissal(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PWA_DISMISSED_STORAGE_KEY);
  } catch {
    // Ignore storage unavailability
  }
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let captureInitialized = false;
let swRegistrationAttached = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore individual subscriber errors
    }
  });
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  return deferredPrompt;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function initPwaInstallCapture(): void {
  if (typeof window === 'undefined' || captureInitialized) return;
  captureInitialized = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    markPwaInstalled();
    notifyListeners();
  });
}

export async function triggerNativeInstall(): Promise<
  'accepted' | 'dismissed' | 'unavailable'
> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notifyListeners();

  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      markPwaInstalled();
      notifyListeners();
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    return 'unavailable';
  }
}

export function registerPwaServiceWorker(): void {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    swRegistrationAttached
  ) {
    return;
  }
  swRegistrationAttached = true;

  const register = () => {
    navigator.serviceWorker
      .register('./firebase-messaging-sw.js', { scope: './' })
      .catch(() => {
        // Non-fatal in unsupported contexts (e.g. restricted private browsing)
      });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
