export const ISRAEL_TZ: string;

export interface IsraelHourInfo {
  hour: number;
  dateKey: string;
  dayOfWeek: number;
  formattedDateHe: string;
}

export interface ReminderUntreatedTank {
  id: string;
  code_or_name: string;
  location: string;
  action_type: string;
  leadName: string;
  completedTodayCount: number;
  dailyTarget: number;
}

export interface ReminderOpenIssue {
  id: string;
  aquarium_id: string;
  aquariumName: string;
  location: string;
  description: string;
  status: string;
  statusLabelHe: string;
  reportedBy: string;
  isScheduledToday: boolean;
}

export interface ReminderUncleanedTank {
  id: string;
  code_or_name: string;
  location: string;
  leadName: string;
}

export interface StudentPendingPushNotification {
  studentUid: string;
  title: string;
  body: string;
  url: string;
  aquariumId: string;
}

export interface ReminderSummary {
  dateKey: string;
  scheduledCount: number;
  completedCount: number;
  untreatedScheduled: ReminderUntreatedTank[];
  uncleanedScheduled: ReminderUncleanedTank[];
  openIssues: ReminderOpenIssue[];
  recipientEmails: string[];
  staffRecipientUids?: string[];
  adminEmails?: string[];
  adminUids?: string[];
  hasAlerts: boolean;
  hasStudentPendingTasks: boolean;
}

export interface TeacherAssignedSummary {
  teacherUid: string;
  teacherName: string;
  teacherEmail: string;
  summary: ReminderSummary;
}

export function getIsraelHourAndDateKey(date?: Date): IsraelHourInfo;
export function getReminderSlotForHour(
  hour: number,
  forceSend?: boolean
): '1300' | '1500' | 'force' | null;
export function shouldRunAtCurrentHour(hour: number, forceSend?: boolean): boolean;
export function escapeHtml(value: unknown): string;
export function buildReminderSummary(input: {
  aquariums?: Array<Record<string, unknown>>;
  careLogs?: Array<Record<string, unknown>>;
  issues?: Array<Record<string, unknown>>;
  users?: Array<Record<string, unknown>>;
  dateKey: string;
  dayOfWeek: number;
}): ReminderSummary;
export function buildTeacherAssignedSummaries(input: {
  aquariums?: Array<Record<string, unknown>>;
  careLogs?: Array<Record<string, unknown>>;
  issues?: Array<Record<string, unknown>>;
  users?: Array<Record<string, unknown>>;
  dateKey: string;
  dayOfWeek: number;
}): TeacherAssignedSummary[];
export function buildStudentPendingPushNotifications(input: {
  aquariums?: Array<Record<string, unknown>>;
  untreatedScheduled?: ReminderUntreatedTank[];
  uncleanedScheduled?: ReminderUncleanedTank[];
  hour?: number;
}): StudentPendingPushNotification[];
export function renderReminderSubject(
  summary: ReminderSummary,
  formattedDateHe: string
): string;
export function renderReminderHtmlEmail(
  summary: ReminderSummary,
  options: { formattedDateHe: string; appUrl?: string }
): string;
export function renderReminderTextFallback(
  summary: ReminderSummary,
  options: { formattedDateHe: string; appUrl?: string }
): string;
export function runDailyReminder(): Promise<void>;
