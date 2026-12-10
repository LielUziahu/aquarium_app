import type { Timestamp } from 'firebase/firestore';

export const BOOTSTRAP_ADMIN_EMAIL = 'mevohaki@gmail.com';
export const BOOTSTRAP_ADMIN_EMAILS: readonly string[] = [
  'mevohaki@gmail.com',
  'rafaely@gmail.com',
  'liel245@gmail.com',
];

export const DEFAULT_AQUARIUM_PURPOSES: readonly string[] = [
  'תצוגה',
  'עבודת גמר',
  'ביוחקר',
  'ניסוי',
];

export const DEFAULT_ACTION_TYPE = 'האכלה';
export const CLEANING_ACTION_TYPE = 'ניקוי';

export const DEFAULT_AQUARIUM_LOCATIONS: readonly string[] = [
  'אולם מספר 1',
  'אולם ים תיכון',
  'אולם טרופי',
  'חדר ניסויי אלמוגים',
  'חוות אלמוגים',
  'חדר מדוזות',
  'חממת אלמוגים',
  'חדר ניסויים 1',
  'חדר ניסויים 2',
  'חצר מזרחית',
  'חצר מערבית',
  'מעבדה',
  'חדר אצות',
];

export const MAX_DAILY_FEEDINGS = 5;
export const DAILY_FEEDINGS_OPTIONS = [1, 2, 3, 4, 5] as const;

export const GRADUATION_YEARS = [2027, 2028, 2029, 2030, 2031, 2032] as const;
export const STAFF_GRADUATION_YEAR = 'צוות' as const;
export type GraduationYear =
  | (typeof GRADUATION_YEARS)[number]
  | typeof STAFF_GRADUATION_YEAR;

export type UserRole = 'admin' | 'teacher' | 'duty' | 'student';
export type AquariumStatus = 'active' | 'closed';
export type IssueStatus = 'open' | 'in_progress' | 'resolved';
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const ROLE_LABELS_HE: Record<UserRole, string> = {
  admin: 'מנהל מערכת',
  teacher: 'מורה',
  duty: 'תורן',
  student: 'תלמיד',
};

export const AQUARIUM_STATUS_LABELS_HE: Record<AquariumStatus, string> = {
  active: 'פעיל',
  closed: 'סגור',
};

export const ISSUE_STATUS_LABELS_HE: Record<IssueStatus, string> = {
  open: 'פתוחה',
  in_progress: 'בטיפול',
  resolved: 'טופלה',
};

export interface User {
  uid: string;
  display_name: string;
  first_name?: string;
  last_name?: string;
  profile_completed?: boolean;
  graduation_year?: GraduationYear | null;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: Timestamp | null;
  fcmTokens?: string[];
  notificationsEnabled?: boolean;
  lastTokenUpdate?: Timestamp | null;
  pwaInstalled?: boolean;
  lastStandaloneOpenAt?: Timestamp | null;
  guide_acknowledged?: boolean;
}

export type PushNotificationType =
  | 'task_assigned'
  | 'issue_alert'
  | 'temp_alert'
  | 'daily_reminder'
  | 'new_aquarium';

export interface PushQueueItem {
  id: string;
  recipient_uids: string[];
  title: string;
  body: string;
  url: string;
  type: PushNotificationType;
  aquarium_id?: string | null;
  created_by_uid: string;
  created_at: Timestamp | null;
  sent_at?: Timestamp | null;
}

export interface FeedingPlanItem {
  food: string;
  amount: string;
}

export interface Aquarium {
  id: string;
  code_or_name: string;
  description: string;
  purpose: string;
  location?: string;
  contents: string;
  photo_data_url?: string | null;
  feeding_plan?: FeedingPlanItem[];
  lead_student_id: string;
  /** Cached display name of the lead student for read-only displays (e.g., Smart TV) */
  lead_student_name?: string;
  /** Cached display names of all assigned students for read-only displays (e.g., Smart TV) */
  member_names?: string[];
  /** Cached display names of supervising teachers for read-only displays (e.g., Smart TV) */
  teacher_names?: string[];
  /** Always includes lead_student_id + assigned group member UIDs */
  member_ids: string[];
  /** Optional supervising teachers / admins assigned to this aquarium */
  teacher_ids?: string[];
  /** Scheduled feeding/treatment days: 0 = Sunday .. 6 = Saturday */
  schedule_days: number[];
  /** Optional scheduled cleaning days: 0 = Sunday .. 6 = Saturday */
  cleaning_days?: DayOfWeek[];
  /** True when the aquarium requires feeding/care during weekends & holidays (visible to duty users) */
  needs_holiday_care?: boolean;
  /** True when students must record water temperature (°C) on each feeding (teacher/admin-only setting) */
  requires_temp_check?: boolean;
  /** Optional minimum safe water temperature in °C (teacher/admin-only setting) */
  temp_min_c?: number | null;
  /** Optional maximum safe water temperature in °C (teacher/admin-only setting) */
  temp_max_c?: number | null;
  /** Required number of daily feedings/treatments (1..5, default 1; admin-configurable) */
  daily_feedings_count?: number;
  action_type: string;
  status: AquariumStatus;
  created_at: Timestamp | null;
  closed_at: Timestamp | null;
}

export interface AquariumMember {
  uid: string;
  display_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  is_lead: boolean;
}

export interface CareLog {
  id: string;
  aquarium_id: string;
  user_id: string;
  user_display_name: string;
  action_type: string;
  /** 'YYYY-MM-DD' computed in Asia/Jerusalem timezone */
  date_key: string;
  performed_at: Timestamp | null;
  temperature_c?: number | null;
  note: string | null;
  updated_by_admin_id: string | null;
  updated_at?: Timestamp | null;
}

export interface IssueReport {
  id: string;
  aquarium_id: string;
  reported_by_user_id: string;
  reported_by_name: string;
  description: string;
  photo_data_url?: string | null;
  reported_at: Timestamp | null;
  status: IssueStatus;
  resolved_by_user_id: string | null;
  resolved_at: Timestamp | null;
  resolution_note: string | null;
}

export type CreateIssueResult = IssueReport & { queuedOffline?: boolean };

export interface SystemSettings {
  students_view_all_aquariums: boolean;
  group_members_can_edit_aquarium: boolean;
  lead_student_can_remove_members: boolean;
  enable_daily_reminder_1300: boolean;
  preapproved_admins: string[];
  preapproved_teachers: string[];
  preapproved_duty: string[];
  purposes: string[];
  action_types: string[];
  malfunction_presets: string[];
  locations: string[];
  instant_email_webhook_url?: string;
  enable_tv_display?: boolean;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  students_view_all_aquariums: false,
  group_members_can_edit_aquarium: false,
  lead_student_can_remove_members: true,
  enable_daily_reminder_1300: false,
  preapproved_admins: [...BOOTSTRAP_ADMIN_EMAILS],
  preapproved_teachers: [],
  preapproved_duty: [],
  purposes: [...DEFAULT_AQUARIUM_PURPOSES],
  action_types: ['האכלה', 'טיפול'],
  malfunction_presets: ['אין אוויר', 'אין מים', 'המשאבה לא עובדת'],
  locations: [...DEFAULT_AQUARIUM_LOCATIONS],
  instant_email_webhook_url: '',
  enable_tv_display: true,
};

export interface CreateAquariumInput {
  code_or_name: string;
  description: string;
  purpose: string;
  location?: string;
  contents: string;
  photo_data_url?: string | null;
  feeding_plan?: FeedingPlanItem[];
  lead_student_id: string;
  lead_student_name?: string;
  member_ids: string[];
  teacher_ids?: string[];
  schedule_days: number[];
  cleaning_days?: DayOfWeek[];
  needs_holiday_care?: boolean;
  requires_temp_check?: boolean;
  temp_min_c?: number | null;
  temp_max_c?: number | null;
  daily_feedings_count?: number;
  action_type?: string;
}

export interface UpdateAquariumInput {
  code_or_name?: string;
  description?: string;
  purpose?: string;
  location?: string;
  contents?: string;
  photo_data_url?: string | null;
  feeding_plan?: FeedingPlanItem[];
  lead_student_id?: string;
  lead_student_name?: string;
  member_ids?: string[];
  teacher_ids?: string[];
  schedule_days?: number[];
  cleaning_days?: DayOfWeek[];
  needs_holiday_care?: boolean;
  requires_temp_check?: boolean;
  temp_min_c?: number | null;
  temp_max_c?: number | null;
  daily_feedings_count?: number;
  action_type?: string;
}

export interface CreateCareLogInput {
  aquarium_id: string;
  action_type: string;
  temperature_c?: number | null;
  note?: string | null;
  /** Optional override (defaults to today's Asia/Jerusalem date_key) */
  date_key?: string;
  /** Set true only when intentionally logging an additional care action on the same day */
  allowAdditionalToday?: boolean;
  /** Optional caller-provided idempotency key for additional logs */
  idempotencyKey?: string;
}

export interface LogCareResult {
  log: CareLog;
  created: boolean;
  alreadyLoggedToday: boolean;
  queuedOffline?: boolean;
  completedCountToday?: number;
  dailyTarget?: number;
}

export interface UpdateCareLogInput {
  action_type?: string;
  temperature_c?: number | null;
  note?: string | null;
  date_key?: string;
}

export interface CreateIssueReportInput {
  aquarium_id: string;
  description: string;
  photo_data_url?: string | null;
}

export interface UpdateIssueStatusInput {
  status: IssueStatus;
  resolution_note?: string | null;
}

export interface UnscheduledAquariumIssueGroup {
  aquarium: Aquarium;
  issues: IssueReport[];
}
