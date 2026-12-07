export const MAX_ISSUE_PHOTO_CHARS = 260_000;
export const TARGET_ISSUE_PHOTO_CHARS = 250_000;
export const MAX_ISSUE_PHOTO_DIMENSION = 900;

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
