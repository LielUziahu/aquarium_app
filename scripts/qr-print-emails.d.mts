export const ISRAEL_TZ: string;
export const QR_IMAGE_CID: string;

export interface RenderedQrEmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  cid?: string;
  contentDisposition?: 'inline' | 'attachment';
}

export interface RenderedQrPrintEmail {
  subject: string;
  html: string;
  text: string;
  attachments: RenderedQrEmailAttachment[];
  fileName: string;
  qrUrl: string;
  printPageUrl: string;
}

export function escapeHtml(value: unknown): string;
export function formatIsraelDateTime(value: unknown): string;
export function formatIsraelShortDate(value: unknown): string;
export function formatScheduleDaysHe(days: unknown): string;
export function filterAquariumsPendingQrEmail<T extends Record<string, unknown>>(
  aquariums?: T[]
): T[];
export function collectActiveAdminEmails(
  users?: Array<Record<string, unknown>>
): string[];
export function collectQrPrintRecipients(
  aquarium: Record<string, unknown> | null | undefined,
  usersById:
    | Map<string, Record<string, unknown>>
    | Record<string, Record<string, unknown>>
    | null
    | undefined,
  allUsers?: Array<Record<string, unknown>>
): string[];
export function collectQrPrintRecipientUids(
  aquarium: Record<string, unknown> | null | undefined,
  usersById:
    | Map<string, Record<string, unknown>>
    | Record<string, Record<string, unknown>>
    | null
    | undefined,
  allUsers?: Array<Record<string, unknown>>
): string[];
export function buildQrPrintFileName(
  codeOrName: unknown,
  aquariumId?: string
): string;
export function renderQrPrintEmail(params: {
  aquarium: Record<string, unknown>;
  usersById?:
    | Map<string, Record<string, unknown>>
    | Record<string, Record<string, unknown>>
    | null;
  qrPngBuffer?: Buffer | null;
  appUrl?: string;
}): RenderedQrPrintEmail;
export function runQrPrintEmails(): Promise<void>;
