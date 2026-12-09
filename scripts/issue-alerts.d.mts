export const ISRAEL_TZ: string;

export interface ParsedDataUrlPhoto {
  cid: string;
  filename: string;
  contentType: string;
  content: Buffer;
}

export interface RenderedIssueAlertAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  cid: string;
}

export interface RenderedIssueAlertEmail {
  subject: string;
  html: string;
  text: string;
  attachments: RenderedIssueAlertAttachment[];
}

export function escapeHtml(value: unknown): string;
export function formatIsraelDateTime(value: unknown): string;
export function parseDataUrlPhoto(photoDataUrl: unknown): ParsedDataUrlPhoto | null;
export function filterUnnotifiedIssues<T extends Record<string, unknown>>(
  issues?: T[]
): T[];
export function collectTeacherAndAdminEmails(
  users?: Array<Record<string, unknown>>
): string[];
export function collectRelevantRecipientsForAquarium(
  aquarium: Record<string, unknown> | null | undefined,
  usersById:
    | Map<string, Record<string, unknown>>
    | Record<string, Record<string, unknown>>
    | null
    | undefined,
  allUsers?: Array<Record<string, unknown>>
): string[];
export function collectRelevantRecipientUidsForAquarium(
  aquarium: Record<string, unknown> | null | undefined,
  usersById:
    | Map<string, Record<string, unknown>>
    | Record<string, Record<string, unknown>>
    | null
    | undefined,
  allUsers?: Array<Record<string, unknown>>
): string[];
export function renderIssueAlertEmail(params: {
  issue: Record<string, unknown>;
  aquarium?: Record<string, unknown> | null;
  appUrl?: string;
}): RenderedIssueAlertEmail;
export function runIssueAlerts(): Promise<void>;
