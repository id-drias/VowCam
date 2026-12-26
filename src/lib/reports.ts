/** Why somebody reports a photo. The words for guests are in i18n/guest.ts. */
export const REPORT_REASONS = ['me', 'illegal', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Short enough to type into a command. */
export const reportNumber = (id: string): string => `R-${id.replaceAll('-', '').slice(0, 8).toUpperCase()}`;
