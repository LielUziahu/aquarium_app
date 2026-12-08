export interface IssueWhatsAppParams {
  aquariumName: string;
  location?: string;
  description: string;
  reportedByName?: string;
  aquariumUrl?: string;
}

/**
 * Builds a `https://wa.me/?text=...` deep link with a clean, urgent Hebrew
 * malfunction report summary for 1-tap WhatsApp sharing.
 */
export function buildIssueWhatsAppUrl(params: IssueWhatsAppParams): string {
  const aquariumName = params.aquariumName.trim() || 'אקווריום';
  const location = params.location?.trim() || '';
  const description = params.description.trim() || 'דווחה תקלה';
  const reportedByName = params.reportedByName?.trim() || '';
  const aquariumUrl = params.aquariumUrl?.trim() || '';

  const lines: string[] = [
    '🚨 דיווח תקלה דחוף — המגמה לחקלאות ימית (מבואות ים)',
    `אקווריום: ${aquariumName}`,
  ];

  if (location) {
    lines.push(`מיקום: ${location}`);
  }

  lines.push(`פירוט התקלה: ${description}`);

  if (reportedByName) {
    lines.push(`דווח ע״י: ${reportedByName}`);
  }

  if (aquariumUrl) {
    lines.push(`קישור לאקווריום: ${aquariumUrl}`);
  }

  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}
