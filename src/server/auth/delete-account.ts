import 'server-only';
import { and, eq, notExists } from 'drizzle-orm';
import { getDb, schema } from '@/server/db';
import { accountDeletedEmail } from '@/server/email/events';
import { queueEmail } from '@/server/email/outbox';
import { deleteEvent } from '@/server/events/mutations';
import { listHostEvents } from '@/server/events/queries';

const { events, users } = schema;

/**
 * Everything goes: events with their photos, sign-ins, and the account. Orders stay in the books, as tax law asks, with
 * the email they were made with. If this stops halfway, the account is still there to try again.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return;
  for (let round = 0; round < 5; round++) {
    // One event at a time, so that every stored file is seen to.
    for (const event of await listHostEvents(userId)) await deleteEvent(event);
    // Another tab may have made one just now.
    const mine = db.select({ id: events.id }).from(events).where(eq(events.hostId, users.id));
    const gone = await db.delete(users).where(and(eq(users.id, userId), notExists(mine))).returning({ id: users.id });
    if (gone.length > 0) return queueEmail(`account:${userId}`, accountDeletedEmail(user));
  }
  throw new Error('New events keep coming in for an account that is being deleted.');
}
