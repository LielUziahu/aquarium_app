# מערכת ניהול אקווריומים ותחזוקה — המגמה לחקלאות ימית, מבואות ים

אפליקציית ווב מתקדמת (PWA, Mobile-First לשטח באמצעות סריקת QR, ומותאמת לדסקטופ ולמסכי טלוויזיה חכמה 4K) לניהול אקווריומים, תיעוד האכלות, ניקיון ומדידות טמפרטורה, דיווח תקלות עצמאי, התראות דחיפה ומייל בזמן אמת, תורנות סופ״ש וחגים, לוח קיר חי וממשק מנהל מערכת מלא.

- **כתובת האפליקציה החיה (GitHub Pages):** `https://lieluziahu.github.io/aquarium_app/`
- **לוח טלוויזיה חכמה (קריאה בלבד, ללא התחברות):** `https://lieluziahu.github.io/aquarium_app/#/tv` *(סינון אופציונלי לחדר: `?room=מעבדה`, התאמת זום: `?zoom=0.6`)*
- **היסטוריית גרסאות וקומיטים מלאה:** ראו [`build_ver.md`](./build_ver.md)
- **מסמך העברת מקל לעבודה מרחוק (Agent Handoff):** ראו [`handout.md`](./handout.md) וכללי העבודה ב-[`AGENTS.md`](./AGENTS.md)
- **מדריכי משתמש להדפסה לפי תפקיד:** ראו [`docs/guides/`](./docs/guides/README.md) או בתוך האפליקציה בנתיב `/#/guide`

---

## ארכיטקטורה וחיבורים (Architecture & External Connections)

```mermaid
flowchart LR
  User["משתמשים (נייד PWA / דסקטופ)"] --> GH["GitHub Pages (Vite + React SPA)"]
  TV["טלוויזיה חכמה (/#/tv קריאה בלבד)"] --> FS["Cloud Firestore (onSnapshot בזמן אמת)"]
  GH --> Auth["Firebase Auth (Microsoft 365 @m-yam.org.il / Google / Email)"]
  GH --> FS
  GH --> FCM["Firebase Cloud Messaging (Web Push Android & iOS 16.4+)"]
  GH --> GAS["Google Apps Script Web App (שליחת מייל מיידית חינמית)"]
  GHA["GitHub Actions (5 Workflows)"] --> FS
  GHA --> SMTP["SMTP Mail Server (גיבוי ותזכורות 13:00 / 15:00)"]
  GHA --> FCM
```

### טבלת חיבורים ושירותים

| רכיב / שירות | מטרה | מזהה / קובץ הגדרה |
| --- | --- | --- |
| **Frontend SPA & PWA** | React 18 + TypeScript + Vite 6 + Tailwind CSS + HashRouter (`base: './'`) | [`package.json`](./package.json), [`vite.config.ts`](./vite.config.ts), [`public/manifest.json`](./public/manifest.json) |
| **GitHub Pages Hosting** | פריסה סטטית אוטומטית בכל `push` ל-`main` (כולל `typecheck` + `test` + `build`) | [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) |
| **Firebase Project** | פרויקט Spark חינמי (Auth, Firestore, FCM) בבעלות `mevohaki@gmail.com` | `aquarium-management-syst-3d043` ([`src/firebaseConfig.ts`](./src/firebaseConfig.ts), [`.firebaserc`](./.firebaserc)) |
| **Firebase Authentication** | התחברות ראשית ב-**Microsoft 365 (`microsoft.com`)**; הרשמה חדשה מוגבלת ל-`@m-yam.org.il` (למעט מנהלים/צוות מאושרים מראש) | [`src/contexts/AuthContext.tsx`](./src/contexts/AuthContext.tsx), [`src/pages/LoginPage.tsx`](./src/pages/LoginPage.tsx) |
| **Cloud Firestore + Rules** | מסד נתונים בזמן אמת (`onSnapshot`) + Offline Persistence + אכיפת RBAC בצד השרת | [`firestore.rules`](./firestore.rules), [`firestore.indexes.json`](./firestore.indexes.json) |
| **Web Push (FCM)** | התראות דחיפה לנייד (Android + iOS 16.4+ ממסך הבית) עם Service Worker תואם GitHub Pages | [`public/firebase-messaging-sw.js`](./public/firebase-messaging-sw.js), [`src/services/pushNotificationsService.ts`](./src/services/pushNotificationsService.ts), [`scripts/fcm-push.mjs`](./scripts/fcm-push.mjs) |
| **Google Apps Script Mailer** | שליחת מייל **מיידית וחינמית** בפתיחת אקווריום חדש ובדיווח תקלה (מוגדר מתוך הגדרות המנהל) | [`scripts/google-apps-script-mailer.gs`](./scripts/google-apps-script-mailer.gs), [`src/services/instantEmailService.ts`](./src/services/instantEmailService.ts) |
| **GitHub Actions: Daily Reminders** | תזכורות **13:00 ו-15:00** שעון ישראל (מותאם קיץ/חורף + מניעת כפילויות יומית): מנהלים (מייל+פוש להכל), מורים (מייל+פוש לאקווריומים משויכים), תלמידים (פוש לאקווריומים משויכים) | [`.github/workflows/daily-reminder.yml`](./.github/workflows/daily-reminder.yml), [`scripts/daily-reminder.mjs`](./scripts/daily-reminder.mjs) |
| **GitHub Actions: Push Dispatch** | שולח כל 5 דקות התראות דחיפה מתור `push_queue` ב-Firestore לטלפונים רשומים ומנקה טוקנים ישנים | [`.github/workflows/push-dispatch.yml`](./.github/workflows/push-dispatch.yml), [`scripts/push-dispatch.mjs`](./scripts/push-dispatch.mjs) |
| **GitHub Actions: Issue Alerts** | גיבוי SMTP כל 5 דקות לדיווחי תקלות (`email_notified_at == null`) למורים המשויכים ולמנהלים | [`.github/workflows/issue-alerts.yml`](./.github/workflows/issue-alerts.yml), [`scripts/issue-alerts.mjs`](./scripts/issue-alerts.mjs) |
| **GitHub Actions: QR Print Emails** | גיבוי SMTP כל 5 דקות לאקווריומים חדשים (`qr_email_sent_at == null`) עם קישור ישיר להדפסה | [`.github/workflows/qr-print-emails.yml`](./.github/workflows/qr-print-emails.yml), [`scripts/qr-print-emails.mjs`](./scripts/qr-print-emails.mjs) |

---

## פירוט מלא של יכולות המערכת (Features)

### 1. ממשק, עברית RTL ושעון ישראל
- ממשק מלא בעברית (`lang="he"`, `dir="rtl"`) במיתוג **`המגמה לחקלאות ימית • מבואות ים`** עם לוגו המוסד בכל המסכים, מסך טעינה ממותג (`LoadingSpinner`) וייצוא CSV בקידוד UTF-8 עם BOM לתאימות מלאה ל-Excel ול-Google Sheets.
- כל חישובי התאריך, ימי השבוע, מניעת כפילויות וגלגול חצות מבוססים על אזור זמן **`Asia/Jerusalem`** (`src/utils/israelTime.ts`).
- ניתוב **Hash Routing (`/#/aquariums/:id`)** עם שמירת Deep-Link דרך מסך ההתחברות כדי שסריקת QR תעבוד מכל מצלמה ללא שגיאות `404` ב-GitHub Pages.

### 2. אימות, הרשמה, נעילת שמות והרשאות (Auth & RBAC)
- **הגבלת הרשמה חדשה ל-Microsoft 365 (`@m-yam.org.il`):** נאכף בשלוש שכבות — בממשק ההתחברות (`LoginPage`), ב-`AuthContext`, ובכללי האבטחה (`firestore.rules`). משתמשים קיימים, מנהלי Bootstrap (`mevohaki@gmail.com`, `rafaely@gmail.com`, `liel245@gmail.com`) ואנשי צוות מאושרים מראש ממשיכים להתחבר ללא הפרעה.
- **שמות בעברית בלבד + נעילת שם לתלמידים:** ברישום הראשוני נדרשים שם פרטי ושם משפחה בעברית בלבד ושנת סיום לימודים חובה (`2027–2032`, או שיוך `צוות` המוענק ע״י מנהל מערכת). לאחר השלמת ההרשמה (`profile_completed == true`), תלמידים **אינם יכולים לשנות את שמם** (נאכף ב-`firestore.rules`) — רק מורים ומנהלי מערכת יכולים לתקן שמות.
- **חובת קריאת מדריך שימוש בכניסה ראשונה:** כל משתמש חדש מופנה למדריך התפקיד שלו (`/#/guide`) ונדרש לאשר קריאה (`guide_acknowledged: true`) לפני כניסה ראשונה למערכת.
- **הגבלת תצוגת מדריכים לתלמידים:** תלמידים רואים רק את מדריך התלמיד; תורנים, מורים ומנהלים רואים את כל 4 המדריכים (כולל הדפסה).
- **מצב "צפייה כתפקיד" למנהל מערכת (QA והדרכה):** סרגל עליון המאפשר למנהל להחליף תצוגה חיה בין `מנהל מערכת`, `מורה`, `תורן` ו-`תלמיד` לבדיקות והדרכה.

### תפקידים והרשאות

| תפקיד | תווית במערכת | הרשאות עיקריות |
| --- | --- | --- |
| **Admin** | `מנהל מערכת` | שליטה מלאה ב-`/#/admin`, ניהול משתמשים/שכבות/צוות (`צוות`), אישור מראש (`preapproved_admins/teachers/duty`), הגדרת מספר האכלות יומי (1–5), עריכה/סגירה/פתיחה מחדש/שכפול אקווריומים, הדפסת QR מרוכזת, תיקון/מחיקת יומנים, הגדרות מערכת (Webhook מייל מיידי, טלוויזיה חכמה, תזכורות), מצב "צפייה כתפקיד" וייצוא CSV. |
| **Teacher** | `מורה` | צפייה בכל האקווריומים + סינון מהיר **`משויכים אליי`**, יצירה/עריכה/סגירה/פתיחה מחדש/שכפול אקווריומים, עריכת תפריט האכלה, הפעלת חובת בדיקת טמפרטורה וטווח תקין, טבלת מעקב יומי (`/#/daily`), דוחות עמידה (`/#/compliance`), תורנות, לוח מעבדה, תיקון שמות תלמידים וקבלת התראות מייל ופוש לאקווריומים המשויכים אליו. |
| **Duty** | `תורן` | גישה למסך תורנות סופ״ש וחגים (`/#/duty`) ולוח מצב מעבדה (`/#/board`), כרטיסי KPI לחיצים לסינון מהיר, תיעוד האכלה וטמפרטורה (כולל חלון חובה למילוי טמפרטורה) ודיווח תקלות — ללא עריכה/סגירה של אקווריומים. |
| **Student** | `תלמיד` | יצירת אקווריום חדש (חובה לבחור לפחות מורה מלווה אחד + צילום אקווריום), ניהול חברי קבוצה (לתלמיד אחראי), סריקת QR, תיעוד האכלות, ניקיון ומדידות טמפרטורה, צפייה בגרף טמפרטורות ודיווח תקלות עם צילום. |

### 3. ניהול אקווריומים, תפריטים, ימי ניקוי ושכפול מהיר
- **צילום חובה מרובע לכל אקווריום** (דחיסה אוטומטית בצד הלקוח + צפייה במסך מלא Lightbox).
- **תפריט האכלה מובנה ותקנון מזון מרוכז (`/#/admin/feeding`)** — עד 15 שורות (`מזון` + `כמות`) לכל אקווריום; למנהלי מערכת לשונית ייעודית המאפשרת לצפות ולערוך את כל המזונות ומספר ההאכלות היומי של כלל האקווריומים במסך אחד, ולאחד/לתקנן שמות מזון וכמויות בכל האקווריומים בלחיצה אחת.
- **מספר האכלות יומי (`1–5`)** הניתן להגדרה ע״י מנהל מערכת, עם מונה התקדמות יומי (לדוגמה `1/2`).
- **ימי האכלה נפרדים וימי ניקוי נפרדים** + סימון **`כולל שבתות וחגים`** (מוצג אוטומטית לתורנים).
- **תיעוד ניקיון עצמאי (`__clean`) בכל עת** — זמין לתלמידים ולצוות ישירות מכרטיס האקווריום (`/#/aquariums`) ומדף האקווריום (`/#/aquariums/:id`) גם בימים שאינם מוגדרים כימי ניקוי קבועים, ואינו מתנגש עם ספירת ההאכלות היומית.
- **מורים מלווים (`teacher_ids`)** — שדה חובה בעת פתיחת אקווריום ע״י תלמיד, מופיע בכרטיס, בתווית ה-QR, בטלוויזיה החכמה, ומנתב התראות תקלה ותזכורות ישירות למורה הרלוונטי.
- **שכפול אקווריום בקליק (`?duplicateFrom=`)** — מעתיק מיקום, תפריט האכלה, לוח זמנים והגדרות טמפרטורה לאקווריום חדש ופעיל עם קוד QR חדש.
- **סטטוס `פעיל` / `לא פעיל` (`closed`)** הניתן לשינוי ע״י מורים ומנהלים, וסינון מהיר **`משויכים אליי`** לתלמידים ומורים.

### 4. מדבקות QR להדפסה וסורק QR מובנה
- **סורק QR במצלמה** מובנה באפליקציה (`jsqr`) + תמיכה מלאה בסריקה ממצלמת הטלפון הרגילה.
- **תוויות הדפסה בגודל מדויק `8cm × 5cm`** (10 תוויות בדף A4 לאורך, יחיד ובמרוכז דרך [`PrintableQrPage.tsx`](./src/pages/PrintableQrPage.tsx) ו-[`BulkQrPrintView.tsx`](./src/pages/admin/BulkQrPrintView.tsx)):
  - קוד QR ברמת תיקון שגיאות `H` עם **לוגו מבואות ים מוטמע במרכז (`36×36`)**.
  - שם האקווריום, תלמידים, מורים, ימי האכלה (כולל `כולל שבתות וחגים`), ימי ניקוי, התראת **`מיכל שדורש בדיקת טמפרטורה`** עם שבירת שורה וטווח תקין (`dir="ltr"`), והוראת סריקה.
  - **קווי גזירה מקווקווים עם סמל מספריים (`✂`)** ושוליים דקים בין התוויות.

### 5. בקרת טמפרטורה, התראות חריגה, גרף 7/30 יום וייצוא CSV
- מורים ומנהלים יכולים לסמן **`מיכל שדורש בדיקת טמפרטורה`** ולהגדיר טווח תקין (`temp_min_c` / `temp_max_c`).
- **אכיפת מילוי חובה:** לא ניתן ללחוץ על אישור האכלה ללא מילוי טמפרטורה ב-°C (`AquariumDetailPage`), ובלחיצה מהירה ממסך **תורנות** או **האקווריומים שלי** נפתח חלון חובה (`TempCheckPromptModal`) להזנת הטמפרטורה עם חיווי חי.
- **התראות חריגה מיידיות:** מדידה מחוץ לטווח צובעת את המסך באדום ושולחת מיד התראת דחיפה ומייל למורים ולמנהלים.
- **גרף טמפרטורה אינטראקטיבי (7 / 30 יום)** במסך ההיסטוריה (`TemperatureChart.tsx`) עם רצועת טווח תקין בירוק + ייצוא **CSV מלא לנתוני טמפרטורה** (`AdminExportTab.tsx` / `csvExport.ts`).

### 6. דיווח תקלות עצמאי ושיתוף WhatsApp
- דיווח תקלה פועל בנפרד לחלוטין מתיעוד האכלה, תומך בתבניות תקלות נפוצות, תיאור חופשי וצילום מהמצלמה (`ReportIssueModal`).
- כפתור **שיתוף מהיר ל-WhatsApp** לתקלות דחופות (`whatsappShare.ts`).
- תקלות פתוחות באקווריומים שאינם מתוכננים להיום מוקפצות לראש טבלת המעקב היומית (`/#/daily`).

### 7. מסכי בקרה חיים: תורנות (`/#/duty`), לוח מעבדה (`/#/board`) וטלוויזיה חכמה (`/#/tv`)
- **תורנות סופ״ש וחגים (`/#/duty`):** 5 כרטיסי KPI לחיצים המשמשים ככפתורי סינון (**סה״כ לתורנות**, **טופלו היום**, **ממתינים להאכלה**, **תקלות פתוחות**, **משויכים אליי**), סינון לפי חדר, תגיות `דרושה בדיקת טמפרטורה`, ותיעוד האכלה וטמפרטורה בלחיצה.
- **לוח מעבדה (`/#/board`):** תצוגת חדרים חיה למשתמשים מחוברים (`תורן`, `מורה`, `מנהל`).
- **תצוגת טלוויזיה חכמה 4K (`/#/tv`, קריאה בלבד, ללא התחברות):**
  - ערכת נושא כהה בעלת ניגודיות גבוהה, שעון ישראל חי + גלגול תאריך אוטומטי בחצות, התאמת זום מובנית (`60%` כברירת מחדל לטלוויזיות חכמות + כפתורי `−`/`+` ופרמטר `?zoom=`), כפתור מסך מלא וסינון לפי חדר (`?room=`).
  - **תיבות חדרים קומפקטיות בעמודות אנכיות מימין לשמאל (`src/utils/tvLayout.ts`)**: כל חדר מוצג כתיבה מלבנית קומפקטית (`1×1`, `1×2`, `2×3`, `3×4` וכו׳) במקום שורה אופקית ארוכה, והתיבות נארזות בעמודות אנכיות מימין לשמאל עם רוחב כרטיס יחסי (`165px–280px`) לניצול מיטבי של מסך הטלוויזיה בכל רזולוציה וזום.
  - קוביות קומפקטיות המציגות שם אקווריום, **כל שמות התלמידים המשויכים**, **שם המורה המלווה** (מתעדכן אוטומטית בשינוי שם או שיוך ללא חשיפת אוסף `users`), סטטוס האכלה/ניקוי, תקלות פתוחות, וסטטוס טמפרטורה (**`טמפ׳ רצויה (חסר)`** בכתום, **ירוק** בטווח תקין, **אדום + אזהרה** בחריגה).
  - נשלט במתג `enable_tv_display` ב-**הגדרות מערכת** (ללא אפשרות כתיבה וללא חשיפת אימיילים/טוקנים).

### 8. PWA, התקנה למסך הבית והתראות דחיפה (Web Push — Android & iOS 16.4+)
- **מעקב התקנה למסך הבית (`pwaInstalled`, `lastStandaloneOpenAt`):** מציג פופ-אפ מותאם למערכת ההפעלה (Android / iOS) בכל כניסה מדפדפן רגיל עד להתקנה למסך הבית, וסטטוס התקנה לכל משתמש בטבלת המנהל.
- **התראות דחיפה מקצה לקצה (FCM):** בקשת הרשאה ידידותית ל-iOS (בלחיצת משתמש ישירה), שמירת מערך `fcmTokens` מרובה-מכשירים, ניקוי אוטומטי של טוקנים לא תקינים, ותזכורות יומיות אוטומטיות ב-**13:00 וב-15:00**.

### 9. מעבר שנת לימודים (Graduation Rollover) וניהול שכבות
- קיבוץ תלמידים לפי שנת סיום (`2027–2032`) + שכבת **`צוות`** למורים/מנהלים.
- השבתה/הפעלה מרוכזת של שכבה שלמה והעברת בעלות מרוכזת על אקווריומים פעילים בסוף שנה (`AdminUsersTab` / `AdminAquariumsTab`).

---

## מסכים ונתיבים (Hash Routes)

| נתיב | הרשאה | תיאור |
| --- | --- | --- |
| `/#/login` | ציבורי | התחברות ב-Microsoft 365 (`@m-yam.org.il` להרשמה חדשה) + כניסה לחשבונות קיימים (Google / אימייל וסיסמה) |
| `/#/tv` | ציבורי (קריאה בלבד) | לוח טלוויזיה חכמה בזמן אמת (נשלט ע״י `enable_tv_display`) |
| `/#/aquariums` | מחובר | רשימת אקווריומים, חיפוש, סינון לפי חדר/ייעוד/סטטוס/`משויכים אליי` וסורק QR |
| `/#/aquariums/new` | מחובר | פתיחת אקווריום חדש (או שכפול עם `?duplicateFrom=:id`) |
| `/#/aquariums/:id` | מחובר מורשה | מסך סריקת QR: תיעוד האכלה + טמפרטורה חובה + ניקיון + דיווח תקלה + שיתוף WhatsApp |
| `/#/aquariums/:id/edit` | מורשה עריכה | עריכת פרטי אקווריום, לוח זמנים, ימי ניקוי, תפריט, טווח טמפרטורה וצוות |
| `/#/aquariums/:id/qr` | מחובר מורשה | הדפסת תווית QR יחידה `8×5` ס״מ |
| `/#/aquariums/:id/history` | מחובר מורשה | היסטוריית טיפולים ותקלות + גרף טמפרטורות 7/30 יום |
| `/#/daily` | מורה / מנהל | טבלת מעקב יומי לפי תאריך (מותאמת גם ל-iOS Safari) + תקלות באקווריומים לא מתוכננים |
| `/#/duty` | תורן / מורה / מנהל | תורנות סופ״ש וחגים עם 5 כרטיסי KPI לחיצים ופופ-אפ טמפרטורה |
| `/#/board` | תורן / מורה / מנהל | לוח קיר חדרי המעבדה |
| `/#/compliance` | מורה / מנהל | דוח עמידה בטיפולים (7 / 30 יום) וייצוא CSV |
| `/#/guide` | מחובר | מדריך שימוש אינטראקטיבי והדפסה לפי תפקיד (מוגבל לתלמיד בלבד עבור תלמידים) |
| `/#/admin` | מנהל מערכת | פורטל ניהול מלא: סקירה, משתמשים ושכבות, אקווריומים והדפסת QR מרוכזת, **תפריטי האכלה ותקנון מזון (`/#/admin/feeding`)**, יומנים ותקלות, הגדרות וייצוא CSV |

---

## מבנה מסד הנתונים (Cloud Firestore Collections)

| אוסף | תיאור ושדות עיקריים | מדיניות אבטחה (`firestore.rules`) |
| --- | --- | --- |
| `users/{uid}` | פרופיל משתמש: `display_name`, `first_name`, `last_name`, `profile_completed`, `graduation_year` (`2027–2032` או `'צוות'`), `role`, `is_active`, `fcmTokens`, `notificationsEnabled`, `pwaInstalled`, `lastStandaloneOpenAt`, `guide_acknowledged` | יצירה ל-Microsoft 365 `@m-yam.org.il` או צוות מאושר מראש; שמות תלמידים נעולים לאחר `profile_completed`; פרטי לחלוטין (ללא גישה ללא התחברות). |
| `aquariums/{id}` | אקווריום: `code_or_name`, `location`, `purpose`, `photo_data_url`, `feeding_plan`, `schedule_days`, `cleaning_days`, `daily_feedings_count`, `needs_holiday_care`, `requires_temp_check`, `temp_min_c`, `temp_max_c`, `lead_student_id`, `member_ids`, `teacher_ids`, ושמות מוחזקים לטלוויזיה (`lead_student_name`, `member_names`, `teacher_names`) | קריאה לפי הרשאה + קריאה בלבד לאקווריומים פעילים ב-`/#/tv` כש-`enable_tv_display != false`; כתיבה למורשים בלבד. |
| `care_logs/{id}` | יומן האכלה/ניקוי (`{aqId}__{dateKey}`, האכלה נוספת, או `{aqId}__{dateKey}__clean`): `action_type`, `temperature_c`, `note`, `user_id`, `user_display_name`, `date_key`, `logged_at` | קריאה למורשים + קריאה בלבד לטלוויזיה; יצירה בלתי ניתנת לזיוף (`user_id == auth.uid`). |
| `issue_reports/{id}` | תקלות: `aquarium_id`, `description`, `photo_data_url`, `status` (`open`/`in_progress`/`resolved`), `reported_by_user_id`, `email_notified_at`, `resolution_note` | קריאה למורשים + תקלות פתוחות בלבד לטלוויזיה; עדכון סטטוס למורים/מנהלים. |
| `system_settings/default` | מדיניות מערכת, רשימות `preapproved_admins/teachers/duty`, מיקומים, ייעודים, תבניות תקלות, `instant_email_webhook_url`, `enable_daily_reminder_1300`, `enable_tv_display` | קריאה למחוברים; עריכה למנהלי מערכת בלבד. |
| `push_queue/{id}` | תור הודעות דחיפה ממוקדות (`recipient_uids`, `title`, `body`, `url`, `type`, `sent_at`) המעובד ע״י `push-dispatch.mjs` | יצירה למחוברים פעילים; עיבוד ע״י Admin SDK בלבד. |
| `system_reminder_runs/{dateKey}_{slot}` | סימון מניעת כפילויות יומית לתזכורות `1300` ו-`1500` | נגיש ל-Admin SDK בלבד. |

---

## התקנה, בנייה ופריסה (Build, Setup & Deployment)

### דרישות מקדימות
- **Node.js 20+** (ב-CI רץ Node 22) ו-**npm**.
- חשבון Firebase (`aquarium-management-syst-3d043`) + GitHub Pages (`Source: GitHub Actions`).

### פקודות פיתוח ובנייה מקומית

```bash
# התקנת תלויות
npm install

# הרצת שרת פיתוח מקומי (Vite)
npm run dev

# בדיקת טיפוסים מלאה (TypeScript strict)
npm run typecheck

# הרצת כל בדיקות היחידה והאבטחה (13 קבצי בדיקה, 102 טסטים)
npm test

# בניית גרסת ייצור סטטית ל-dist/
npm run build

# תצוגה מקדימה מקומית של גרסת הייצור
npm run preview
```

### משתני סביבה וסודות GitHub (`Settings -> Secrets and variables -> Actions`)

| סוד / משתנה | חובה? | שימוש |
| --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | חובה לאוטומציות | גישת Firebase Admin SDK עבור תזכורות 13:00/15:00, תור Web Push, גיבוי תקלות וגיבוי QR |
| `VITE_FIREBASE_VAPID_KEY` | חובה ל-Web Push | מפתח ציבורי (Web Push certificate) מ-Firebase Console → Cloud Messaging להרשמת מכשירי Android/iOS |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | חובה למיילים מתוזמנים | שליחת מיילי תזכורת 13:00/15:00 וגיבוי תקלות/QR |
| `VITE_FIREBASE_*` (7 משתנים) | אופציונלי | דריסת פרטי הפרויקט ב-`src/firebaseConfig.ts` (ברירת המחדל כבר מוגדרת ל-`aquarium-management-syst-3d043`) |
| `instant_email_webhook_url` *(בהגדרות המנהל ב-Firestore)* | מומלץ | כתובת Web App של [`scripts/google-apps-script-mailer.gs`](./scripts/google-apps-script-mailer.gs) לשליחת מייל חינמית תוך שניות |

### פריסת כללי אבטחה (`firestore.rules`)
- דרך Firebase Console: **Build → Firestore Database → Rules** → הדבקת תוכן [`firestore.rules`](./firestore.rules) → **Publish**.
- או דרך CLI: `firebase deploy --only firestore:rules,firestore:indexes --project aquarium-management-syst-3d043`.

---

## מערך הבדיקות (Automated Test Suite — 13 Suites / 102 Tests)

הפרויקט מאומת אוטומטית בכל בנייה ב-CI באמצעות **Vitest**:
- `tests/firestoreRulesAudit.test.ts` — אימות מבני ואבטחתי של `firestore.rules`
- `tests/hebrewRtlAudit.test.ts` — אימות עברית RTL מלאה ומניעת זליגת אנגלית לממשק
- `tests/permissionsAndBusinessLogic.test.ts` — הרשאות RBAC, תורנות, תפריט האכלה ולוגיקת עסקית
- `tests/israelTime.test.ts` — שעון ישראל (`Asia/Jerusalem`), ימי שבוע והזזת תאריכים
- `tests/newFeaturesUtils.test.ts` — טווחי טמפרטורה, שיתוף WhatsApp, ימי ניקוי ושכבות
- `tests/pushNotifications.test.ts` — תצורת FCM, תור דחיפה ואימות קישורים
- `tests/pwaInstall.test.ts` — זיהוי Android/iOS ומצב Standalone PWA
- `tests/dailyReminder.test.ts` — חלונות 13:00/15:00, מניעת כפילויות, סיכומי מורים/מנהלים ופוש לתלמידים
- `tests/issueAlerts.test.ts` — מיילי התראת תקלות ממוקדים
- `tests/qrPrintEmails.test.ts` — מיילי הדפסת QR לאקווריום חדש
- `tests/csvExport.test.ts` — ייצוא CSV עם UTF-8 BOM ונתוני טמפרטורה
- `tests/deepLink.test.ts` — שמירת יעד סריקת QR דרך מסך התחברות
- `tests/tvLayout.test.ts` — אריזת תיבות חדרים קומפקטיות בעמודות אנכיות מימין לשמאל ללוח הטלוויזיה החכמה (`/#/tv`)
