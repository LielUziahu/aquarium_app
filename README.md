# מערכת ניהול אקווריומים ותחזוקה — המגמה לחקלאות ימית, מבואות ים

אפליקציית ווב (Mobile-First לשימוש בשטח באמצעות סריקת QR, ומותאמת לדסקטופ לטבלאות מעקב ולממשק הניהול) לניהול אקווריומים, תיעוד האכלות וטיפולים יומיים, דיווח תקלות עצמאי, מעקב יומי בזמן אמת למורים וממשק מנהל ייעודי (`mevohaki@gmail.com` ורפי).

---

## עיקרי המערכת

- **ממשק מלא בעברית ו-RTL (`lang="he"`, `dir="rtl"`)** — כולל מסכים, טבלאות, טפסים, התראות, דפי הדפסת QR וייצוא CSV (UTF-8 עם BOM לתאימות מלאה ב-Excel וב-Google Sheets).
- **אזור זמן ישראל (`Asia/Jerusalem`)** — כל חישובי "היום", התאמת ימי טיפול בשבוע ומניעת האכלה כפולה מבוססים על שעון ישראל.
- **ניתוב Hash Routing (`/#/aquariums/:id`)** — מבטיח שסריקת מדבקת QR מכל טלפון תוביל תמיד ישירות למסך האקווריום ב-GitHub Pages ללא שגיאות `404`, כולל שמירת יעד (Deep-Link Preservation) דרך מסך ההתחברות.
- **אימות והרשאות (RBAC)** — התחברות ב-Microsoft 365 (או Google Sign-In וגיבוי לאימייל/סיסמה), אכיפה מלאה בצד השרת דרך `firestore.rules` וזמן אמת באמצעות Cloud Firestore (`onSnapshot`) עם עבודה לא מקוונת (Offline Persistence).
- **מניעת האכלה כפולה ודיווח תקלות עצמאי** — סריקת QR לעולם אינה מתעדת טיפול אוטומטית (נדרש אישור בלחיצה), האכלה כפולה מציגה אזהרה בולטת, ודיווח תקלה פועל בנפרד לחלוטין מסטטוס הטיפול (כולל הצגת תקלות פתוחות באקווריומים שאינם מתוכננים להיום בראש טבלת המעקב היומית).

### תפקידים והרשאות

| תפקיד | תווית במערכת | הרשאות עיקריות |
| --- | --- | --- |
| **Admin** (`mevohaki@gmail.com` ורפי) | `מנהל מערכת` | גישה מלאה ל-`/#/admin`, ניהול משתמשים והרשאות, אישור מראש למנהלים/מורים, עריכה/סגירה/פתיחה מחדש של כל אקווריום, תיקון/מחיקת יומנים, ניהול תקלות, הגדרות מערכת וייצוא CSV. |
| **Teacher** | `מורה` | יצירת אקווריומים, צפייה בכל האקווריומים ובטבלת המעקב היומית (`/#/daily`), עריכת תפריטי האכלה (`מזון` + `כמות`), תיעוד טיפול בכל אקווריום, עריכה/סגירה וניהול תקלות. |
| **Duty** | `תורן` | מסך ייעודי (`/#/duty` — **תורנות סופ״ש וחגים**) המציג את כל האקווריומים המתוכננים לשישי/שבת או מסומנים לחגים כולל תפריט האכלה, תיעוד האכלות ודיווח תקלות (ללא הרשאות עריכה/סגירה/ניהול). |
| **Lead Student** | `תלמיד אחראי` | יצירת אקווריום, קביעת ימי טיפול והוספת חברי קבוצה, עדכון פרטים, תיעוד טיפולים ותקלות, וסגירת האקווריום שבאחריותו. |
| **Group Member** | `תלמיד בקבוצה` | תיעוד האכלות/טיפולים ודיווח תקלות רק באקווריומים שאליהם משויך. אינו יכול לסגור אקווריום. |

---

## רשימת צעדים לפריסה והגדרה (Deployment Setup Checklist)

### שלב 1: יצירת פרויקט Firebase חינמי (Spark Plan)
1. היכנסו ל-[Firebase Console](https://console.firebase.google.com/) באמצעות החשבון **`mevohaki@gmail.com`**.
2. לחצו על **Add project / Create a project** ובחרו שם לפרויקט (הפרויקט הקיים במאגר זה: **`aquarium-management-syst-3d043`**).
3. ניתן לבחור **Spark Plan (חינמי)** — המערכת מותאמת לעבודה מלאה במכסה החינמית.
4. במסך הראשי של הפרויקט, לחצו על סמל ה-Web (`</>`) כדי לרשום **Web App** חדש ולקבל את אובייקט ההגדרות `firebaseConfig`.

### שלב 2: הפעלת Google Sign-In ודומיינים מורשים (Authorized Domains)
1. בתפריט הצד של Firebase Console עברו אל **Build -> Authentication -> Get started**.
2. בלשונית **Sign-in method**:
   - הפעילו **Google**, בחרו אימייל תמיכה (`mevohaki@gmail.com`) ולחצו **Save**.
   - *(אופציונלי)* הפעילו גם **Email/Password** אם תרצו לתמוך בכניסת גיבוי ללא חשבון Google.
3. בלשונית **Settings -> Authorized domains**:
   - לחצו **Add domain** והוסיפו את הדומיין של GitHub Pages שלכם: `lieluziahu.github.io` (או `<username>.github.io`).
   - ודאו ש-`localhost` קיים ברשימה לפיתוח מקומי.

### שלב 3: הפעלת Cloud Firestore וטעינת כללי אבטחה (`firestore.rules`)
1. בתפריט הצד עברו אל **Build -> Firestore Database -> Create database**.
2. בחרו מיקום קרוב והתחילו ב-**Production mode**.
3. עברו ללשונית **Rules**, הדביקו את מלוא תוכן הקובץ [`firestore.rules`](./firestore.rules) מהמאגר ולחצו **Publish** (או פרסו ישירות באמצעות Firebase CLI: `firebase deploy --only firestore:rules,firestore:indexes` המטמיע גם את [`firestore.indexes.json`](./firestore.indexes.json)).

### שלב 4: אימות פרטי החיבור ב-`src/firebaseConfig.ts`
המאגר **כבר מוגדר ומוכן מראש** עם מלוא פרטי ה-Web App של פרויקט Firebase **`aquarium-management-syst-3d043`** בקבצים [`src/firebaseConfig.ts`](./src/firebaseConfig.ts) ו-[`.firebaserc`](./.firebaserc) — אין צורך להזין מפתחות נוספים כדי להריץ או לפרוס את האתר.

אם תרצו בעתיד לחבר פרויקט Firebase אחר או לדרוס ערכים ב-CI/פיתוח מקומי, ניתן לערוך את [`src/firebaseConfig.ts`](./src/firebaseConfig.ts) או להגדיר משתני סביבה (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`) בקובץ `.env.local` או תחת **GitHub Repository Secrets** (ה-workflow ב-[`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) מזריק אוטומטית כל סוד שהוגדר ושומר על ברירות המחדל עבור סודות שלא הוגדרו).

> **הערה חשובה:** מפתחות Web API של Firebase נועדו לשימוש בצד הלקוח; אבטחת הנתונים נאכפת באופן מלא על-ידי `firestore.rules` ו-Firebase Authentication.

### שלב 5: הפעלת GitHub Pages
1. העלו את הקוד למאגר GitHub בענף `main` (כולל ה-workflow הקיים ב-`.github/workflows/deploy.yml`).
2. במאגר GitHub עברו אל **Settings -> Pages**.
3. תחת **Build and deployment -> Source** בחרו **GitHub Actions**.
4. בכל דחיפה (`push`) לענף `main` (או בהפעלה ידנית תחת לשונית **Actions -> Deploy to GitHub Pages**), המערכת תריץ בדיקת טיפוסים, בדיקות יחידה, תבנה את תיקיית `dist` (עם `base: './'`) ותפרסם את האתר לכתובת:
   `https://lieluziahu.github.io/aquarium_app/`

### שלב 6: התחברות ראשונה והוספת מנהלים ומורים נוספים
1. הכתובות **`mevohaki@gmail.com`**, **`rafaely@gmail.com`** ו-**`liel245@gmail.com`** מוגדרות כמנהלי מערכת ראשיים קבועים (Bootstrap Super-Admins): התחברות דרך Microsoft 365 או Google Sign-In תעניק אוטומטית (או תשדרג אוטומטית פרופיל קיים ל-) הרשאת **`מנהל מערכת` (`admin`)** ותפתח גישה ל-`/#/admin`.
2. ב-**לוח מנהל (`/#/admin`) -> ניהול משתמשים והרשאות**:
   - ניתן להוסיף כתובות דוא״ל נוספות לרשימת **מנהלים מאושרים מראש** (`preapproved_admins`) או **מורים מאושרים מראש** (`preapproved_teachers`) כדי שיקבלו את ההרשאה אוטומטית בכניסה (או לקדם משתמש קיים בלחיצה).
3. לאחר יצירת אקווריומים, היכנסו לדף הדפסת ה-QR (`/#/aquariums/:id/qr`) או להדפסה מרוכזת בלוח המנהל והדפיסו מדבקות QR להדבקה על האקווריומים.

### שלב 7 (אופציונלי): הפעלת תזכורת יומית בשעה 13:00, התראות תקלות ושליחת קודי QR להדפסה במייל (GitHub Actions)
המאגר כולל שלושה workflows מוכנים שמשתמשים ב**אותם סודות GitHub בדיוק**:
- [`.github/workflows/daily-reminder.yml`](./.github/workflows/daily-reminder.yml) + [`scripts/daily-reminder.mjs`](./scripts/daily-reminder.mjs) — רץ מדי יום בשעה **13:00 שעון ישראל** (מותאם אוטומטית לשעון קיץ וחורף) ושולח למורים ולמנהלים הפעילים סיכום בעברית של אקווריומים מתוכננים שטרם טופלו (כולל אקווריומים מרובי-האכלות ביום) ותקלות פתוחות.
- [`.github/workflows/issue-alerts.yml`](./.github/workflows/issue-alerts.yml) + [`scripts/issue-alerts.mjs`](./scripts/issue-alerts.mjs) — בודק אוטומטית כל 5 דקות דיווחי תקלות חדשים (`email_notified_at == null`) ושולח מייל בעברית למורים המלווים המשויכים ולמנהלי המערכת הפעילים (או לכלל המורים והמנהלים אם לא שויך מורה) עם שם האקווריום, מיקום, מדווח, שעה, תיאור התקלה, צילום מצורף וקישור ישיר (ומסמן `email_notified_at` למניעת כפילויות).
- [`.github/workflows/qr-print-emails.yml`](./.github/workflows/qr-print-emails.yml) + [`scripts/qr-print-emails.mjs`](./scripts/qr-print-emails.mjs) — בודק אוטומטית כל 5 דקות אקווריומים חדשים (`qr_email_sent_at == null`), מפיק תמונת **QR ברזולוציית הדפסה (`512×512 PNG`)** ושולח מייל בעברית לכל **מנהלי המערכת (`admin`) והמורים המלווים המשויכים** עם תצוגה מוטמעת + קובץ `QR-<שם>.png` מצורף להדפסה, כל פרטי האקווריום (תלמידים, מורים, תאריך פתיחה, ימי טיפול ותפריט האכלה) וקישור ישיר לדף הדפסת ה-QR (ומסמן `qr_email_sent_at` למניעת כפילויות).

כדי להפעיל את השליחה במייל בפועל:
1. *(עבור תזכורת 13:00)* ב-**לוח מנהל (`/#/admin`) -> הגדרות מערכת**, הפעילו את המתג **`הפעל תזכורת יומית בשעה 13:00 לאקווריומים שלא טופלו`** ושמרו.
2. ב-Firebase Console עברו אל **Project Settings -> Service accounts -> Generate new private key** והעתיקו את תוכן קובץ ה-JSON.
3. במאגר GitHub עברו אל **Settings -> Secrets and variables -> Actions -> New repository secret** והגדירו את הסודות הבאים (משמשים לתזכורת 13:00, להתראות התקלות ולשליחת קודי ה-QR להדפסה):
   - `FIREBASE_SERVICE_ACCOUNT_JSON` — תוכן ה-JSON של חשבון השירות מ-Firebase.
   - `SMTP_HOST` — כתובת שרת ה-SMTP (לדוגמה `smtp.gmail.com` או `smtp.office365.com`).
   - `SMTP_PORT` — פורט השרת (בדרך כלל `587` עבור STARTTLS או `465` עבור SSL).
   - `SMTP_USER` — כתובת הדוא״ל השולחת (לדוגמה `mevohaki@gmail.com`).
   - `SMTP_PASS` — סיסמת אפליקציה (App Password) של חשבון השליחה.
   - `SMTP_FROM` — *(אופציונלי)* כתובת השולח המוצגת (ברירת מחדל: `SMTP_USER`).
   - `VITE_ISSUE_ALERT_WEBHOOK_URL` — *(אופציונלי)* כתובת Webhook לשליחה מיידית בעת דיווח תקלה, בנוסף למייל האוטומטי ב-GitHub Actions.
   - `VITE_QR_PRINT_WEBHOOK_URL` — *(אופציונלי)* כתובת Webhook לשליחה מיידית בעת יצירת אקווריום חדש, בנוסף למייל ה-QR האוטומטי ב-GitHub Actions.
4. ניתן להריץ בדיקה מיידית בכל עת מתוך לשונית **Actions** (`Daily 13:00 Aquarium Care Reminder`, `Automated Malfunction Report Email Alerts`, או `Automated New-Aquarium QR Print Emails -> Run workflow`).

---

## פיתוח ובדיקות מקומיות

דרישות: Node.js 20+ (LTS) ו-npm.

```bash
# התקנת חבילות
npm install

# הרצת שרת פיתוח מקומי
npm run dev

# בדיקת טיפוסים (TypeScript strict)
npm run typecheck

# הרצת מערך הבדיקות (Vitest)
npm test

# בניית גרסת ייצור סטטית ל-dist/
npm run build

# תצוגה מקדימה של גרסת הייצור
npm run preview
```

---

## מסכים ונתיבים עיקריים (Hash Routes)

- `/#/login` — מסך התחברות (Microsoft 365 + Google Sign-In + גיבוי אימייל/סיסמה + שמירת Deep-Link)
- `/#/aquariums` — רשימת אקווריומים מסוננת לפי הרשאות ומיקום/חממה (כולל סורק QR מובנה במצלמה)
- `/#/aquariums/new` ו-`/#/aquariums/:id/edit` — יצירה ועריכת אקווריום, מיקום/חממה, קבוצה וימי טיפול
- `/#/aquariums/:id` — מסך סריקת QR: תיעוד טיפול בלחיצה (כולל תור לא מקוון), מניעת האכלה כפולה ודיווח תקלות עצמאי (כולל צירוף צילום)
- `/#/aquariums/:id/qr` — תווית QR מוכנה להדפסה
- `/#/aquariums/:id/history` — היסטוריית טיפולים ותקלות מלאה
- `/#/daily` — טבלת מעקב יומי בזמן אמת למורים ומנהלים (כולל סינון לפי מיקום ותקלות באקווריומים לא מתוכננים)
- `/#/duty` — מסך תורנות סופ״ש וחגים (`תורן`, `מורה`, `מנהל מערכת`) עם תפריט האכלה מובנה לכל אקווריום ותיעוד מהיר
- `/#/compliance` — דוח עמידה בטיפולים ל-7 או 30 יום למורים ומנהלים עם ייצוא CSV
- `/#/admin` — ממשק ניהול למנהלי מערכת (לוח בקרה, משתמשים כולל עריכת שם פרטי/משפחה, אקווריומים ו-QR מרוכז, יומנים ותקלות, הגדרות מערכת ומיקומים, וייצוא CSV)
