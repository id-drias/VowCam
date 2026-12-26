import 'server-only';
import { and, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { LOCALES } from '@/i18n/locales';
import { BRAND } from '@/lib/brand';
import { REPORT_REASONS } from '@/lib/reports';
import { getDb, schema, type Executor } from '@/server/db';
import type { EventRow, ReportRow } from '@/server/db/schema';
import { reportedEmail, reportOutcomeEmail, reportReceivedEmail, ownerReportEmail } from '@/server/email/events';
import { noteEmail, queueEmail, sendNoted } from '@/server/email/outbox';
import { rateLimit } from '@/server/rate-limit';
import { findGone } from './queries';

const { mediaItems, reports, users } = schema;

/*
 * Somebody says a photo should not be there. The hosts decide, because it is their album. A report of something illegal
 * also goes to us, and hides the photo until somebody has looked: better a photo missing for an hour than one like that
 * on the big screen. Whoever left an email address hears what came of it.
 */

export const reportSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  message: z.string().trim().max(1000).optional().transform((text) => text || null),
  email: z.union([z.literal(''), z.email().max(200)]).optional().transform((email) => email || null),
  locale: z.enum(LOCALES).catch('en'),
});
export type ReportInput = z.output<typeof reportSchema>;

/** So that one phone cannot empty the album by crying wolf. After that the report counts, but the photo stays. */
const HIDES_PER_PHONE = 3;
const DAY_S = 24 * 60 * 60;

/** Returns false when guests cannot see this photo (any more). */
export async function reportMedia(event: EventRow, mediaId: string, input: ReportInput, phone: string): Promise<boolean> {
  if ((await findGone(event.id, [mediaId])).length > 0) return false;
  const db = await getDb();
  // Somebody looked at this one before and found nothing wrong with it.
  const [cleared] = await db.select({ id: reports.id }).from(reports).where(and(eq(reports.mediaItemId, mediaId), eq(reports.outcome, 'kept'))).limit(1);
  const hides = input.reason === 'illegal' && !cleared && (await rateLimit(`report-hides:${event.id}:${phone}`, HIDES_PER_PHONE, DAY_S)).allowed;
  const report = await db.transaction(async (tx) => {
    const [added] = await tx.insert(reports).values({ ...input, eventId: event.id, eventTitle: event.title, mediaItemId: mediaId, hidIt: hides }).returning();
    if (hides) await tx.update(mediaItems).set({ isHidden: true }).where(eq(mediaItems.id, mediaId));
    return added!;
  });

  const [host] = await db.select().from(users).where(eq(users.id, event.hostId)).limit(1);
  if (host) await queueEmail(`report-host:${report.id}`, reportedEmail(host, event, report), event.id);
  if (report.reason === 'illegal') {
    if (BRAND.hasSupportEmail) await queueEmail(`report-owner:${report.id}`, ownerReportEmail(BRAND.supportEmail, event, report));
    else console.error(`[reports] ${report.id} is about something illegal and needs you. Set NEXT_PUBLIC_SUPPORT_EMAIL to get this by email.`);
  }
  if (report.email) await queueEmail(`report-received:${report.id}`, reportReceivedEmail(report.email, report));
  return true;
}

export type Outcome = 'removed' | 'kept';

/** Call in the transaction that decides about the photos, and pass the result to `tellReporters` after it. */
export async function settleReports(tx: Executor, mediaIds: string[], outcome: Outcome): Promise<string[]> {
  if (mediaIds.length === 0) return [];
  const settled: ReportRow[] = [];
  for (let start = 0; start < mediaIds.length; start += 1000) {
    settled.push(
      ...(await tx
        .update(reports)
        .set({ outcome, resolvedAt: new Date() })
        .where(and(inArray(reports.mediaItemId, mediaIds.slice(start, start + 1000)), isNull(reports.resolvedAt)))
        .returning()),
    );
  }
  const keys: string[] = [];
  for (const report of settled) {
    const key = `report-outcome:${report.id}`;
    if (report.email && (await noteEmail(tx, key, reportOutcomeEmail(report.email, report)))) keys.push(key);
  }
  return keys;
}

export async function tellReporters(keys: string[]): Promise<void> {
  for (const key of keys) await sendNoted(key);
}

/** The photo is fine. If only the report had hidden it, it comes back. */
export async function keepReported(eventId: string, mediaIds: string[]): Promise<void> {
  if (mediaIds.length === 0) return;
  const db = await getDb();
  const keys = await db.transaction(async (tx) => {
    const open = await tx
      .select({ mediaId: mediaItems.id, hidIt: reports.hidIt })
      .from(reports)
      .innerJoin(mediaItems, eq(mediaItems.id, reports.mediaItemId))
      .where(and(eq(mediaItems.eventId, eventId), inArray(mediaItems.id, mediaIds), isNull(reports.resolvedAt)));
    const hidden = open.filter((report) => report.hidIt).map((report) => report.mediaId);
    // The live screen asks for "what became visible since".
    if (hidden.length > 0) await tx.update(mediaItems).set({ isHidden: false, readyAt: new Date() }).where(inArray(mediaItems.id, hidden));
    return settleReports(tx, [...new Set(open.map((report) => report.mediaId))], 'kept');
  });
  await tellReporters(keys);
}

/** Open reports about these photos, for the hosts. */
export async function openReports(mediaIds: string[]): Promise<Map<string, ReportRow[]>> {
  const found = new Map<string, ReportRow[]>();
  if (mediaIds.length === 0) return found;
  const db = await getDb();
  const rows = await db.select().from(reports).where(and(inArray(reports.mediaItemId, mediaIds), isNull(reports.resolvedAt))).orderBy(desc(reports.createdAt));
  for (const row of rows) found.set(row.mediaItemId!, [...(found.get(row.mediaItemId!) ?? []), row]);
  return found;
}

/** Kept a year in case somebody asks what was done about it. */
const KEPT_MS = 365 * DAY_S * 1000;
export async function dropOldReports(now: Date): Promise<void> {
  const db = await getDb();
  await db.delete(reports).where(lt(reports.createdAt, new Date(now.getTime() - KEPT_MS)));
}
