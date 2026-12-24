import 'server-only';
import type { EventFormValues } from '@/components/host/event-form/event-form';
import { DEFAULT_SLEEVE } from '@/lib/color';
import { instantToZoned } from '@/lib/time';
import type { EventRow } from '@/server/db/schema';

export const NEW_EVENT_VALUES: EventFormValues = {
  title: '',
  eventDate: '',
  slug: '',
  timezone: null,
  welcomeMessage: '',
  accentColor: DEFAULT_SLEEVE,
  mode: 'disposable',
  filmLook: 'golden',
  dateStamp: true,
  keepOriginals: false,
  requireModeration: false,
  requireJoinCode: true,
  shotLimit: '25',
  reveal: 'delayed',
  revealLocal: '',
  prompts: '',
};

export function eventFormValues(event: EventRow): EventFormValues {
  return {
    title: event.title,
    eventDate: event.eventDate,
    slug: event.slug,
    timezone: event.timezone,
    welcomeMessage: event.welcomeMessage ?? '',
    accentColor: event.accentColor,
    mode: event.mode,
    filmLook: event.filmLook,
    dateStamp: event.dateStamp,
    keepOriginals: event.keepOriginals,
    requireModeration: event.requireModeration,
    requireJoinCode: event.requireJoinCode,
    shotLimit: event.shotLimitPerGuest === null ? 'unlimited' : String(event.shotLimitPerGuest),
    reveal: event.revealAt ? 'delayed' : 'instant',
    revealLocal: event.revealAt ? instantToZoned(event.revealAt, event.timezone) : '',
    prompts: event.prompts.join('\n'),
  };
}
