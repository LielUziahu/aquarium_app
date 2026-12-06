const RETURN_PATH_STORAGE_KEY = 'aquarium_app_return_path';

export function saveReturnPath(path: string): void {
  if (!path || path === '/' || path === '/login' || path.startsWith('/login?')) {
    return;
  }
  try {
    window.sessionStorage.setItem(RETURN_PATH_STORAGE_KEY, path);
  } catch {
    // Ignore storage unavailability
  }
}

export function peekReturnPath(): string | null {
  try {
    return window.sessionStorage.getItem(RETURN_PATH_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function consumeReturnPath(): string | null {
  try {
    const value = window.sessionStorage.getItem(RETURN_PATH_STORAGE_KEY);
    if (value) {
      window.sessionStorage.removeItem(RETURN_PATH_STORAGE_KEY);
    }
    return value;
  } catch {
    return null;
  }
}

export function buildAquariumQrUrl(aquariumId: string): string {
  const origin = window.location.origin;
  let pathname = window.location.pathname || '/';
  if (!pathname.endsWith('/') && !pathname.endsWith('.html')) {
    pathname = `${pathname}/`;
  }
  return `${origin}${pathname}#/aquariums/${encodeURIComponent(aquariumId)}`;
}
