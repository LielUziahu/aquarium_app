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

export interface ReminderSummary {
  dateKey: string;
  scheduledCount: number;
  completedCount: number;
  untreatedScheduled: ReminderUntreatedTank[];
  openIssues: ReminderOpenIssue[];
  recipientEmails: string[];
  staffRecipientUids?: string[];
  hasAlerts: boolean;
}

export function getIsraelHourAndDateKey(date?: Date): IsraelHourInfo;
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
