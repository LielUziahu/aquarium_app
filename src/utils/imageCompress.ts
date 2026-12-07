export const MAX_ISSUE_PHOTO_CHARS = 260_000;
export const TARGET_ISSUE_PHOTO_CHARS = 250_000;
export const MAX_ISSUE_PHOTO_DIMENSION = 900;

export const MAX_AQUARIUM_PHOTO_DIMENSION = 640;
export const MAX_AQUARIUM_PHOTO_CHARS = 220_000;

/**
 * Pure helper computing a centered 1:1 square crop rectangle for any image size.
 */
export function computeSquareCropRect(
  width: number,
  height: number
): { sx: number; sy: number; size: number } {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    return { sx: 0, sy: 0, size: 0 };
  }
  const size = Math.floor(Math.min(width, height));
  const sx = Math.floor((width - size) / 2);
  const sy = Math.floor((height - size) / 2);
  return { sx, sy, size };
}

/**
 * Pure helper computing aspect-ratio-preserving dimensions capped at `maxDimension`.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_ISSUE_PHOTO_DIMENSION
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const ratio = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('לא ניתן לקרוא את קובץ התמונה. נסו לבחור תמונה אחרת.'));
    img.src = objectUrl;
  });
}

function renderJpegDataUrl(
  img: HTMLImageElement,
  maxDimension: number,
  qualities: number[]
): string {
  const { width, height } = computeScaledDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    maxDimension
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('הדפדפן אינו תומך בעיבוד תמונות לצורך דחיסה.');
  }

  // Paint white backdrop so transparent PNGs compress cleanly to JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let lastDataUrl = '';
  for (const quality of qualities) {
    lastDataUrl = canvas.toDataURL('image/jpeg', quality);
    if (lastDataUrl.length <= TARGET_ISSUE_PHOTO_CHARS) {
      return lastDataUrl;
    }
  }
  return lastDataUrl;
}

/**
 * Compresses an uploaded/captured malfunction photo in the browser via <canvas>
 * into a JPEG base64 Data URL guaranteed to fit safely inside Firestore's document budget.
 */
export async function compressIssuePhoto(file: File): Promise<string> {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('יש לבחור קובץ תמונה תקין (לדוגמה JPEG או PNG).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);

    // Primary pass: max 900px, stepping JPEG quality from 0.72 down to 0.40
    let dataUrl = renderJpegDataUrl(img, MAX_ISSUE_PHOTO_DIMENSION, [
      0.72, 0.62, 0.52, 0.44, 0.4,
    ]);

    // Secondary pass if image has extreme detail: downscale to 640px
    if (dataUrl.length > MAX_ISSUE_PHOTO_CHARS) {
      dataUrl = renderJpegDataUrl(img, 640, [0.5, 0.4]);
    }

    if (
      !dataUrl.startsWith('data:image/jpeg;base64,') ||
      dataUrl.length > MAX_ISSUE_PHOTO_CHARS
    ) {
      throw new Error(
        'לא ניתן לדחוס את התמונה לגודל המתאים לשמירה. נסו לצלם שוב או לבחור תמונה קטנה יותר.'
      );
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function renderSquareJpegDataUrl(
  img: HTMLImageElement,
  outputSize: number,
  qualities: number[]
): string {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const { sx, sy, size } = computeSquareCropRect(natW, natH);
  if (size <= 0) {
    throw new Error('לא ניתן לעבד תמונה ריקה. נסו לבחור תמונה אחרת.');
  }

  const targetSize = Math.min(size, outputSize);
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('הדפדפן אינו תומך בעיבוד תמונות לצורך דחיסה.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, size, size, 0, 0, targetSize, targetSize);

  let lastDataUrl = '';
  for (const quality of qualities) {
    lastDataUrl = canvas.toDataURL('image/jpeg', quality);
    if (lastDataUrl.length <= MAX_AQUARIUM_PHOTO_CHARS) {
      return lastDataUrl;
    }
  }
  return lastDataUrl;
}

/**
 * Center-crops an aquarium photo into a crisp 1:1 square (up to 640x640) and
 * compresses it as JPEG guaranteed <= 220,000 characters for Firestore storage.
 */
export async function compressAquariumSquarePhoto(file: File): Promise<string> {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('יש לבחור קובץ תמונה תקין (לדוגמה JPEG או PNG).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);

    let dataUrl = renderSquareJpegDataUrl(img, MAX_AQUARIUM_PHOTO_DIMENSION, [
      0.76, 0.66, 0.56, 0.48, 0.4,
    ]);

    if (dataUrl.length > MAX_AQUARIUM_PHOTO_CHARS) {
      dataUrl = renderSquareJpegDataUrl(img, 480, [0.5, 0.4]);
    }

    if (
      !dataUrl.startsWith('data:image/jpeg;base64,') ||
      dataUrl.length > MAX_AQUARIUM_PHOTO_CHARS
    ) {
      throw new Error(
        'לא ניתן לדחוס את תמונת האקווריום לגודל המתאים לשמירה. נסו לצלם שוב או לבחור תמונה קטנה יותר.'
      );
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
