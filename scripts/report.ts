/** For the owner: looks at a reported photo, and takes it away or keeps it. */
import './load-env';
import { desc, eq, isNull } from 'drizzle-orm';
import { reportNumber } from '@/lib/reports';
import { databaseHandle, getDb } from '@/server/db';
import { mediaItems, reports } from '@/server/db/schema';
import { deleteMedia } from '@/server/media/mutations';
import { keepReported } from '@/server/media/reports';
import { getStorage } from '@/server/storage';

const USAGE = `Usage:
  npm run report -- list
  npm run report -- show R-1A2B3C4D
  npm run report -- remove R-1A2B3C4D
  npm run report -- keep R-1A2B3C4D`;

async function main([command, number]: string[]): Promise<string> {
  const db = await getDb();
  if (command === 'list') {
    const open = await db.select().from(reports).where(isNull(reports.resolvedAt)).orderBy(desc(reports.createdAt));
    if (open.length === 0) return 'There are no open reports.';
    return open.map((report) => `${reportNumber(report.id)}  ${report.createdAt.toISOString().slice(0, 16)}  ${report.reason.padEnd(7)}  ${report.eventTitle}${report.message ? `: ${report.message}` : ''}`).join('\n');
  }
  if (!number || !['show', 'remove', 'keep'].includes(command ?? '')) throw new Error(USAGE);
  const report = (await db.select().from(reports)).find(({ id }) => reportNumber(id) === number.toUpperCase());
  if (!report) throw new Error(`There is no report ${number}.`);
  const [item] = report.mediaItemId ? await db.select().from(mediaItems).where(eq(mediaItems.id, report.mediaItemId)).limit(1) : [];
  if (!item) return `The file is gone. ${number} was ${report.outcome === 'removed' ? 'answered: it was removed' : 'about a file that no longer exists'}.`;

  if (command === 'show') {
    return [
      `${reportNumber(report.id)} about a file in "${report.eventTitle}": ${report.reason}`,
      report.message && `They wrote: ${report.message}`,
      report.resolvedAt ? `Decided on ${report.resolvedAt.toISOString().slice(0, 10)}: ${report.outcome}` : 'Not decided yet',
      item.isHidden ? 'Hidden from guests now' : 'Guests can see it now',
      `Look at it (the link stops working soon): ${await getStorage().signDownload(item.storageKey)}`,
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (command === 'remove') {
    await deleteMedia(item.eventId, [item.id]);
    return 'Deleted for good, with its original. Whoever reported it and left an address has been told.';
  }
  if (report.resolvedAt) return `That was decided already: ${report.outcome}.`;
  await keepReported(item.eventId, [item.id]);
  return 'Kept. If the report had hidden it, guests can see it again. Whoever reported it and left an address has been told.';
}

try {
  console.log(await main(process.argv.slice(2)));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await (await databaseHandle().catch(() => null))?.close();
}
