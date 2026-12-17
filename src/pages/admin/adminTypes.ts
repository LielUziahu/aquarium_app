import type { Aquarium, User } from '../../types/models';

export type AdminTabId =
  | 'overview'
  | 'users'
  | 'aquariums'
  | 'feeding'
  | 'logs'
  | 'settings'
  | 'export';

export interface AdminNavigationOptions {
  logsSubTab?: 'issues' | 'care_logs';
  issueId?: string;
  aquariumId?: string;
}

/**
 * Builds the absolute GitHub Pages-compatible HashRouter QR URL for an aquarium.
 */
export function buildAquariumQrUrl(aquariumId: string): string {
  if (typeof window === 'undefined') {
    return `#/aquariums/${aquariumId}`;
  }
  const basePath = window.location.pathname || '/';
  return `${window.location.origin}${basePath}#/aquariums/${aquariumId}`;
}

export function buildUsersMap(users: readonly User[]): Record<string, User> {
  const map: Record<string, User> = {};
  for (const user of users) {
    map[user.uid] = user;
  }
  return map;
}

export function buildAquariumsMap(
  aquariums: readonly Aquarium[]
): Record<string, Aquarium> {
  const map: Record<string, Aquarium> = {};
  for (const aq of aquariums) {
    map[aq.id] = aq;
  }
  return map;
}
