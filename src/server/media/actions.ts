'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireHost } from '@/server/auth/session';
import { getHostEvent } from '@/server/events/queries';
import { deleteMedia, flagMedia, setGuestBlocked, type MediaFlags } from './mutations';
import { keepReported } from './reports';

/** Anyone can call an action with anything, so the browser's input is checked like any other. */
const idsSchema = z.array(z.uuid()).min(1).max(1000);
const flagsSchema = z
  .object({ isApproved: z.boolean().optional(), isHidden: z.boolean().optional(), isFeatured: z.boolean().optional() })
  .strict();

async function ownEventId(eventId: string): Promise<string> {
  const host = await requireHost();
  const event = await getHostEvent(eventId, host.id);
  if (!event) redirect('/dashboard');
  return event.id;
}

export async function flagMediaAction(eventId: string, ids: string[], flags: MediaFlags): Promise<void> {
  await flagMedia(await ownEventId(eventId), idsSchema.parse(ids), flagsSchema.parse(flags));
  revalidatePath('/dashboard', 'layout');
}

/** Somebody reported these, and the hosts see nothing wrong with them. */
export async function keepReportedAction(eventId: string, ids: string[]): Promise<void> {
  await keepReported(await ownEventId(eventId), idsSchema.parse(ids));
  revalidatePath('/dashboard', 'layout');
}

export async function deleteMediaAction(eventId: string, ids: string[]): Promise<void> {
  await deleteMedia(await ownEventId(eventId), idsSchema.parse(ids));
  revalidatePath('/dashboard', 'layout');
}

export async function setGuestBlockedAction(eventId: string, guestId: string, isBlocked: boolean): Promise<void> {
  await setGuestBlocked(await ownEventId(eventId), z.uuid().parse(guestId), z.boolean().parse(isBlocked));
  revalidatePath('/dashboard', 'layout');
}
