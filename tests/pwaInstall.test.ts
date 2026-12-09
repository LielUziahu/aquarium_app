import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PWA_DISMISS_COOLDOWN_MS,
  clearInstallPromptDismissal,
  detectInstallPlatform,
  dismissInstallPrompt,
  isInstallPromptDismissed,
  isPwaMarkedInstalled,
  markPwaInstalled,
} from '../src/components/common/pwaInstall';

const ROOT = resolve(__dirname, '..');
const PUBLIC_DIR = resolve(ROOT, 'public');

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = readFileSync(filePath);
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  expect(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
    true
  );
  // IHDR width & height at byte offsets 16..23 (big-endian uint32)
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('PWA platform detection & dismissal persistence', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: createMockStorage() },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  it('classifies standalone, Android, iOS Safari, iOS other browsers, and desktop accurately', () => {
    const androidChromeUa =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    const iphoneSafariUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
    const ipadDesktopModeSafariUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
    const iosChromeUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
    const iosFirefoxUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/132.0 Mobile/15E148 Safari/605.1.15';
    const windowsChromeUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

    // Standalone always wins regardless of UA
    expect(detectInstallPlatform(androidChromeUa, 5, true)).toBe('standalone');
    expect(detectInstallPlatform(iphoneSafariUa, 5, true)).toBe('standalone');
    expect(detectInstallPlatform(windowsChromeUa, 0, true)).toBe('standalone');

    // Mobile & desktop detection
    expect(detectInstallPlatform(androidChromeUa, 5, false)).toBe('android');
    expect(detectInstallPlatform(iphoneSafariUa, 5, false)).toBe('ios-safari');
    expect(detectInstallPlatform(ipadDesktopModeSafariUa, 5, false)).toBe('ios-safari');
    expect(detectInstallPlatform(iosChromeUa, 5, false)).toBe('ios-other');
    expect(detectInstallPlatform(iosFirefoxUa, 5, false)).toBe('ios-other');
    expect(detectInstallPlatform(windowsChromeUa, 0, false)).toBe('desktop');
    expect(detectInstallPlatform(ipadDesktopModeSafariUa, 0, false)).toBe('desktop');
  });

  it('persists 7-day dismissal cooldown and installed marker cleanly', () => {
    const t0 = 1_700_000_000_000;
    expect(isInstallPromptDismissed(t0)).toBe(false);
    expect(isPwaMarkedInstalled()).toBe(false);

    dismissInstallPrompt(t0);
    expect(isInstallPromptDismissed(t0 + 1000)).toBe(true);
    expect(isInstallPromptDismissed(t0 + PWA_DISMISS_COOLDOWN_MS - 1)).toBe(true);
    expect(isInstallPromptDismissed(t0 + PWA_DISMISS_COOLDOWN_MS)).toBe(false);

    clearInstallPromptDismissal();
    expect(isInstallPromptDismissed(t0 + 1000)).toBe(false);

    markPwaInstalled();
    expect(isPwaMarkedInstalled()).toBe(true);
  });
});

describe('PWA manifest, icons, service worker & index.html audit', () => {
  it('provides a valid Hebrew RTL standalone manifest.webmanifest with 192x192 and 512x512 PNG icons on disk', () => {
    const manifestPath = resolve(PUBLIC_DIR, 'manifest.webmanifest');
    expect(existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      name: string;
      short_name: string;
      description: string;
      start_url: string;
      scope: string;
      display: string;
      dir: string;
      lang: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(manifest.display).toBe('standalone');
    expect(manifest.dir).toBe('rtl');
    expect(manifest.lang).toBe('he');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.name).toMatch(/[\u0590-\u05FF]/);
    expect(manifest.short_name).toMatch(/[\u0590-\u05FF]/);

    const icon192 = manifest.icons.find((i) => i.sizes === '192x192');
    const icon512 = manifest.icons.find((i) => i.sizes === '512x512');
    expect(icon192).toBeDefined();
    expect(icon512).toBeDefined();
    expect(icon192!.type).toBe('image/png');
    expect(icon512!.type).toBe('image/png');

    const icon192Path = resolve(PUBLIC_DIR, icon192!.src);
    const icon512Path = resolve(PUBLIC_DIR, icon512!.src);
    const appleIconPath = resolve(PUBLIC_DIR, 'icons/apple-touch-icon.png');

    expect(existsSync(icon192Path)).toBe(true);
    expect(existsSync(icon512Path)).toBe(true);
    expect(existsSync(appleIconPath)).toBe(true);

    expect(readPngDimensions(icon192Path)).toEqual({ width: 192, height: 192 });
    expect(readPngDimensions(icon512Path)).toEqual({ width: 512, height: 512 });
    expect(readPngDimensions(appleIconPath)).toEqual({ width: 180, height: 180 });
  });

  it('includes a safe GitHub Pages unified FCM/PWA service worker, legacy delegate, and PWA meta tags in index.html', () => {
    const fcmSwPath = resolve(PUBLIC_DIR, 'firebase-messaging-sw.js');
    expect(existsSync(fcmSwPath)).toBe(true);
    const fcmSwText = readFileSync(fcmSwPath, 'utf8');
    expect(fcmSwText).toContain("addEventListener('install'");
    expect(fcmSwText).toContain("addEventListener('activate'");
    expect(fcmSwText).toContain("addEventListener('fetch'");
    expect(fcmSwText).toContain('self.location.origin');
    expect(fcmSwText).toContain("addEventListener('notificationclick'");

    const swPath = resolve(PUBLIC_DIR, 'sw.js');
    expect(existsSync(swPath)).toBe(true);
    const swText = readFileSync(swPath, 'utf8');
    expect(swText).toContain("importScripts('./firebase-messaging-sw.js')");

    expect(existsSync(resolve(PUBLIC_DIR, 'manifest.json'))).toBe(true);

    const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('href="./manifest.webmanifest"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('./icons/apple-touch-icon.png');
    expect(html).toContain('name="apple-mobile-web-app-capable"');
    expect(html).toContain('name="mobile-web-app-capable"');
    expect(html).toContain('name="apple-mobile-web-app-title"');
  });
});
