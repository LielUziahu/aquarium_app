# Software Specification: Aquarium & Maintenance Management System

**Organization:** Aquaculture Track, Mevo'ot Yam (מגמת חקלאות ימית, מבואות ים)

**Document Date:** December 6, 2026

**Target Platform:** Web Application (Mobile-First for Field Use, Desktop-Friendly for Dashboards & Admin)

**Deployment & Backend Stack:** GitHub Pages (Static Frontend) + Google Firebase (Authentication & Cloud Firestore)

## 1. Executive Summary & Core Objectives

Build a web application that enables aquaculture students and teachers to manage aquariums, log daily feedings and treatments via QR code scanning with a quick confirmation flow, report tank malfunctions independently, and provide teachers with a real-time daily status dashboard.

The system must also include a dedicated **Admin Interface** for system administrators (`mevohaki@gmail.com` and Rafi) to manage users, roles, aquariums, issue resolution, audit logs, system settings, and data exports.

## 2. CRITICAL UI, Language & RTL Requirements

> **Mandatory Directive for AI Agent:** Although this specification is written in English, **100% of the end-user application interface must be in Hebrew**.

* **Language:** Every visible label, button, navigation item, form field, table header, placeholder, alert, error message, confirmation toast, and printable QR sheet must be written in clear, natural **Hebrew** (`lang="he"`).

* **Directionality (RTL):** The root document and all components must strictly enforce Right-to-Left layout (`dir="rtl"`).

* **Alignment:** All text, headings, form labels, inputs, table columns, and lists must be **right-aligned** (`text-align: right`), with layout flow, navigation bars, sidebars, modals, and directional icons mirrored for RTL.

* **Responsiveness:**

  * **Mobile-first:** Optimized for fast one-handed operation after scanning a QR code on a smartphone.

  * **Desktop-friendly:** Optimized for teachers and admins viewing multi-column daily tracking tables and admin management panels.

* **Timezone:** All date calculations, "today" checks, and weekly schedule matching must strictly use **Israel Time (`Asia/Jerusalem`)**.

## 3. Technical Architecture: GitHub Pages + Google Firebase

### 3.1 Frontend Hosting (GitHub Pages)

* Build as a Single Page Application (SPA) (e.g., React + Vite + Tailwind CSS, or clean modular vanilla JS) configured for static deployment to **GitHub Pages** (`base: './'` or repository subpath).

* **Mandatory Hash Routing for QR Codes:** Use **Hash Routing** (`/#/aquariums/:id`, `/#/daily`, `/#/admin`, `/#/login`) instead of HTML5 History pushState paths. This guarantees that scanning a physical QR code on any mobile device always resolves directly to the application without GitHub Pages returning a `404` error.

* **QR Code URL Format:** Generate full absolute URLs using the deployed GitHub Pages base URL + hash route (e.g., `https://<username>.github.io/<repo>/#/aquariums/<aquariumId>`).

### 3.2 Backend & Authentication (Google Firebase — Spark Free Tier)

* **Firebase Project Owner Account:** `mevohaki@gmail.com` (Firebase config keys stored in a clean `firebaseConfig.js` module so the owner can paste their Firebase project credentials directly).

* **Authentication (`Firebase Auth`):**

  * Enable **Google Sign-In** (`GoogleAuthProvider`) as the primary 1-tap login method, with Email/Password supported as an optional fallback.

  * Configure persistent local auth state (`browserLocalPersistence`) so students remain logged in across QR scans on their phones.

* **Database (`Cloud Firestore`):**

  * Use real-time Firestore listeners (`onSnapshot`) on the Teacher Daily Tracking Table and Admin Dashboard so newly logged treatments and malfunction reports appear live without manual page refreshes.

  * Enforce all Role-Based Access Control (RBAC) via **Firestore Security Rules** (`firestore.rules` included in the repository).

## 4. Authentication, User Roles & Permissions (RBAC)

### Authentication & Deep-Link Preservation

* Users must sign in with their Google account to access the system.

* **Deep-Link Preservation:** If an unauthenticated user scans an aquarium QR code (`/#/aquariums/:id`), store the target route before redirecting to `/#/login`, and immediately navigate back to `/#/aquariums/:id` upon successful Google Sign-In.

* **Admin Bootstrap Rule:** On first login, if the authenticated user's email is `mevohaki@gmail.com` (or pre-listed in an `admin_emails` config/Firestore bootstrap rule), automatically provision their user document with `role: 'admin'`. All other new users default to `role: 'student'` until promoted by an Admin.

* Every recorded action (feeding, treatment, malfunction report, edit, closure) must automatically record the authenticated user's UID, display name, and exact server timestamp (`serverTimestamp()`).

### Roles & Access Matrix

Enforce all permissions in **Firestore Security Rules** as well as in the UI.

| Role | Hebrew Label | Core Permissions | 
| ----- | ----- | ----- | 
| **Admin** *(`mevohaki@gmail.com` & Rafi)* | `מנהל מערכת` | Full system access. Manages all users and role assignments, edits/closes/reopens any aquarium, modifies group assignments, resolves issues, corrects/deletes erroneous logs, configures system rules, and exports data. | 
| **Teacher** | `מורה` | Creates aquariums, views **all** aquariums and the Daily Tracking Table, logs feeding/treatment on **any** aquarium, updates details, closes any aquarium, and views/manages malfunction reports. | 
| **Lead Student** | `תלמיד אחראי` | Creates an aquarium, sets its details and treatment schedule, assigns additional students to their aquarium, updates contents/details, logs treatments/issues, and closes their own aquarium. | 
| **Group Member** | `תלמיד בקבוצה` | Logs feedings/treatments and reports malfunctions **only** for aquariums to which they are assigned. Cannot close the aquarium. | 

## 5. Admin Interface Specification (For `mevohaki@gmail.com` & Rafi)

Create a dedicated, RTL Hebrew Admin Portal (`/#/admin`) accessible exclusively to users with `role == 'admin'`.

### Admin Modules

1. **Admin Overview Dashboard (`לוח בקרה למנהל`)**

   * High-level KPI cards: Total Active Aquariums, Today's Completion Rate, Open/Unresolved Malfunctions, Pending Treatments Today, Total Active Users by Role.

   * Live feed of recent malfunctions and recent system activity.

2. **User & Role Management (`ניהול משתמשים והרשאות`)**

   * Searchable, filterable list of all registered users (Name, Google Email, Role, Assigned Aquariums, Active Status).

   * Assign or change roles (`תלמיד` / `מורה` / `מנהל מערכת`)—allowing `mevohaki@gmail.com` to promote Rafi to `מנהל מערכת` (`admin`) and assign teachers to `מורה` (`teacher`).

   * Pre-whitelist emails (e.g., Rafi's email) so they receive `admin` or `teacher` rights immediately upon their first Google Sign-In.

   * Deactivate or reactivate user accounts.

3. **Global Aquarium & Group Management (`ניהול אקווריומים וקבוצות`)**

   * View all active and closed aquariums with filters (status, purpose, lead student, open issues).

   * Override any aquarium's details, schedule, Lead Student, or group members (add/remove students from any group).

   * Force-close or reopen archived aquariums if closed by mistake.

   * **Bulk QR Code Generator & Print Sheet:** Select multiple aquariums and generate a print-ready RTL grid of QR labels with aquarium names/IDs.

4. **Logs, Issue Resolution & Error Correction (`יומן פעילות, תקלות ותיקונים`)**

   * Full filterable audit table of all Care Logs and Malfunction Reports across all dates and aquariums.

   * Mark malfunction reports as `פתוחה` (Open) / `בטיפול` (In Progress) / `טופלה` (Resolved) with resolution notes and resolver timestamp.

   * Edit or delete erroneous treatment logs (e.g., accidental clicks) while recording an audit trail (`updated_by_admin_id`) of the adjustment.

5. **System Configuration (`הגדרות מערכת`)**

   * Manage configurable policy toggles stored in Firestore (`system_settings/default`):

     * *Student Visibility:* Restrict students to assigned aquariums only vs. read-only view of all aquariums.

     * *Group Member Editing:* Allow/disallow non-lead group members to edit aquarium details.

     * *Lead Student Member Removal:* Allow/disallow Lead Students to remove members from their group.

   * Manage preset dropdown lists: Aquarium Purposes (e.g., `ניסוי`, `תצוגה`), Action Types (e.g., `האכלה`, `טיפול`), and Quick Malfunction Presets (`אין אוויר`, `אין מים`, `המשאבה לא עובדת`).

   * Reminder Settings placeholder/toggle: Configure optional 13:00 daily reminder rules for untreated scheduled aquariums.

6. **Data Export (`ייצוא נתונים`)**

   * One-click UTF-8 (BOM-encoded for Hebrew compatibility in Excel and Google Sheets) CSV export of Aquariums, Daily Care Logs, and Malfunction Reports filtered by date range.

## 6. Core Functional Requirements

### 6.1 Aquarium Creation & Management

* **Creation Form Fields:**

  * Aquarium Name / Identifier (`שם / מזהה אקווריום`)

  * Short Description (`תיאור קצר`)

  * Purpose (`ייעוד` — e.g., Experiment `ניסוי` or Display `תצוגה`)

  * Contents (`תכולה` — what organisms/items are kept inside)

  * Lead Student (`תלמיד אחראי`)

  * Additional Authorized Students (`תלמידים נוספים בקבוצה` — selectable from registered users)

  * Scheduled Treatment Days (`ימי טיפול בשבוע` — multi-select Sunday through Saturday; weekly frequency is automatically calculated from selected days)

  * Required Action Type (`סוג פעולה נדרשת` — e.g., Feeding, Treatment)

* **QR Code Generation:** Immediately upon saving a new aquarium, generate a unique, persistent QR code pointing to `/#/aquariums/:id`, with a clean printable view (`/#/aquariums/:id/qr`) so it can be printed and affixed to the physical tank.

* **Updates:** Authorized users can edit the description, contents, and scheduled treatment days as activities evolve; changes immediately apply to future scheduling.

* **Relational Integrity:** Preserve explicit links between each aquarium, its assigned users (`lead_student_id` and `member_ids`), and all historical care/issue logs.

### 6.2 QR Scanning & Treatment Logging Flow

1. **Scan:** User scans the tank's QR code via native phone camera -> opens `/#/aquariums/:id` (preserving destination across Google login if needed).

2. **Status Display:** Shows aquarium name, key details, today's required action, and current daily status (computed using Israel Time `Asia/Jerusalem`).

   * **Double-Feeding Prevention:** If feeding/treatment has already been logged today, display a prominent Hebrew warning banner (e.g., `"כבר בוצעה האכלה/טיפול היום על ידי [שם] בשעה [שעה]"`) to prevent duplicate feeding.

3. **Action Confirmation:** Display a clear, high-contrast confirmation button (e.g., `"אישור האכלה"` or `"אישור טיפול"`). Scanning alone NEVER logs an action—the user must explicitly tap the confirm button.

4. **Optional Note:** Provide an optional text input for notes so routine care remains fast (1-tap confirmation).

5. **Save & Sync:**

   * Persist aquarium ID, action type, user UID/name, `serverTimestamp()`, `date_key` (`YYYY-MM-DD` in Israel Time), and optional note.

   * Prevent duplicate submissions caused by rapid double-taps or retries (disable button during submission + deterministic/idempotency check).

   * On success: show a clear Hebrew confirmation toast and immediately update the aquarium's shared status and the Daily Tracking Table in real time.

   * On failure: display a clear Hebrew error alert with a `"נסה שוב"` (Retry) button.

   * Status is **aquarium-wide**: once any authorized member logs today's treatment, all group members and teachers see it as completed.

### 6.3 Independent Malfunction / Issue Reporting

* Accessible directly on the aquarium screen (`/#/aquariums/:id`).

* Allows selecting common presets (e.g., `"אין אוויר"`, `"אין מים"`, `"המשאבה לא עובדת"`) and/or typing a free-text description.

* **Decoupled from Treatment:**

  * A user must be able to report a malfunction **without** completing or confirming a treatment.

  * Treatment status and malfunction status must be stored and rendered **independently** (e.g., a tank can simultaneously show `"האכלה בוצעה"` AND an active red badge `"תקלה: אין אוויר"`).

* Saved with reporter name, user UID, and `serverTimestamp()`, and immediately surfaced prominently in the Teacher Daily Table and Admin Panel via real-time Firestore sync.

### 6.4 Daily Tracking Table (Teacher & Admin View)

* Lists all **active** aquariums scheduled for feeding/treatment on the selected date (defaults to today in Israel Time `Asia/Jerusalem`).

* Updates live in real time via Firestore listeners so teachers see midday progress immediately.

* Clearly distinguishes completed tanks vs. pending tanks (`ממתין לטיפול`).

* **Required Columns (Right-to-Left order):**

  1. Aquarium Name / ID (`זיהוי אקווריום`)

  2. Short Description (`תיאור קצר`)

  3. Lead Student / Group (`אחראי / קבוצה`)

  4. Required Action (`פעולה נדרשת`)

  5. Treatment Status (`מצב ביצוע` — Done / Pending)

  6. Completed By & Time (`מבצע ושעה`)

  7. Malfunction Reports & Notes (`תקלות והערות`)

* **Unscheduled Tank Malfunction Visibility Rule:** If an active (`open` or `in_progress`) malfunction is reported on an aquarium that is **not** scheduled for treatment on the selected date, it MUST still be visibly highlighted for the teacher (pinned in a prominent `"אקווריומים לא מתוכננים להיום עם תקלה פתוחה"` section above the table) so no malfunction is ever missed.

### 6.5 Closing an Aquarium & History Retention

* Authorized users (Admin, Teacher, or the tank's Lead Student) can close an aquarium.

* Upon closure:

  * Status changes to `closed` with a `closed_at` timestamp.

  * Immediately removed from daily scheduled treatment lists.

  * Full historical logs (treatments and issues) remain preserved in read-only history.

  * Scanning the old QR code displays a clear Hebrew notice stating that the aquarium/activity is closed (preventing new routine logs).

* Starting a new experiment in the same physical tank requires creating a **new aquarium record** with a **new QR code** to keep experiment histories strictly separated.

## 7. Required Screens / Hash Routes

1. **Login Screen (`/#/login`)** — Hebrew RTL Google Sign-In screen with deep-link redirect support.

2. **Aquariums List (`/#/aquariums`)** — Role-filtered list of active/closed aquariums with search and status badges.

3. **Create / Edit Aquarium (`/#/aquariums/new`, `/#/aquariums/:id/edit`)** — Form for metadata, group assignments, and weekly schedule.

4. **Printable QR Code View (`/#/aquariums/:id/qr`)** — Print-optimized Hebrew label showing Aquarium Name, ID, Lead Student, and QR Code.

5. **QR Scan & Action Screen (`/#/aquariums/:id`)** — Mobile-optimized status view, double-feed alert, 1-tap treatment confirmation, optional note, and independent malfunction report form.

6. **Teacher Daily Tracking Table (`/#/daily`)** — Date picker, completion summary, real-time RTL tracking table, and unscheduled open-issues banner.

7. **Aquarium History (`/#/aquariums/:id/history`)** — Chronological log of all treatments, notes, and malfunctions.

8. **Admin Portal (`/#/admin`)** — Multi-tab management console for `mevohaki@gmail.com` & Rafi (Dashboard, Users & Roles, Aquariums & Bulk QR, Logs & Issue Resolution, Settings, Export).

## 8. Firestore Collections & Security Rules Structure

```
users/{uid}
- uid (string, Firebase Auth UID)
- display_name (string, required)
- email (string, required)
- role (enum: 'admin' | 'teacher' | 'student') // 'mevohaki@gmail.com' auto-assigned 'admin'
- is_active (boolean, default: true)
- created_at (timestamp)

aquariums/{aquariumId}
- id (string)
- code_or_name (string, required)
- description (text)
- purpose (string) // e.g., 'ניסוי', 'תצוגה'
- contents (text)
- lead_student_id (string -> users.uid)
- member_ids (array<string>) // includes lead_student_id + assigned group member UIDs
- schedule_days (array<number>) // 0=Sun .. 6=Sat
- action_type (string) // e.g., 'האכלה', 'טיפול'
- status (enum: 'active' | 'closed', default: 'active')
- created_at (timestamp)
- closed_at (timestamp | null)

care_logs/{logId}
- id (string)
- aquarium_id (string)
- user_id (string)
- user_display_name (string)
- action_type (string)
- date_key (string) // 'YYYY-MM-DD' in Asia/Jerusalem timezone
- performed_at (timestamp)
- note (string | null)
- updated_by_admin_id (string | null)

issue_reports/{issueId}
- id (string)
- aquarium_id (string)
- reported_by_user_id (string)
- reported_by_name (string)
- description (string, required)
- reported_at (timestamp)
- status (enum: 'open' | 'in_progress' | 'resolved', default: 'open')
- resolved_by_user_id (string | null)
- resolved_at (timestamp | null)
- resolution_note (string | null)

system_settings/default
- students_view_all_aquariums (boolean, default: false)
- group_members_can_edit_aquarium (boolean, default: false)
- lead_student_can_remove_members (boolean, default: true)
- enable_daily_reminder_1300 (boolean, default: false)
- preapproved_admins (array<string>, default: ['mevohaki@gmail.com'])
- preapproved_teachers (array<string>, default: [])

```

### Firestore Security Rules (`firestore.rules`) Requirements

* **Users Collection:** Users can read/create their own profile (only allowed `role == 'admin'` on creation if `request.auth.token.email == 'mevohaki@gmail.com'` or in `preapproved_admins`; all others restricted to `role == 'student'`). Only `admin` users can update another user's `role` or `is_active` status.

* **Aquariums Collection:** Authenticated users can read based on role/settings; `admin`, `teacher`, or `lead_student_id` can update/close; only `admin` can delete.

* **Care Logs Collection:** `admin`, `teacher`, or users listed in the aquarium's `member_ids` can create logs (only when aquarium `status == 'active'`). Only `admin` can edit or delete existing care logs.

* **Issue Reports Collection:** `admin`, `teacher`, or users in `member_ids` can create reports. `admin` and `teacher` can update report status (`open` -> `resolved`).

## 9. Deployment Setup Checklist (Included in Repo `README.md`)

The AI agent must include a clear step-by-step setup guide in the repository `README.md` covering:

1. Creating a free Firebase project under `mevohaki@gmail.com` at `console.firebase.google.com`.

2. Enabling **Authentication -> Google Sign-In** (and adding the `<username>.github.io` domain to Firebase Authorized Domains).

3. Enabling **Cloud Firestore** and pasting the generated `firestore.rules`.

4. Pasting the Firebase Web App config object into `src/firebaseConfig.js`.

5. Enabling **GitHub Pages** in the GitHub repository settings (`Settings -> Pages`) so the live URL is active and ready for QR printing.

## 10. Acceptance Criteria (QA Test Plan)

Before marking v1 complete, verify the following end-to-end scenarios using **1 Admin (`mevohaki@gmail.com`), 1 Teacher, and 2 Students**:

1. **RTL & Hebrew Check:** Every screen, table, form, modal, toast, and printed QR label renders in Hebrew, aligned right, flowing right-to-left on both mobile and desktop.

2. **GitHub Pages + Firebase Auth & Bootstrap:**

   * Signing in with `mevohaki@gmail.com` automatically grants full `Admin` access (`/#/admin`).

   * Scanning a QR code (`/#/aquariums/:id`) while logged out redirects to Google Sign-In and returns directly to `/#/aquariums/:id` without any GitHub Pages 404 errors.

3. **Setup & Group Permissions:**

   * Student A creates an aquarium, sets treatment days, gets a printable QR code, and assigns Student B.

   * Both Student A and Student B can log treatments on that aquarium.

   * An unassigned student is blocked from logging treatments (enforced by both UI and `firestore.rules`).

   * A Teacher and an Admin can view and log treatments on any aquarium.

4. **QR Scan & Double-Feed Protection:**

   * Clicking Confirm logs the user's name and timestamp and immediately updates the Daily Table in real time.

   * Re-scanning the same QR code on the same day displays a clear Hebrew warning that feeding/treatment was already completed today.

5. **Independent Malfunction Reporting:**

   * Reporting `"אין אוויר"` without confirming treatment saves the report and displays it prominently in the Teacher's Daily Table.

   * Reporting a malfunction on an aquarium **not scheduled for today** still surfaces visibly in the Teacher's Daily Table and Admin Panel.

   * Treatment status and malfunction status display separately without overwriting each other.

6. **Updates & Closure:**

   * Editing contents and treatment days updates future daily schedules.

   * Closing the aquarium (by Lead Student, Teacher, or Admin) removes it from active daily schedules while preserving its history.

   * Scanning the closed aquarium's QR code displays a "Closed Activity" Hebrew notice.

7. **Admin Interface (`mevohaki@gmail.com` & Rafi):**

   * Admin can promote Rafi to Admin and teachers to Teacher; non-admins cannot access `/#/admin` or escalate roles.

   * Admin can reassign group members, mark an open malfunction as resolved, correct/delete an erroneous care log, toggle system settings, and export Hebrew CSV data cleanly.