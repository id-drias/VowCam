import 'server-only';
import { allowedKinds, allowsCameraRoll } from '@/lib/event-rules';
import type { GuestEventView, GuestStateView, GuestView } from '@/lib/guest-view';
import { PLANS } from '@/lib/plans';
import type { EventRow, GuestSessionRow } from '@/server/db/schema';
import { getStorage } from '@/server/storage';

export async function toGuestEvent(event: EventRow): Promise<GuestEventView> {
  const plan = PLANS[event.tier];
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    eventDate: event.eventDate,
    timezone: event.timezone,
    welcomeMessage: event.welcomeMessage,
    accentColor: event.accentColor,
    coverUrl: event.coverKey ? await getStorage().signDownload(event.coverKey) : null,
    mode: event.mode,
    filmLook: event.filmLook,
    dateStamp: event.dateStamp,
    keepOriginals: event.keepOriginals && plan.keepOriginals,
    shotLimit: event.shotLimitPerGuest,
    revealAt: event.revealAt?.toISOString() ?? null,
    requireModeration: event.requireModeration,
    isActive: event.isActive,
    kinds: [...allowedKinds(event)],
    cameraRoll: allowsCameraRoll(event),
    maxVideoSeconds: plan.maxVideoSeconds,
    prompts: event.prompts,
    mediaCount: event.mediaCount,
    showBranding: !plan.removeBranding,
  };
}

export function toGuestView(guest: GuestSessionRow): GuestView {
  return { id: guest.id, displayName: guest.displayName, shotsUsed: guest.shotsUsed, isBlocked: guest.isBlocked };
}

export async function toGuestState(event: EventRow, guest: GuestSessionRow | null): Promise<GuestStateView> {
  return {
    event: await toGuestEvent(event),
    guest: guest && toGuestView(guest),
    serverTime: new Date().toISOString(),
    // Anyone let in either holds the code or may invite others with it.
    accessKey: event.requireJoinCode ? event.joinCode : null,
  };
}
