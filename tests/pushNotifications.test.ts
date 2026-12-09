import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PROMPT_COOLDOWN_MS,
  PUSH_PROMPT_DISMISSED_KEY,
  getMessagingServiceWorkerUrl,
  isIosNonStandalone,
  markCooldownPromptDismissed,
  shouldShowCooldownPrompt,
} from '../src/services/pushNotificationsService';
import {
  collectUserFcmTokens,
  isStaleFcmErrorCode,
  resolveFullPushUrl,
  sendPushToUsers,
} from '../scripts/fcm-push.mjs';
import { filterUnsentPushQueueItems } from '../scripts/push-dispatch.mjs';
import { collectRelevantRecipientUidsForAquarium } from '../scripts/issue-alerts.mjs';
import { collectQrPrintRecipientUids } from '../scripts/qr-print-emails.mjs';

const ROOT = resolve(__dirname, '..');
const PUBLIC_DIR = resolve(ROOT, 'public');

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

describe('Web Push client helpers (cooldown, iOS standalone, GitHub Pages SW path)', () => {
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

  it('enforces 24-hour prompt cooldown and re-prompts cleanly after 24 hours', () => {
    expect(PROMPT_COOLDOWN_MS).toBe(24 * 60 * 60 * 1000);
    const t0 = 1_733_700_000_000;

    expect(shouldShowCooldownPrompt(PUSH_PROMPT_DISMISSED_KEY, t0)).toBe(true);

    markCooldownPromptDismissed(PUSH_PROMPT_DISMISSED_KEY, t0);
    expect(shouldShowCooldownPrompt(PUSH_PROMPT_DISMISSED_KEY, t0 + 1000)).toBe(false);
    expect(
      shouldShowCooldownPrompt(PUSH_PROMPT_DISMISSED_KEY, t0 + PROMPT_COOLDOWN_MS - 1)
    ).toBe(false);
    expect(
      shouldShowCooldownPrompt(PUSH_PROMPT_DISMISSED_KEY, t0 + PROMPT_COOLDOWN_MS)
    ).toBe(true);
  });

  it('detects iOS/iPadOS non-standalone browser tabs vs Home Screen standalone & Android', () => {
    const iphoneUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
    const ipadDesktopUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
    const androidUa =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

    expect(isIosNonStandalone(iphoneUa, 5, false)).toBe(true);
    expect(isIosNonStandalone(iphoneUa, 5, true)).toBe(false);
    expect(isIosNonStandalone(ipadDesktopUa, 5, false)).toBe(true);
    expect(isIosNonStandalone(ipadDesktopUa, 0, false)).toBe(false);
    expect(isIosNonStandalone(androidUa, 5, false)).toBe(false);
  });

  it('resolves firebase-messaging-sw.js relative to GitHub Pages subpath (never root / 404)', () => {
    const ghPagesPath = getMessagingServiceWorkerUrl(
      'https://lieluziahu.github.io/aquarium_app/#/aquariums/tank123'
    );
    expect(ghPagesPath).toBe('/aquarium_app/firebase-messaging-sw.js');
    expect(ghPagesPath).not.toBe('/firebase-messaging-sw.js');

    const localDevPath = getMessagingServiceWorkerUrl('http://localhost:5173/#/daily');
    expect(localDevPath).toBe('/firebase-messaging-sw.js');
  });
});

describe('PWA Manifests, Unified FCM Service Worker & CI Workflows', () => {
  it('provides standalone Hebrew RTL manifest.json and manifest.webmanifest with valid icons', () => {
    for (const fileName of ['manifest.json', 'manifest.webmanifest']) {
      const fullPath = resolve(PUBLIC_DIR, fileName);
      expect(existsSync(fullPath), `Missing public/${fileName}`).toBe(true);
      const manifest = JSON.parse(readFileSync(fullPath, 'utf8')) as {
        display: string;
        start_url: string;
        scope: string;
        dir: string;
        lang: string;
        icons: Array<{ src: string; sizes: string; type: string }>;
      };

      expect(manifest.display).toBe('standalone');
      expect(manifest.start_url).toBe('./');
      expect(manifest.scope).toBe('./');
      expect(manifest.dir).toBe('rtl');
      expect(manifest.lang).toBe('he');
      expect(manifest.icons.some((i) => i.sizes === '192x192')).toBe(true);
      expect(manifest.icons.some((i) => i.sizes === '512x512')).toBe(true);
      for (const icon of manifest.icons) {
        expect(existsSync(resolve(PUBLIC_DIR, icon.src))).toBe(true);
      }
    }
  });

  it('configures public/firebase-messaging-sw.js for GitHub Pages scope-safe clicks & Hebrew RTL background pushes', () => {
    const swPath = resolve(PUBLIC_DIR, 'firebase-messaging-sw.js');
    expect(existsSync(swPath)).toBe(true);
    const swText = readFileSync(swPath, 'utf8');

    expect(swText).toContain('onBackgroundMessage');
    expect(swText).toContain("addEventListener('push'");
    expect(swText).toContain("addEventListener('notificationclick'");
    expect(swText).toContain('self.registration.scope');
    expect(swText).toContain("dir: 'rtl'");
    expect(swText).toContain("lang: 'he'");
    expect(swText).toContain('icons/icon-192.png');
    expect(swText).toContain('clients.openWindow');

    // Legacy sw.js cleanly delegates to firebase-messaging-sw.js to avoid dual-SW collisions
    const legacySw = readFileSync(resolve(PUBLIC_DIR, 'sw.js'), 'utf8');
    expect(legacySw).toContain("importScripts('./firebase-messaging-sw.js')");
  });

  it('wires VITE_FIREBASE_VAPID_KEY in deploy.yml and schedules scripts/push-dispatch.mjs', () => {
    const deployYml = readFileSync(
      resolve(ROOT, '.github/workflows/deploy.yml'),
      'utf8'
    );
    expect(deployYml).toContain('SECRET_FIREBASE_VAPID_KEY: ${{ secrets.VITE_FIREBASE_VAPID_KEY }}');
    expect(deployYml).toContain('export VITE_FIREBASE_VAPID_KEY="$SECRET_FIREBASE_VAPID_KEY"');

    const dispatchYml = readFileSync(
      resolve(ROOT, '.github/workflows/push-dispatch.yml'),
      'utf8'
    );
    expect(dispatchYml).toContain("cron: '*/5 * * * *'");
    expect(dispatchYml).toContain('FIREBASE_SERVICE_ACCOUNT_JSON');
    expect(dispatchYml).toContain('node scripts/push-dispatch.mjs');
  });
});

describe('Server-side FCM dispatch helpers (scripts/fcm-push.mjs & push-dispatch.mjs)', () => {
  it('collects deduplicated active FCM tokens only for targeted active users with notifications enabled', () => {
    const users = [
      {
        uid: 'u1',
        is_active: true,
        notificationsEnabled: true,
        fcmTokens: ['tok-a', 'tok-shared', '  '],
      },
      {
        uid: 'u2',
        is_active: true,
        fcmTokens: ['tok-shared', 'tok-b'],
      },
      {
        uid: 'u3',
        is_active: false,
        fcmTokens: ['tok-inactive'],
      },
      {
        uid: 'u4',
        is_active: true,
        notificationsEnabled: false,
        fcmTokens: ['tok-opted-out'],
      },
      {
        uid: 'u5',
        is_active: true,
        fcmTokens: ['tok-untargeted'],
      },
    ];

    const { tokens, tokenToUids } = collectUserFcmTokens(users, [
      'u1',
      'u2',
      'u3',
      'u4',
    ]);
    expect(tokens).toEqual(['tok-a', 'tok-shared', 'tok-b']);
    expect(tokenToUids.get('tok-a')).toEqual(['u1']);
    expect(tokenToUids.get('tok-shared')).toEqual(['u1', 'u2']);
    expect(tokenToUids.get('tok-b')).toEqual(['u2']);
  });

  it('identifies stale FCM error codes and resolves GitHub Pages deep links cleanly', () => {
    expect(isStaleFcmErrorCode('messaging/registration-token-not-registered')).toBe(true);
    expect(isStaleFcmErrorCode('messaging/invalid-registration-token')).toBe(true);
    expect(isStaleFcmErrorCode('messaging/internal-error')).toBe(false);
    expect(isStaleFcmErrorCode(undefined)).toBe(false);

    expect(
      resolveFullPushUrl('#/aquariums/aq-42', 'https://lieluziahu.github.io/aquarium_app/')
    ).toBe('https://lieluziahu.github.io/aquarium_app/#/aquariums/aq-42');
    expect(
      resolveFullPushUrl('#/daily', 'https://lieluziahu.github.io/aquarium_app')
    ).toBe('https://lieluziahu.github.io/aquarium_app/#/daily');
  });

  it('dispatches Hebrew RTL multicast pushes and prunes stale tokens from Firestore via arrayRemove', async () => {
    const sendEachForMulticast = vi.fn().mockResolvedValue({
      successCount: 1,
      failureCount: 2,
      responses: [
        { success: true },
        {
          success: false,
          error: { code: 'messaging/registration-token-not-registered' },
        },
        {
          success: false,
          error: { code: 'messaging/server-unavailable' },
        },
      ],
    });

    const updateCalls: Array<{ uid: string; payload: Record<string, unknown> }> = [];
    const mockDb = {
      collection: vi.fn((colName: string) => {
        expect(colName).toBe('users');
        return {
          doc: vi.fn((uid: string) => ({
            update: vi.fn(async (payload: Record<string, unknown>) => {
              updateCalls.push({ uid, payload });
            }),
          })),
        };
      }),
    };

    const arrayRemoveMock = vi.fn((...vals: string[]) => ({ __arrayRemove: vals }));

    const users = [
      { uid: 'stu-1', is_active: true, fcmTokens: ['tok-good', 'tok-dead'] },
      { uid: 'tch-1', is_active: true, fcmTokens: ['tok-dead', 'tok-transient'] },
    ];

    const summary = await sendPushToUsers({
      db: mockDb,
      messaging: { sendEachForMulticast },
      users,
      targetUids: ['stu-1', 'tch-1'],
      title: 'דיווח תקלה חדש — אקווריום 4',
      body: 'המשאבה הפסיקה לעבוד',
      url: '#/aquariums/aq-4',
      type: 'issue_alert',
      aquariumId: 'aq-4',
      arrayRemoveFn: arrayRemoveMock,
    });

    expect(summary).toEqual({
      targetedTokens: 3,
      successCount: 1,
      failureCount: 2,
      cleanedTokens: 2, // tok-dead pruned from both stu-1 and tch-1
    });

    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
    const sentArg = sendEachForMulticast.mock.calls[0][0] as {
      tokens: string[];
      webpush: {
        fcmOptions: { link: string };
        notification: { dir: string; lang: string; icon: string };
      };
      data: { url: string; type: string; aquariumId: string };
    };
    expect(sentArg.tokens).toEqual(['tok-good', 'tok-dead', 'tok-transient']);
    expect(sentArg.webpush.fcmOptions.link).toBe(
      'https://lieluziahu.github.io/aquarium_app/#/aquariums/aq-4'
    );
    expect(sentArg.webpush.notification.dir).toBe('rtl');
    expect(sentArg.webpush.notification.lang).toBe('he');
    expect(sentArg.webpush.notification.icon).toBe(
      'https://lieluziahu.github.io/aquarium_app/icons/icon-192.png'
    );
    expect(sentArg.data.type).toBe('issue_alert');

    // Only the stale token (not tok-transient) was pruned from both owners
    expect(updateCalls).toEqual([
      { uid: 'stu-1', payload: { fcmTokens: { __arrayRemove: ['tok-dead'] } } },
      { uid: 'tch-1', payload: { fcmTokens: { __arrayRemove: ['tok-dead'] } } },
    ]);
  });

  it('filters unsent push_queue items oldest-first and resolves targeted UIDs for issue & QR alerts', () => {
    const queue = [
      {
        id: 'q-sent',
        recipient_uids: ['u1'],
        title: 'כבר נשלח',
        body: 'תוכן',
        created_at: new Date('2026-12-09T09:00:00Z'),
        sent_at: new Date('2026-12-09T09:01:00Z'),
      },
      {
        id: 'q-newer',
        recipient_uids: ['u1'],
        title: 'חדש יותר',
        body: 'תוכן 2',
        created_at: new Date('2026-12-09T10:00:00Z'),
        sent_at: null,
      },
      {
        id: 'q-older',
        recipient_uids: ['u2'],
        title: 'ישן יותר',
        body: 'תוכן 1',
        created_at: new Date('2026-12-09T08:00:00Z'),
        sent_at: null,
      },
      {
        id: 'q-empty',
        recipient_uids: [],
        title: 'ללא נמענים',
        body: 'תוכן',
        created_at: new Date('2026-12-09T07:00:00Z'),
        sent_at: null,
      },
    ];

    expect(filterUnsentPushQueueItems(queue).map((q) => q.id)).toEqual([
      'q-older',
      'q-newer',
    ]);

    const allUsers = [
      { uid: 'adm-1', role: 'admin', is_active: true },
      { uid: 'tch-1', role: 'teacher', is_active: true },
      { uid: 'tch-2', role: 'teacher', is_active: true },
      { uid: 'stu-1', role: 'student', is_active: true },
    ];
    const byId = new Map(allUsers.map((u) => [u.uid, u]));

    expect(
      collectRelevantRecipientUidsForAquarium({ teacher_ids: ['tch-1'] }, byId, allUsers)
    ).toEqual(['adm-1', 'tch-1']);
    expect(
      collectRelevantRecipientUidsForAquarium({ teacher_ids: [] }, byId, allUsers)
    ).toEqual(['adm-1', 'tch-1', 'tch-2']);
    expect(
      collectQrPrintRecipientUids({ teacher_ids: ['tch-2'] }, byId, allUsers)
    ).toEqual(['adm-1', 'tch-2']);
  });
});
