const RESERVED_AQUARIUM_SEGMENTS = new Set(['new']);
const SAFE_RAW_ID_PATTERN = /^[A-Za-z0-9_-]{3,128}$/;

function sanitizeAquariumId(candidate: string | undefined | null): string | null {
  if (!candidate) return null;
  let decoded = candidate.trim();
  if (!decoded) return null;
  try {
    decoded = decodeURIComponent(decoded).trim();
  } catch {
    // Keep original trimmed value if percent-encoding is malformed
  }
  if (!decoded || RESERVED_AQUARIUM_SEGMENTS.has(decoded.toLowerCase())) {
    return null;
  }
  if (decoded.includes('__') || !SAFE_RAW_ID_PATTERN.test(decoded)) {
    return null;
  }
  return decoded;
}

function extractFromPath(pathLike: string): string | null {
  const withoutQuery = pathLike.split('?')[0].split('#')[0];
  const match = /(?:^|\/)aquariums\/([^/]+)(?:\/(?:qr|history|edit)?)?\/?$/i.exec(
    withoutQuery.trim()
  );
  if (!match) return null;
  return sanitizeAquariumId(match[1]);
}

/**
 * Parses a QR code payload or manual user input and returns the aquarium ID if valid.
 * Supports:
 * - Full URLs with hash route (e.g. `https://lieluziahu.github.io/aquarium_app/#/aquariums/abc123`)
 * - Hash routes (`#/aquariums/abc123`, `#/aquariums/abc123/qr`)
 * - Paths (`/aquariums/abc123`, `aquariums/abc123`)
 * - Clean raw aquarium IDs (`abc123XYZ`)
 */
export function extractAquariumIdFromQr(rawText: string): string | null {
  if (typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Full HTTP(S) URL
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hash) {
        const fromHash = extractFromPath(parsed.hash.replace(/^#/, ''));
        if (fromHash) return fromHash;
      }
      const fromPathname = extractFromPath(parsed.pathname);
      if (fromPathname) return fromPathname;
      return null;
    } catch {
      return null;
    }
  }

  // 2. Hash path (e.g. `#/aquariums/abc123`)
  if (trimmed.startsWith('#')) {
    return extractFromPath(trimmed.slice(1));
  }

  // 3. Relative or absolute path containing `aquariums/:id`
  if (trimmed.includes('/')) {
    return extractFromPath(trimmed);
  }

  // 4. Raw aquarium document ID
  return sanitizeAquariumId(trimmed);
}
