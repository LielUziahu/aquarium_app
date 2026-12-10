import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Fish,
  GraduationCap,
  LayoutGrid,
  Lightbulb,
  Printer,
  QrCode,
  RefreshCw,
  Settings,
  Shield,
  Smartphone,
  Sparkles,
  Sun,
  Thermometer,
  UserCheck,
  Users,
  Utensils,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import schoolLogo from '../assets/logo_white.jpg';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../types/models';

interface GuideStep {
  title: string;
  summary: string;
  bullets: string[];
  icon: LucideIcon;
}

interface RoleGuideConfig {
  role: UserRole;
  label: string;
  headline: string;
  intro: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  badgeClasses: string;
  icon: LucideIcon;
  quickLinks: Array<{ to: string; label: string }>;
  steps: GuideStep[];
  tips: string[];
}

const ROLE_ORDER: readonly UserRole[] = ['student', 'duty', 'teacher', 'admin'];

const ROLE_GUIDES: Record<UserRole, RoleGuideConfig> = {
  student: {
    role: 'student',
    label: 'תלמיד',
    headline: 'מדריך שימוש לתלמידים',
    intro:
      'כל מה שצריך לדעת כדי לפתוח אקווריום, לסרוק קוד QR, לתעד האכלות, טמפרטורה וניקוי ולדווח על תקלות בשטח.',
    accentBg: 'bg-teal-50',
    accentText: 'text-teal-800',
    accentBorder: 'border-teal-200',
    badgeClasses: 'bg-teal-700 text-white',
    icon: GraduationCap,
    quickLinks: [
      { to: '/aquariums', label: 'האקווריומים שלי' },
      { to: '/aquariums/new', label: 'הוספת אקווריום חדש' },
    ],
    steps: [
      {
        title: 'התחברות והשלמת פרטים ראשונית',
        summary: 'כניסה מהירה באמצעות חשבון בית הספר והזנת פרטים מזהים בעברית.',
        icon: Users,
        bullets: [
          'לחצו על כפתור ההתחברות עם מיקרוסופט 365 (או פתחו "אפשרויות התחברות נוספות" לגוגל או דוא״ל וסיסמה).',
          'בכניסה הראשונה הזינו שם פרטי ושם משפחה באותיות עברית בלבד — שם זה יופיע ביומן הטיפולים ובלוח המעקב.',
          'בחרו שנת סיום לימודים (שדה חובה לתלמידים בלבד) ושמרו כדי להיכנס למערכת.',
        ],
      },
      {
        title: 'הוספה למסך הבית ואישור התראות בטלפון',
        summary: 'התקינו את האפליקציה בטלפון כדי לסרוק במהירות ולקבל תזכורות בזמן אמת.',
        icon: Smartphone,
        bullets: [
          'באנדרואיד: לחצו על כפתור "התקנת אפליקציה" או מתפריט הדפדפן בחרו "הוספה למסך הבית".',
          'באייפון ובאייפד: פתחו את האתר בספארי, לחצו על כפתור השיתוף ובחרו "הוספה למסך הבית", ולאחר מכן פתחו את האפליקציה מהאייקון שבמסך הבית.',
          'כאשר מופיעה ההודעה לאישור התראות, לחצו "אפשר התראות". ניתן גם לבדוק או להפעיל התראות בכל עת בלחיצה על סמל העיפרון ליד השם שלכם למעלה.',
        ],
      },
      {
        title: 'פתיחת אקווריום חדש',
        summary: 'יצירת רשומת אקווריום והפקה אוטומטית של תווית QR למנהל המערכת.',
        icon: Fish,
        bullets: [
          'לחצו על "הוספת אקווריום חדש" במסך האקווריומים או על "אקווריום חדש" בסרגל התחתון.',
          'מלאו שם/מזהה אקווריום, ייעוד, חדר/חממה, תכולה וצלמו או העלו תמונה ריבועית של האקווריום (שדה חובה לזיהוי מהיר).',
          'הגדירו ימי האכלה בשבוע (וסמנו "כולל שבתות וחגים" אם נדרשת תורנות), ימי ניקוי נפרדים, תפריט האכלה, חברי קבוצה נוספים ומורים מלווים.',
          'מיד לאחר השמירה מופק קוד QR ונשלח אוטומטית בדוא״ל למנהל המערכת ולמורים המלווים להדפסה.',
        ],
      },
      {
        title: 'סריקת קוד QR ואישור האכלה',
        summary: 'תיעוד טיפול בשטח בלחיצה אחת עם הגנה מפני האכלת יתר.',
        icon: QrCode,
        bullets: [
          'סרקו את קוד ה-QR שעל האקווריום באמצעות מצלמת הטלפון או כפתור "סריקת QR" שבאפליקציה.',
          'בדקו את "תפריט ההאכלה" (סוג המזון והכמות המדויקת) ובצעו את ההאכלה בפועל.',
          'לחצו על הכפתור הירוק "אישור האכלה" — שימו לב: סריקת הקוד בלבד אינה מתעדת פעולה!',
          'אם חבר קבוצה כבר תיעד האכלה היום, תופיע התראת אזהרה כתומה בראש המסך כדי למנוע האכלה כפולה.',
        ],
      },
      {
        title: 'מדידת טמפרטורה והתראת חריגה',
        summary: 'במיכלים רגישים נדרשת הזנת טמפרטורה בכל האכלה.',
        icon: Thermometer,
        bullets: [
          'במיכל המסומן כ"מיכל שדורש בדיקת טמפרטורה", מלאו את הטמפרטורה הנמדדת ב-°C לפני הלחיצה על "אישור האכלה".',
          'אם המורה הגדיר טווח תקין (לדוגמה 24°C–26°C), הטווח יוצג מעל תיבת ההזנה.',
          'במקרה של מדידה מחוץ לטווח התקין, התיבה תיצבע באדום ותישלח מיד התראת חריגה למורים ולמנהלים.',
        ],
      },
      {
        title: 'אישור ניקוי האקווריום',
        summary: 'תיעוד ניקוי נפרד לחלוטין מספירת ההאכלות היומית.',
        icon: Sparkles,
        bullets: [
          'באקווריומים שהוגדרו להם ימי ניקוי מופיע כרטיס "ניקוי האקווריום" מתחת לכרטיס ההאכלה.',
          'בסיום הניקוי ניתן להוסיף הערה קצרה (למשל שאיבת רפש או החלפת מים) וללחוץ על "אישור ניקוי".',
          'אישור ניקוי אינו חוסם ואינו נספר במקום ההאכלה היומית.',
        ],
      },
      {
        title: 'דיווח תקלה עם צילום ושיתוף ב-WhatsApp',
        summary: 'דיווח עצמאי ומיידי על כל תקלה — בכל יום ובכל שעה.',
        icon: AlertTriangle,
        bullets: [
          'לחצו על הכפתור האדום "דיווח תקלה" (אפשר לדווח גם אם לא הגיע יום האכלה או אם ההאכלה כבר בוצעה).',
          'בחרו מתוך תקלות נפוצות (כגון אין אוויר, אין מים, המשאבה לא עובדת) או כתבו פירוט חופשי, וצרפו צילום מהמצלמה.',
          'מיד לאחר השליחה ההתראה נשלחת למורים ולמנהלים, ומופיע כפתור ירוק "שיתוף ב-WhatsApp" להעברה מהירה במקרה דחוף.',
        ],
      },
      {
        title: 'עבודה ללא קליטה ותזכורות ב-13:00 וב-16:00',
        summary: 'גיבוי אוטומטי באזורים ללא רשת ותזכורות טלפון לשמירה על שגרה.',
        icon: WifiOff,
        bullets: [
          'אם אין קליטה בחממה או בחצר, יופיע סרגל כתום בראש המסך — ניתן להמשיך לתעד האכלה, ניקוי או תקלה, והנתונים יישמרו במכשיר ויסתנכרנו אוטומטית עם חזרת החיבור.',
          'ביום שמתוכננת בו האכלה וטרם בוצעה, תישלח תזכורת ראשונה בשעה 13:00 ותזכורת המשך בשעה 16:00 לטלפון.',
        ],
      },
    ],
    tips: [
      'אחרי כל תיעוד האכלה ודאו שהופיעה הודעת אישור ירוקה והסטטוס בראש המסך השתנה ל"בוצע".',
      'אם הניסוי הסתיים, יש להעביר את האקווריום ללא פעיל ולפתוח אקווריום חדש עם קוד QR חדש לניסוי הבא.',
    ],
  },

  duty: {
    role: 'duty',
    label: 'תורן',
    headline: 'מדריך שימוש לתורן סופ״ש וחגים',
    intro:
      'תפקיד התורן הוא תפקיד עצמאי המרכז את כל האקווריומים שדורשים טיפול בסופי שבוע ובחגים — לעבודה מהירה, מסודרת ובטוחה.',
    accentBg: 'bg-amber-50',
    accentText: 'text-amber-900',
    accentBorder: 'border-amber-200',
    badgeClasses: 'bg-amber-600 text-white',
    icon: Sun,
    quickLinks: [
      { to: '/duty', label: 'מסך תורנות סופ״ש וחגים' },
      { to: '/board', label: 'לוח חדרים בזמן אמת' },
    ],
    steps: [
      {
        title: 'מטרת תפקיד התורן',
        summary: 'טיפול ממוקד באקווריומים הפעילים בשישי, שבת ובחגים.',
        icon: Sun,
        bullets: [
          'חשבון תורן הוא תפקיד עצמאי ואינו משויך לקבוצות עבודה של תלמידים.',
          'בכניסה למערכת תועברו אוטומטית אל מסך "תורנות סופ״ש וחגים" שבו מרוכזים כל המיכלים המתוכננים לשישי/שבת או שמסומנים כ"כולל שבתות וחגים".',
        ],
      },
      {
        title: 'עבודה במסך התורנות ובלוח החדרים',
        summary: 'סינון נוח לפי חדר/חממה ומבט מהיר על מצב המתקן כולו.',
        icon: LayoutGrid,
        bullets: [
          'במסך התורנות ניתן לסנן לפי חדר או חממה, לפי סופ״ש/חגים ולפי סטטוס ביצוע ("ממתינים" מול "בוצעו").',
          'לכל מיכל מוצגים תמונה ריבועית לזיהוי מהיר, תפריט האכלה מדויק (מזון וכמות) ומספר ההאכלות הנדרש להיום.',
          'במסך "לוח חדרים" ניתן לראות במבט אחד לפי חדרים אילו אקווריומים כבר טופלו (ירוק), אילו ממתינים (כתום) ואיפה יש תקלה או חריגת טמפרטורה (אדום).',
        ],
      },
      {
        title: 'אישור האכלה מהיר בלחיצה אחת ללא סריקת QR',
        summary: 'תיעוד זריז ישירות מהרשימה — כולל התייחסות לטמפרטורה במידת הצורך.',
        icon: CheckCircle2,
        bullets: [
          'במיכלים רגילים ניתן ללחוץ ישירות על כפתור "אישור האכלה" בכרטיס המיכל ללא צורך בסריקת קוד QR.',
          'במיכלים שדורשים מדידת טמפרטורה, פותחים את דף המיכל, מזינים את הטמפרטורה ב-°C ומאשרים האכלה.',
          'אם המיכל דורש יותר מהאכלה אחת ביום, יוצג מונה התקדמות ברור (למשל 1/2).',
        ],
      },
      {
        title: 'דיווח תקלות דחופות עם צילום ושיתוף ב-WhatsApp',
        summary: 'התראה מיידית לצוות גם מחוץ לשעות הלימודים.',
        icon: AlertTriangle,
        bullets: [
          'נתקלתם בבעיה במשאבה, אוויר, נזילה או חימום? לחצו מיד על "דיווח תקלה" בכרטיס המיכל או בדף האקווריום.',
          'צרפו צילום ברור ותיאור קצר — המורים המלווים ומנהלי המערכת מקבלים התראה מיידית.',
          'מיד לאחר השליחה לחצו על הכפתור הירוק "שיתוף ב-WhatsApp" כדי לעדכן מיד את המורה התורן או הקבוצה.',
        ],
      },
      {
        title: 'התקנה במסך הבית והפעלת התראות',
        summary: 'גישה מהירה מהטלפון וקבלת התראות תורנות בזמן אמת.',
        icon: Bell,
        bullets: [
          'הוסיפו את האפליקציה למסך הבית (באנדרואיד דרך כפתור ההתקנה; באייפון דרך שיתוף בספארי ← "הוספה למסך הבית").',
          'אשרו את התראות הדחיפה ("אפשר התראות") או הפעילו אותן מתוך חלון עדכון הפרופיל בלחיצה על העיפרון ליד שמכם.',
        ],
      },
    ],
    tips: [
      'עברו חדר אחרי חדר בעזרת מסנן "כל המיקומים" במסך התורנות כדי לא לפספס אף אקווריום.',
      'בסיום המשמרת פתחו את "לוח חדרים" וודאו שלא נותרו מיכלים ממתינים בכתום או תקלות לא מדווחות.',
    ],
  },

  teacher: {
    role: 'teacher',
    label: 'מורה',
    headline: 'מדריך שימוש למורים',
    intro:
      'כל הכלים לליווי תלמידים, מעקב יומי בזמן אמת, ניטור טמפרטורות, דוחות עמידה וטיפול מהיר בתקלות.',
    accentBg: 'bg-indigo-50',
    accentText: 'text-indigo-900',
    accentBorder: 'border-indigo-200',
    badgeClasses: 'bg-indigo-700 text-white',
    icon: UserCheck,
    quickLinks: [
      { to: '/daily', label: 'טבלת מעקב יומי' },
      { to: '/board', label: 'לוח חדרים בזמן אמת' },
      { to: '/compliance', label: 'דוח עמידה 7/30 יום' },
    ],
    steps: [
      {
        title: 'טבלת המעקב היומי וליווי אקווריומים',
        summary: 'תמונת מצב חיה של כל האקווריומים המתוכננים להיום.',
        icon: ClipboardCheck,
        bullets: [
          'במסך "מעקב יומי" מוצגת טבלה בזמן אמת של כל המיכלים המתוכננים לתאריך הנבחר (כולל ניווט לתאריכים קודמים).',
          'סננו בלחיצה אחת ל"האקווריומים שלי בלבד" כדי לראות רק את המיכלים שבהם אתם מוגדרים כמורים מלווים, או סננו לפי חדר/חממה.',
          'ניתן לאשר האכלה או "אישור ניקוי" בלחיצה אחת בשם התלמידים, ולצפות בבאנר האדום בראש המסך עבור מיכלים לא מתוכננים להיום עם תקלה פתוחה.',
        ],
      },
      {
        title: 'לוח חדרים למסך מעבדה או טאבלט (מסך מלא)',
        summary: 'תצוגה קירית ברורה לפי חדרים וחממות.',
        icon: LayoutGrid,
        bullets: [
          'במסך "לוח חדרים" כל המיכלים הפעילים מקובצים לפי חדר עם צבע סטטוס בולט: ירוק (תקין), כתום (ממתין להאכלה או ניקוי), אדום (תקלה פתוחה או חריגת טמפרטורה).',
          'לחצו על "מסך מלא" להצגה נוחה על מסך בחדר המעבדה או בטאבלט.',
          'לחיצה על כל אריח פותחת מיד את דף האקווריום המלא.',
        ],
      },
      {
        title: 'דוח עמידה ל-7 ו-30 ימים',
        summary: 'מעקב פדגוגי אחר עקביות התלמידים לאורך זמן.',
        icon: BarChart3,
        bullets: [
          'במסך "דוח עמידה" בחרו טווח של 7 ימים או 30 ימים וצפו באחוז העמידה של כל אקווריום וקבוצה.',
          'הדוח מדגיש מיכלים עם פספוסים חוזרים ומפריד בין ימי האכלה לימי ניקוי.',
        ],
      },
      {
        title: 'עריכת תפריט האכלה והגדרת בדיקת טמפרטורה',
        summary: 'הגדרות מקצועיות המותרות למורים ולמנהלי מערכת בלבד.',
        icon: Utensils,
        bullets: [
          'בדף האקווריום או בטופס העריכה, לחצו "עריכת תפריט" כדי להגדיר סוג מזון וכמות מדויקת שיוצגו לתלמידים ולתורנים.',
          'סמנו "מיכל שדורש בדיקת טמפרטורה" והגדירו טמפרטורה מינימלית ומקסימלית (°C) — הטווח התקין יודפס על תווית ה-QR ויפעיל התראה מיידית בכל חריגה.',
        ],
      },
      {
        title: 'גרף טמפרטורות 7/30 יום וייצוא CSV',
        summary: 'מעקב מגמות והורדת נתונים למחקר ולביוחקר.',
        icon: Thermometer,
        bullets: [
          'היכנסו ל"היסטוריה" של כל אקווריום כדי לצפות בגרף טמפרטורה אינטראקטיבי ל-7 או 30 ימים עם רצועת טווח תקין ירוקה וסימון חריגות באדום.',
          'לחיצה על כל נקודה בגרף מציגה את התאריך, השעה, הערך והתלמיד שמדד, בצירוף סטטיסטיקת מינימום, מקסימום, ממוצע ומספר חריגות.',
          'לחצו על "ייצוא טמפרטורות" להורדת קובץ CSV בעברית המותאם לאקסל.',
        ],
      },
      {
        title: 'פעיל/לא פעיל ושכפול אקווריום לניסוי חדש',
        summary: 'שמירת היסטוריה נקייה ומעבר מהיר בין ניסויים.',
        icon: Copy,
        bullets: [
          'בסיום פעילות או ניסוי העבירו את האקווריום ללא פעיל; במידת הצורך ניתן להחזירו לפעילות בכפתור "הפוך לפעיל".',
          'לפתיחת ניסוי חדש באותו מיכל פיזי עם אותן הגדרות, לחצו "שכפול אקווריום" — הטופס ייטען מראש ותופק תווית QR חדשה עם היסטוריה נקייה.',
        ],
      },
      {
        title: 'טיפול בתקלות והתראות מיידיות במייל ובטלפון',
        summary: 'סגירת מעגל מהירה מהרגע שתקלה או חריגה מדווחת.',
        icon: Bell,
        bullets: [
          'כאשר מדווחת תקלה או חריגת טמפרטורה במיכל שאתם מלווים, נשלחת התראה מיידית בדוא״ל והתראת דחיפה לטלפון.',
          'לחצו על "טיפול בתקלה" / "עדכון / סגירת תקלה" כדי לעדכן סטטוס ("בטיפול" או "טופלה") ולהוסיף הערת פתרון שתישמר בהיסטוריה.',
          'בכל תקלה פתוחה זמין גם כפתור "שיתוף ב-WhatsApp" להעברה מהירה לצוות התחזוקה.',
        ],
      },
    ],
    tips: [
      'ודאו שאתם משויכים כ"מורים מלווים" באקווריומים של התלמידים שלכם כדי לקבל התראות ממוקדות במייל ובטלפון.',
      'מומלץ להפעיל התראות דחיפה בטלפון האישי כדי לקבל התראות חריגת טמפרטורה גם בשעות אחר הצהריים.',
    ],
  },

  admin: {
    role: 'admin',
    label: 'מנהל מערכת',
    headline: 'מדריך שימוש למנהל המערכת',
    intro:
      'ניהול מרכזי של משתמשים, תפקידים, מעבר שנת לימודים, הדפסה מרוכזת של תוויות QR, הגדרות התראות וייצוא נתונים.',
    accentBg: 'bg-slate-100',
    accentText: 'text-slate-900',
    accentBorder: 'border-slate-300',
    badgeClasses: 'bg-slate-900 text-white',
    icon: Shield,
    quickLinks: [
      { to: '/admin', label: 'פתיחת לוח מנהל' },
      { to: '/daily', label: 'טבלת מעקב יומי' },
      { to: '/board', label: 'לוח חדרים' },
    ],
    steps: [
      {
        title: 'לוח הבקרה, משתמשים, תפקידים ותג צוות',
        summary: 'ניהול מלא של הרשאות הגישה במערכת.',
        icon: Users,
        bullets: [
          'בלשונית "משתמשים" בלוח המנהל ניתן לשנות תפקיד לכל משתמש (תלמיד, תורן, מורה, מנהל מערכת) ולהשבית או להפעיל מחדש חשבונות.',
          'ניתן להגדיר רשימות דוא״ל מאושרות מראש (למנהלים, מורים ותורנים) כך שהתפקיד יוענק אוטומטית כבר בהתחברות הראשונה.',
          'השתמשו בסימון תג "צוות" לאנשי סגל כדי לסמן במהירות את חברי הצוות במערכת.',
        ],
      },
      {
        title: 'מעקב אימוץ — מסך הבית והתראות פעילות',
        summary: 'בקרה שכל התלמידים והצוות מחוברים ומקבלים התראות.',
        icon: Smartphone,
        bullets: [
          'בלשונית המשתמשים מוצגים חיוויים ברורים עבור "מסך הבית" (התקנת האפליקציה בטלפון) ו"התראות פעילות" (רישום להתראות דחיפה).',
          'כך ניתן לאתר בקלות תלמידים או תורנים שעדיין לא הפעילו התראות ולסייע להם להפעילן ממסך הפרופיל.',
        ],
      },
      {
        title: 'סיום שנה ומעבר מחזור',
        summary: 'כלים מרוכזים להעברת בעלות וסגירת מיכלים בסוף שנת הלימודים.',
        icon: RefreshCw,
        bullets: [
          'בלשונית "אקווריומים" סננו לפי "מחזור סיום" (2027–2032) ולחצו על "בחר את כל אקווריומי מחזור..." לבחירה מרוכזת בלחיצה אחת.',
          'מסרגל הפעולות המרוכזות ניתן לבחור "הפוך נבחרים ללא פעיל", "הפוך נבחרים לפעיל" או "העברת בעלות מרוכזת" לתלמיד אחראי וקבוצה חדשה.',
          'בלשונית "משתמשים" ניתן גם להשבית מחזור שסיים את לימודיו בלחיצה אחת ("השבתת כל מחזור").',
        ],
      },
      {
        title: 'ריבוי האכלות ביום (1–5) ועריכת עקיפה מלאה',
        summary: 'שליטה מלאה בכל שדות המיכלים ובהאכלות מרובות.',
        icon: Calendar,
        bullets: [
          'מנהל מערכת בלבד יכול להגדיר לכל אקווריום בין 1 ל-5 האכלות ביום — המערכת תציג מונה התקדמות יומי (לדוגמה 2/3) ותמנע חריגה.',
          'באמצעות חלון העריכה בלוח המנהל ניתן לעדכן כל שדה (כולל תמונה, תפריט, טווח טמפרטורה, ימי האכלה וניקוי, תלמידים ומורים) ולשמור ישירות או ללחוץ "שמירה והדפסת QR".',
          'ניתן לשכפל כל אקווריום בלחיצה על כפתור "שכפול" שבשורה.',
        ],
      },
      {
        title: 'הדפסה מרוכזת של תוויות QR בגודל 8×5 ס״מ',
        summary: 'חיסכון בנייר עם עד 10 תוויות בדף A4 וקווי גזירה מקווקווים.',
        icon: Printer,
        bullets: [
          'סמנו מספר אקווריומים (או לחצו "בחר הכל פעילים") ולחצו על "הדפסת תוויות QR בדף אחד".',
          'כל תווית מודפסת בגודל מדויק של 8×5 ס״מ (עד 10 תוויות בדף A4), עם לוגו מבואות ים במרכז ה-QR, פרטי התלמידים, המורים, ימי האכלה וניקוי, התראת בדיקת טמפרטורה וטווח תקין, וקווי גזירה מקווקווים.',
          'לפתיחת אקווריום חדש על ידי תלמיד נשלח אליכם אוטומטית גם דוא״ל עם תווית QR מוכנה להדפסה.',
        ],
      },
      {
        title: 'הגדרות מערכת, התראות דחיפה ורשימות קבועות',
        summary: 'התאמת מדיניות המתקן, שליחת מיילים מיידית וחדרים.',
        icon: Settings,
        bullets: [
          'בלשונית "הגדרות" שלטו בהרשאות התלמידים (צפייה בכל האקווריומים, עריכת אקווריום ע״י חברי קבוצה, הסרת חברים ע״י תלמיד אחראי).',
          'הפעילו את תזכורת הדוא״ל היומית לשעה 13:00, הגדירו את כתובת השרת לשליחת מיילים מיידית, ובדקו את כרטיס "התראות דחיפה לטלפונים" לוודא שמפתח ההתראות פעיל.',
          'ערכו בקלות את רשימות החדרים והחממות, ייעודי האקווריומים ותקלות נפוצות לבחירה מהירה.',
        ],
      },
      {
        title: 'ייצוא מלא לקובצי נתונים בעברית',
        summary: 'הפקת דוחות גיבוי ומעקב לאקסל בלחיצה אחת.',
        icon: Download,
        bullets: [
          'בלשונית "ייצוא ויומנים" ניתן להוריד קובצי CSV בעברית של אקווריומים, יומן טיפולים והאכלות, יומן טמפרטורות, דוח תקלות ורשימת משתמשים.',
          'כל הקבצים מיוצאים עם קידוד עברית תקין (UTF-8) לפתיחה מיידית באקסל ללא ג׳יבריש.',
        ],
      },
    ],
    tips: [
      'בתחילת כל שנת לימודים מומלץ לבדוק את רשימות הדוא״ל המאושרות מראש ולהריץ מעבר מחזור על אקווריומי שכבת י״ב שסיימה.',
      'בהדפסה מרוכזת של תוויות QR בחרו במדפסת קנה מידה 100% (גודל אמיתי) לשמירה על מידות מדויקות של 8×5 ס״מ.',
    ],
  },
};

interface UserGuidePageProps {
  onboardingMode?: boolean;
  onAcknowledge?: () => Promise<void>;
}

export function UserGuidePage({
  onboardingMode = false,
  onAcknowledge,
}: UserGuidePageProps = {}) {
  const { userProfile } = useAuth();
  const canViewAllRoles =
    userProfile?.role === 'duty' ||
    userProfile?.role === 'teacher' ||
    userProfile?.role === 'admin';
  const visibleRoles: readonly UserRole[] = canViewAllRoles
    ? ROLE_ORDER
    : ['student'];

  const [acknowledging, setAcknowledging] = useState(false);
  const [activeRole, setActiveRole] = useState<UserRole>(() =>
    canViewAllRoles ? (userProfile?.role ?? 'student') : 'student'
  );
  const [userPickedTab, setUserPickedTab] = useState(false);

  useEffect(() => {
    if (!canViewAllRoles) {
      setActiveRole('student');
      setUserPickedTab(false);
      return;
    }
    if (!userPickedTab && userProfile?.role) {
      setActiveRole(userProfile.role);
    }
  }, [canViewAllRoles, userProfile?.role, userPickedTab]);

  const effectiveRole: UserRole = canViewAllRoles ? activeRole : 'student';
  const guide = ROLE_GUIDES[effectiveRole];
  const ActiveRoleIcon = guide.icon;

  const handleSelectRole = (role: UserRole) => {
    if (!canViewAllRoles && role !== 'student') return;
    setUserPickedTab(true);
    setActiveRole(role);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div dir="rtl" className="mx-auto max-w-5xl space-y-6 text-right">
      {/* Header Banner */}
      <section className="card overflow-hidden border-teal-900/10">
        <div className="bg-gradient-to-l from-teal-900 via-teal-800 to-cyan-900 p-5 text-white sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <img
                src={schoolLogo}
                alt="סמל המגמה לחקלאות ימית מבואות ים"
                className="h-14 w-14 shrink-0 rounded-full bg-white p-1 shadow-md ring-2 ring-white/30 object-contain"
              />
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 text-xs font-bold text-teal-50">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>המגמה לחקלאות ימית • מבואות ים</span>
                </div>
                <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  מדריך שימוש במערכת האקווריומים
                </h1>
                <p className="mt-1 text-sm text-teal-100">
                  {canViewAllRoles
                    ? 'הדרכה מסודרת שלב-אחר-שלב לפי תפקיד במתקן — ניתן לעבור בין התפקידים או להדפיס את המדריך.'
                    : 'הדרכה מסודרת שלב-אחר-שלב לתלמידים — ניתן לקרוא בכל עת או להדפיס את המדריך.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="no-print inline-flex items-center justify-center gap-2 self-start rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-teal-900 shadow-sm transition hover:bg-teal-50 sm:self-center"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>הדפסת מדריך</span>
            </button>
          </div>
        </div>

        {/* Role Selector Tabs (Hidden for students and on Print) */}
        {canViewAllRoles && (
          <div className="no-print border-t border-slate-200 bg-slate-50/90 px-4 py-3 sm:px-6">
            <div
              role="tablist"
              aria-label="בחירת מדריך לפי תפקיד"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {visibleRoles.map((roleKey) => {
                const cfg = ROLE_GUIDES[roleKey];
                const Icon = cfg.icon;
                const isActive = effectiveRole === roleKey;
                const isOwnRole = userProfile?.role === roleKey;

                return (
                  <button
                    key={roleKey}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectRole(roleKey)}
                    className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-extrabold transition ${
                      isActive
                        ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/50'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{cfg.label}</span>
                    {isOwnRole && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-teal-50 text-teal-800'
                        }`}
                      >
                        התפקיד שלך
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Active Role Guide Summary Header */}
      <section
        className={`rounded-2xl border ${guide.accentBorder} ${guide.accentBg} p-5 shadow-sm`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-sm ${guide.badgeClasses}`}
            >
              <ActiveRoleIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className={`text-xl font-extrabold ${guide.accentText}`}>
                  {guide.headline}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${guide.badgeClasses}`}
                >
                  {guide.label}
                </span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">
                {guide.intro}
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {guide.quickLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-sm transition hover:border-teal-400 hover:text-teal-800"
              >
                <span>{link.label}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Step-by-Step Guide Cards */}
      <ol className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {guide.steps.map((step, index) => {
          const StepIcon = step.icon;
          return (
            <li
              key={`${guide.role}-${step.title}`}
              className="card flex flex-col gap-3 p-5 break-inside-avoid"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200">
                  <StepIcon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[11px] font-extrabold text-white">
                      {index + 1}
                    </span>
                    <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                      {step.title}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    {step.summary}
                  </p>
                </div>
              </div>

              <ul className="space-y-2 border-t border-slate-100 pt-3 text-sm leading-relaxed text-slate-700">
                {step.bullets.map((bullet, bIdx) => (
                  <li key={bIdx} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-1 h-4 w-4 shrink-0 text-teal-600"
                      aria-hidden="true"
                    />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>

      {/* Practical Field Tips Card */}
      <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 space-y-2.5 break-inside-avoid">
        <div className="flex items-center gap-2 text-amber-950">
          <Lightbulb className="h-5 w-5 text-amber-600" aria-hidden="true" />
          <h3 className="text-base font-extrabold">טיפים חשובים לעבודה בשטח</h3>
        </div>
        <ul className="space-y-1.5 text-sm leading-relaxed text-amber-950/90">
          {guide.tips.map((tip, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="font-extrabold text-amber-700">•</span>
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Print-only footer */}
      <p className="hidden print:block pt-2 text-center text-xs text-slate-500">
        מערכת ניהול אקווריומים • המגמה לחקלאות ימית, מבואות ים • מדריך שימוש ({guide.label})
      </p>

      {/* Mandatory First-Use Acknowledgement Bar */}
      {onboardingMode && onAcknowledge && (
        <section className="no-print sticky bottom-3 z-20 rounded-2xl border-2 border-teal-500 bg-white/95 p-5 shadow-xl backdrop-blur">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                סיימתם לקרוא את המדריך?
              </h3>
              <p className="text-xs text-slate-600">
                ניתן לחזור למדריך בכל עת דרך התפריט הראשי (&quot;מדריך שימוש&quot;).
              </p>
            </div>
            <button
              type="button"
              disabled={acknowledging}
              onClick={async () => {
                setAcknowledging(true);
                try {
                  await onAcknowledge();
                } finally {
                  setAcknowledging(false);
                }
              }}
              className="btn-primary px-6 py-3 text-base shrink-0"
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              {acknowledging ? 'נכנס למערכת...' : 'קראתי והבנתי — כניסה למערכת'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
