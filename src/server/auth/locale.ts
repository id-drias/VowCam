import 'server-only';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { BUYER_COOKIE, type BuyerLocale } from '@/i18n/buyer/locale';
import { getDb, schema } from '@/server/db';
import { getHost } from './session';

const { users } = schema;

/** For the emails we write to them. */
export async function saveHostLocale(hostId: string, locale: BuyerLocale): Promise<void> {
  const db = await getDb();
  await db.update(users).set({ locale }).where(eq(users.id, hostId));
}

/** A language somebody picked: for the pages where they buy, and for their emails. Only in a server action. */
export async function rememberLocale(locale: BuyerLocale): Promise<void> {
  (await cookies()).set(BUYER_COOKIE, locale, { path: '/', maxAge: 365 * 24 * 60 * 60, sameSite: 'lax' });
  const host = await getHost();
  if (host) await saveHostLocale(host.id, locale);
}
