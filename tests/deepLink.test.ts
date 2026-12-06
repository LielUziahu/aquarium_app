import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildAquariumQrUrl,
  consumeReturnPath,
  peekReturnPath,
  saveReturnPath,
} from '../src/components/common/deepLink';
import { firebaseConfig, isFirebaseConfigured } from '../src/firebaseConfig';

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

describe('deepLink preservation & GitHub Pages QR URL generation (Spec §§3.1, 4, 10)', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const mockWindow = {
      sessionStorage: createMockStorage(),
      location: {
        origin: 'https://mevootyam.github.io',
        pathname: '/aquarium_app/',
      },
    };
    Object.defineProperty(globalThis, 'window', {
      value: mockWindow,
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

  it('preserves QR deep-link route across login redirect and consumes it once', () => {
    expect(peekReturnPath()).toBeNull();

    saveReturnPath('/aquariums/aq-42');
    expect(peekReturnPath()).toBe('/aquariums/aq-42');

    // Ignores root and /login paths so they never overwrite a saved QR deep link
    saveReturnPath('/');
    saveReturnPath('/login');
    saveReturnPath('/login?from=test');
    expect(peekReturnPath()).toBe('/aquariums/aq-42');

    expect(consumeReturnPath()).toBe('/aquariums/aq-42');
    expect(peekReturnPath()).toBeNull();
    expect(consumeReturnPath()).toBeNull();
  });

  it('builds absolute GitHub Pages hash-routed QR URLs (never 404 pushState paths)', () => {
    expect(buildAquariumQrUrl('tank-101')).toBe(
      'https://mevootyam.github.io/aquarium_app/#/aquariums/tank-101'
    );

    // Works even if pathname has no trailing slash
    (globalThis.window as unknown as { location: { origin: string; pathname: string } }).location = {
      origin: 'https://mevootyam.github.io',
      pathname: '/aquarium_app',
    };
    expect(buildAquariumQrUrl('tank 99')).toBe(
      'https://mevootyam.github.io/aquarium_app/#/aquariums/tank%2099'
    );
  });

  it('has live Firebase Web App configuration active for aquarium-management-syst-3d043', () => {
    expect(isFirebaseConfigured()).toBe(true);
    expect(firebaseConfig.projectId).toBe('aquarium-management-syst-3d043');
    expect(firebaseConfig.authDomain).toBe(
      'aquarium-management-syst-3d043.firebaseapp.com'
    );
  });
});
