# Agent Handoff Document — Mevo'ot Yam Aquarium Management App (`handout.md`)

**Last Updated:** 2026-12-20 (`Asia/Jerusalem`)  
**Current Version:** `v1.13.1` (79 commits on `main`)  
**Repository:** `https://github.com/LielUziahu/aquarium_app` (`main` synced with `origin/main`)  
**Live App (GitHub Pages):** `https://lieluziahu.github.io/aquarium_app/`  
**Live Smart TV Wallboard (Read-Only, No Login):** `https://lieluziahu.github.io/aquarium_app/#/tv`

Use this document to resume work seamlessly from any remote or local environment.

---

## 1. Where We Stopped (Current Status)

The repository is in a **completely clean, verified, production-deployed state** with zero pending bugs, zero uncommitted work, and all automated checks passing:

- **TypeScript (`npm run typecheck`):** 0 errors (`tsc --noEmit`)
- **Tests (`npm test`):** 12/12 Vitest suites, **97/97 tests passing**
- **Production Build (`npm run build`):** Passes cleanly (`dist/` deployed via GitHub Actions on push to `main`)
- **Most Recently Completed Features (Dec 15–17, 2026):**
  1. **`v1.13.0` (`f384c5f`) — Admin Feeding Plans & Food Standardization Tab (`/#/admin/feeding`):**
     - New [`src/pages/admin/AdminFeedingTab.tsx`](./src/pages/admin/AdminFeedingTab.tsx) + `bulkStandardizeFoodAcrossAquariums` in [`src/services/aquariumsService.ts`](./src/services/aquariumsService.ts).
     - Lets System Managers view/edit all aquariums' feeding plans and daily feeding counts (`1–5`) inline, save single or all modified aquariums, and bulk-rename/standardize food names (and optionally amounts) across all matching aquariums in one click.
  2. **`v1.12.2` (`c16211e`) — Anytime Cleanup Button for Students:**
     - Students and staff can now click **`אישור ניקוי`** anytime directly on aquarium list cards ([`AquariumsListPage.tsx`](./src/pages/AquariumsListPage.tsx)) and on [`AquariumDetailPage.tsx`](./src/pages/AquariumDetailPage.tsx), even if no fixed `cleaning_days` are configured.
  3. **`v1.12.1` (`6d4bb0f`, `f9cc5f6`) — Complete Docs & Workspace Rule:**
     - Comprehensive [`README.md`](./README.md), full 78+ commit [`build_ver.md`](./build_ver.md), and always-on [`AGENTS.md`](./AGENTS.md) enforcing documentation sync on every commit.
  4. **`v1.12.0` (`6357a84`..`4289c68`) — Teacher Permissions Fix, Duty KPI Buttons, iOS Date Fix & Mandatory Teacher:**
     - Fixed out-of-scope `isTeacher()` inside `isAdminOrTeacher()` in `firestore.rules`.
     - Made all 4 Duty KPI cards clickable filter buttons + added **`משויכים אליי`** (Assigned to Me) filter on both Duty and Aquariums pages.
     - Fixed iOS Safari `<input type="date">` overflow on Daily Tracking.
     - Made selecting at least one supervising teacher mandatory when students create an aquarium.
  5. **`v1.11.0` (`c7939b0`..`8337128`) — QR Temp-Range Wrap & `@m-yam.org.il` Registration Gate:**
     - Fixed temperature range wrapping on both single (`PrintableQrPage.tsx`) and bulk (`BulkQrPrintView.tsx`) 8×5cm QR labels.
     - Restricted new user self-registration to **Microsoft 365 (`@m-yam.org.il`)** across UI, `AuthContext.tsx`, and `firestore.rules` (existing users & preapproved staff unaffected).

---

## 2. Live Production Connections & Credentials Architecture

| System | Details | Notes |
| --- | --- | --- |
| **Firebase Project** | `aquarium-management-syst-3d043` (Spark Plan, owner `mevohaki@gmail.com`) | Web config embedded in [`src/firebaseConfig.ts`](./src/firebaseConfig.ts) + [`.firebaserc`](./.firebaserc); overridable via `VITE_FIREBASE_*` env/secrets |
| **Permanent Bootstrap Super-Admins** | `mevohaki@gmail.com`, `rafaely@gmail.com`, `liel245@gmail.com` | Hardcoded in `src/types/models.ts` (`BOOTSTRAP_ADMIN_EMAILS`) and `firestore.rules` (`isBootstrapAdmin()`) |
| **Auth Providers** | Microsoft 365 (`microsoft.com`, primary), Google & Email/Password (existing accounts only) | New signups restricted to Microsoft 365 `@m-yam.org.il` or preapproved staff lists |
| **Free Instant Email Mailer** | Google Apps Script Web App (`scripts/google-apps-script-mailer.gs`) | Live URL stored in Firestore `system_settings/default.instant_email_webhook_url` (`.../exec`, verified working with `credentials: 'omit'`) |
| **Web Push (FCM)** | Android & iOS 16.4+ Home Screen PWA | Uses `VITE_FIREBASE_VAPID_KEY` GitHub Secret + `public/firebase-messaging-sw.js` + `push_queue` + `scripts/push-dispatch.mjs` |
| **GitHub Actions (5 Workflows)** | `deploy.yml` (Pages CI/CD), `daily-reminder.yml` (13:00 & 15:00 IST/IDT), `push-dispatch.yml` (5m), `issue-alerts.yml` (5m SMTP fallback), `qr-print-emails.yml` (5m SMTP fallback) | Secrets configured in GitHub Repo Settings (`FIREBASE_SERVICE_ACCOUNT_JSON`, `SMTP_*`, `VITE_FIREBASE_VAPID_KEY`) |

### Daily Reminder Schedule & Targeting (`scripts/daily-reminder.mjs`)
- Runs at **13:00** and **15:00** Israel Time (`Asia/Jerusalem`), tolerating up to 59m GitHub Actions cron jitter (`13–14` → `1300` slot, `15–16` → `1500` slot) with per-day Firestore deduplication in `system_reminder_runs/{dateKey}_{slot}`.
- **Admin:** Email + Push for **all** untreated tanks & open issues.
- **Teacher:** Personalized Email + Push only for **assigned tanks** (`teacher_ids`).
- **Student:** Personalized Push only for **assigned tanks** (`lead_student_id` / `member_ids`) with pending feeding or cleaning.

---

## 3. Repository & Codebase Map

- **Entry & Routing:** [`src/App.tsx`](./src/App.tsx) (HashRouter, onboarding name/year gate, mandatory user-guide gate, route guards), [`src/contexts/AuthContext.tsx`](./src/contexts/AuthContext.tsx) (auth + Admin "View As Role" preview switcher).
- **Main Pages (`src/pages/`):**
  - `LoginPage.tsx` — Microsoft 365 primary sign-in + legacy account fallback
  - `AquariumsListPage.tsx` — Cards, filters, **`משויכים אליי`**, QR scanner, quick care + temp prompt modal, quick anytime cleanup button
  - `AquariumFormPage.tsx` — Create/edit/duplicate (`?duplicateFrom=`) aquarium, mandatory photo, mandatory teacher for students, cleaning days, temp check + bounds, admin daily feedings count (`1–5`)
  - `AquariumDetailPage.tsx` — QR landing page, feeding confirmation (blocks OK when `requires_temp_check` & empty temp), anytime cleaning card, independent malfunction report + WhatsApp share
  - `AquariumHistoryPage.tsx` — Full care/issue log history + 7/30-day SVG `TemperatureChart`
  - `PrintableQrPage.tsx` — Single `8cm × 5cm` printable QR label
  - `DailyTrackingPage.tsx` — Teacher/Admin date-navigable daily tracking table (iOS Safari date-input safe)
  - `DutyTrackingPage.tsx` — Weekend/holiday duty page with 5 clickable KPI filter cards + `TempCheckPromptModal`
  - `LabBoardPage.tsx` — Authenticated live room board (`/#/board`)
  - `TvDisplayPage.tsx` — Standalone read-only 4K Smart TV wallboard (`/#/tv`, `zoom: 0.6` default + `−`/`+`, full-height wrapper, student & teacher names, color-coded temp status)
  - `ComplianceReportPage.tsx` — 7/30-day compliance report + CSV export
  - `UserGuidePage.tsx` — Interactive/printable Hebrew role guides (`/#/guide`; students see student guide only; staff/duty see all 4)
- **Admin Portal (`src/pages/admin/`):**
  - `AdminPortalPage.tsx` & `adminTypes.ts` — 7 tabs: `overview`, `users`, `aquariums`, `feeding`, `logs`, `settings`, `export`
  - `AdminFeedingTab.tsx` — All-aquariums inline food editor + bulk food name/amount standardization
  - `AdminAquariumsTab.tsx` + `BulkQrPrintView.tsx` — Aquarium override management + 10-per-A4 bulk `8cm × 5cm` QR printing
  - `AdminUsersTab.tsx` — Roles, preapproved lists, graduation cohorts (`2027–2032` + `'צוות'`), PWA install badges, rollover helpers
  - `AdminSettingsTab.tsx` — System policies, rooms/purposes/issue presets, instant email webhook + test button, Smart TV toggle + link copy, Web Push status
  - `AdminLogsTab.tsx` & `AdminExportTab.tsx` — Log/issue editing & UTF-8 BOM CSV exports (including temperature CSV)
- **Services (`src/services/`):** `aquariumsService.ts`, `careLogsService.ts`, `issuesService.ts`, `usersService.ts`, `settingsService.ts`, `permissions.ts`, `pushNotificationsService.ts`, `instantEmailService.ts`, `errors.ts`.
- **Automation Scripts (`scripts/`):** `daily-reminder.mjs`, `issue-alerts.mjs`, `qr-print-emails.mjs`, `push-dispatch.mjs`, `fcm-push.mjs` (each with a matching `.d.mts` TypeScript declaration), plus `google-apps-script-mailer.gs`.
- **Tests (`tests/`):** 12 Vitest files covering 97 assertions (rules audit, Hebrew/RTL audit, RBAC, Israel time, CSV, deep link, push, PWA, daily reminder, issue alerts, QR emails, new feature utils).

---

## 4. Critical Constraints & Known Gotchas (Read Before Editing!)

1. **Mandatory Documentation Rule ([`AGENTS.md`](./AGENTS.md)):**
   - **On EVERY commit**, you MUST update [`build_ver.md`](./build_ver.md) (backfill any previous placeholder hash with its real short SHA + add the new entry) AND update [`README.md`](./README.md) whenever features, roles, routes, rules, workflows, build steps, or connections change. Stage and commit them together.
2. **100% Hebrew RTL UI (`lang="he" dir="rtl"`):**
   - Zero untranslated English UI strings. Track name strictly **`המגמה לחקלאות ימית`**. Verified by `tests/hebrewRtlAudit.test.ts`.
   - Always put numeric/temperature ranges like `20°C–24°C` inside their own `dir="ltr"` span with **no Hebrew text inside the same `dir="ltr"` span** (prevents Unicode bidi scrambling).
3. **`firestore.rules` Constraints & Deployment:**
   - Always keep rules within Firebase's compiler scope/complexity limit: do **not** add lots of top-level helper functions at database scope; place collection-specific validators inside their `match` blocks and avoid unrolled loops (`Range5`).
   - Always delegate `firestore.rules` edits to `firestore-rules-author` if that specialist subagent is available.
   - Never expose `users`, `system_settings`, or `push_queue` to unauthenticated reads. The Smart TV (`/#/tv`) displays student/teacher names via cached fields (`lead_student_name`, `member_names`, `teacher_names`) on `aquariums/{id}` kept synced by `aquariumsService.ts` and `usersService.ts`.
   - When deploying rules via CLI on `aquarium-management-syst-3d043`, if Firebase returns `HTTP 409 Release projects/aquarium-management-syst-3d043/releases/cloud.firestore already exists`, publish `firestore.rules` via Firebase Console → Firestore Database → Rules → Publish.
   - **Important:** Confirm the latest `firestore.rules` (especially commit `6357a84` fixing `isAdminOrTeacher()`, `8337128` restricting registration to `@m-yam.org.il`, and `c6bede1` locking student names) is published in Firebase Console whenever rules are modified!
4. **Keep Both QR Print Templates in Sync:**
   - Single-label printing is in [`src/pages/PrintableQrPage.tsx`](./src/pages/PrintableQrPage.tsx); multi-label A4 bulk printing is in [`src/pages/admin/BulkQrPrintView.tsx`](./src/pages/admin/BulkQrPrintView.tsx). Any QR layout change (`8cm × 5cm`, embedded 36×36 logo, crop lines, fields) MUST be applied to **both** files.
5. **Avoid Circular Imports Between `usersService.ts` and `aquariumsService.ts`:**
   - `usersService.ts` intentionally uses dynamic `import('./aquariumsService')` to call `syncUserDisplayNameOnAquariums`. Do not replace this with a top-level static import or `issuesService.ts` / `InFlightActionGuard` will fail at module initialization.
6. **Keep `scripts/*.d.mts` Synced with `scripts/*.mjs`:**
   - `npm run typecheck` (`tsc --noEmit`) checks tests importing from `scripts/*.mjs` via their `.d.mts` declarations. Always update the `.d.mts` file when changing exports in any `.mjs` script.

---

## 5. Quick Verification Commands (For Any Remote Machine)

```bash
npm ci               # Clean install dependencies
npm run typecheck    # Strict TypeScript check (must pass with 0 errors)
npm test             # All 12 Vitest suites / 97 tests (must pass 100%)
npm run build        # Production bundle to dist/ (must succeed cleanly)
```

For headless/remote Firebase CLI operations, authenticate via `FIREBASE_TOKEN` or `GOOGLE_APPLICATION_CREDENTIALS` and pass `--non-interactive --project aquarium-management-syst-3d043`.
