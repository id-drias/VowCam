import 'server-only';
import { and, countDistinct, eq, inArray, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { LOCALES } from '@/i18n/locales';
import { BRAND } from '@/lib/brand';
import { REPORT_REASONS } from '@/lib/reports';
import { getDb, schema, type Executor } from '@/server/db';
import type { EventRow, ReportRow } from '@/server/db/schema';
import { moreReportsEmail, ownerMoreReportsEmail, ownerReportEmail, reportedEmail, reportOutcomeEmail, reportReceivedEmail } from '@/server/email/events';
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

const HOUR_S = 60 * 60;
const DAY_S = 24 * HOUR_S;

/** So that nobody can empty the album by crying wolf. After that a report still counts, but the photo stays. */
const HIDES_PER_PHONE = 3;
/** Hidden by reports nobody has answered yet. */
const HIDDEN_AT_ONCE = 10;
/** One by one, for hosts and for us. After that, once an hour that there are more. */
const EMAILS_PER_EVENT = 10;

export interface Reporter {
  /** A phone that has sent something, or else the network: joining again must not start the count over. */
  phone: string;
  network: string;
}

/** Nobody checks that the address is theirs, so what we send there is limited in every direction. */
async function mayAnswer(address: string, event: EventRow, network: string): Promise<boolean> {
  const limits = [
    [`report-answer:${address.toLowerCase()}`, 3],
    [`report-answer-host:${event.hostId}`, 30],
    [`report-answer-from:${network}`, 20],
  ] as const;
  for (const [what, limit] of limits) if (!(await rateLimit(what, limit, DAY_S)).allowed) return false;
  return true;
}

async function mayHide(eventId: string, phone: string): Promise<boolean> {
  const db = await getDb();
  const [waiting] = await db.select({ files: countDistinct(reports.mediaItemId) }).from(reports).where(and(eq(reports.eventId, eventId), eq(reports.hidIt, true), isNull(reports.resolvedAt)));
  return waiting!.files < HIDDEN_AT_ONCE && (await rateLimit(`report-hides:${eventId}:${phone}`, HIDES_PER_PHONE, DAY_S)).allowed;
}

/** Returns null when guests cannot see this photo (any more). */
export async function reportMedia(event: EventRow, mediaId: string, input: ReportInput, { phone, network }: Reporter): Promise<{ hidden: boolean } | null> {
  if ((await findGone(event.id, [mediaId])).length > 0) return null;
  const db = await getDb();
  const email = input.email && (await mayAnswer(input.email, event, network)) ? input.email : null;
  // Somebody looked at this one before and found nothing wrong with it.
  const [cleared] = await db.select({ id: reports.id }).from(reports).where(and(eq(reports.mediaItemId, mediaId), eq(reports.outcome, 'kept'))).limit(1);
  const hides = input.reason === 'illegal' && !cleared && (await mayHide(event.id, phone));
  const report = await db.transaction(async (tx) => {
    // The photo before the event, like everything else that takes both. See media/room.ts.
    const [item] = await tx.select({ id: mediaItems.id }).from(mediaItems).where(and(eq(mediaItems.id, mediaId), eq(mediaItems.isHidden, false))).for('no key update');
    if (!item) return null;
    const [added] = await tx.insert(reports).values({ ...input, email, eventId: event.id, eventTitle: event.title, mediaItemId: mediaId, hidIt: hides }).returning();
    if (hides) await tx.update(mediaItems).set({ isHidden: true }).where(eq(mediaItems.id, mediaId));
    return added!;
  });
  if (!report) return null;

  const [host] = await db.select().from(users).where(eq(users.id, event.hostId)).limit(1);
  const isOneByOne = (await rateLimit(`report-emails:${event.id}`, EMAILS_PER_EVENT, DAY_S)).allowed;
  const hour = Math.floor(Date.now() / (HOUR_S * 1000));
  if (host) {
    if (isOneByOne) await queueEmail(`report-host:${report.id}`, reportedEmail(host, event, report), event.id);
    else await queueEmail(`report-host-more:${event.id}:${hour}`, moreReportsEmail(host, event), event.id);
  }
  if (report.reason === 'illegal') {
    if (BRAND.hasSupportEmail) {
      if (isOneByOne) await queueEmail(`report-owner:${report.id}`, ownerReportEmail(BRAND.supportEmail, event, report));
      else await queueEmail(`report-owner-more:${event.id}:${hour}`, ownerMoreReportsEmail(BRAND.supportEmail, event));
    } else {
      console.error(`[reports] ${report.id} is about something illegal and needs you. Set NEXT_PUBLIC_SUPPORT_EMAIL to get this by email.`);
    }
  }
  if (report.email) await queueEmail(`report-received:${report.id}`, reportReceivedEmail(report.email, report));
  return { hidden: hides };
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

/** Kept a year in case somebody asks what was done about it. */
const KEPT_MS = 365 * DAY_S * 1000;
export async function dropOldReports(now: Date): Promise<void> {
  const db = await getDb();
  await db.delete(reports).where(lt(reports.createdAt, new Date(now.getTime() - KEPT_MS)));
}
