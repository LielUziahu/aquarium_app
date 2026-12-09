export const DEFAULT_APP_URL: string;

export interface CollectedFcmTokens {
  tokens: string[];
  tokenToUids: Map<string, string[]>;
}

export interface SendPushSummary {
  targetedTokens: number;
  successCount: number;
  failureCount: number;
  cleanedTokens: number;
}

export function resolveFullPushUrl(url: unknown, appUrl?: string): string;
export function isStaleFcmErrorCode(code: unknown): boolean;
export function collectUserFcmTokens(
  users?: Array<Record<string, unknown>>,
  targetUids?: Iterable<string>
): CollectedFcmTokens;
export function sendPushToUsers(params: {
  db?: {
    collection: (name: string) => {
      doc: (id: string) => {
        update: (data: Record<string, unknown>) => Promise<unknown>;
      };
    };
  } | null;
  messaging?: {
    sendEachForMulticast: (message: Record<string, unknown>) => Promise<{
      successCount?: number;
      failureCount?: number;
      responses?: Array<{
        success: boolean;
        error?: { code?: string; message?: string };
      }>;
    }>;
  } | null;
  users?: Array<Record<string, unknown>>;
  targetUids?: Iterable<string>;
  title: string;
  body: string;
  url?: string;
  type?: string;
  aquariumId?: string | null;
  appUrl?: string;
  arrayRemoveFn?: (...vals: string[]) => unknown;
}): Promise<SendPushSummary>;
