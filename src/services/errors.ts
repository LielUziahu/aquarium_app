export class AppServiceError extends Error {
  readonly code: string;

  constructor(message: string, code = 'app-error') {
    super(message);
    this.name = 'AppServiceError';
    this.code = code;
  }
}

function extractErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
}

/**
 * Converts Firebase / Firestore errors into clear, natural Hebrew user-facing messages.
 */
export function translateFirestoreError(
  error: unknown,
  fallbackMessage = 'אירעה שגיאה בעת תקשורת עם מסד הנתונים. נסו שוב.'
): string {
  if (error instanceof AppServiceError) {
    return error.message;
  }

  const code = extractErrorCode(error);
  switch (code) {
    case 'permission-denied':
      return 'אין לך הרשאה לבצע פעולה זו.';
    case 'unauthenticated':
      return 'נדרשת התחברות למערכת כדי לבצע פעולה זו.';
    case 'not-found':
      return 'הרשומה המבוקשת לא נמצאה במערכת.';
    case 'already-exists':
      return 'הרשומה כבר קיימת במערכת.';
    case 'unavailable':
      return 'השרת אינו זמין כרגע. יש לבדוק את החיבור לאינטרנט ולנסות שוב.';
    case 'deadline-exceeded':
      return 'הפעולה ארכה זמן רב מדי. נסו שוב.';
    case 'failed-precondition':
      return 'לא ניתן להשלים את הפעולה במצב הנוכחי של הנתונים.';
    case 'resource-exhausted':
      return 'חריגה ממכסת הבקשות של המערכת. נסו שוב בעוד מספר דקות.';
    case 'cancelled':
      return 'הפעולה בוטלה. נסו שוב.';
    case 'invalid-argument':
      return 'הנתונים שהוזנו אינם תקינים. יש לבדוק את השדות ולנסות שוב.';
    default:
      if (error instanceof Error && /[\u0590-\u05FF]/.test(error.message)) {
        return error.message;
      }
      return fallbackMessage;
  }
}

/**
 * Converts Firebase Authentication errors into clear, natural Hebrew messages.
 */
export function translateAuthError(error: unknown): string {
  if (error instanceof AppServiceError) {
    return error.message;
  }

  const code = extractErrorCode(error);
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'חלון ההתחברות נסגר לפני השלמת הכניסה.';
    case 'auth/cancelled-popup-request':
      return 'בקשת ההתחברות בוטלה. נסו ללחוץ שוב.';
    case 'auth/popup-blocked':
      return 'הדפדפן חסם את חלון ההתחברות. מועבר להתחברות במסך מלא...';
    case 'auth/network-request-failed':
      return 'שגיאת רשת בעת ההתחברות. יש לבדוק את החיבור לאינטרנט ולנסות שוב.';
    case 'auth/user-disabled':
      return 'חשבון משתמש זה הושבת. יש לפנות למנהל המערכת.';
    case 'auth/invalid-email':
      return 'כתובת הדוא״ל שהוזנה אינה תקינה.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'כתובת הדוא״ל או הסיסמה שגויים.';
    case 'auth/email-already-in-use':
      return 'כתובת דוא״ל זו כבר רשומה במערכת.';
    case 'auth/account-exists-with-different-credential':
      return 'כתובת דוא״ל זו כבר רשומה במערכת בשיטת התחברות אחרת (מיקרוסופט או גוגל). נסו להתחבר בשיטה שאיתה נרשמתם.';
    case 'auth/weak-password':
      return 'הסיסמה חלשה מדי. יש לבחור סיסמה בת 6 תווים לפחות.';
    case 'auth/too-many-requests':
      return 'בוצעו יותר מדי ניסיונות התחברות. יש להמתין מעט ולנסות שוב.';
    case 'auth/unauthorized-domain':
      return 'דומיין האתר עדיין לא אושר בהגדרות Firebase Authentication (Authorized Domains).';
    case 'auth/operation-not-allowed':
      return 'שיטת התחברות זו עדיין לא הופעלה במסוף Firebase Authentication.';
    default:
      if (error instanceof Error && /[\u0590-\u05FF]/.test(error.message)) {
        return error.message;
      }
      return 'ההתחברות נכשלה. נסו שוב.';
  }
}
