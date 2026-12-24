import type { EventRules } from './event-rules';
import { isRevealed } from './event-rules';
import { formatReveal } from './time';

export type EventStage = 'upcoming' | 'developing' | 'developed' | 'paused';

export interface EventStatus {
  stage: EventStage;
  label: string;
}

type StatusInput = Pick<EventRules, 'isActive' | 'revealAt'> & { eventDate: string; timezone: string };

/** One plain sentence for where an event is in its life, used in lists and headers. */
export function eventStatus(event: StatusInput, now: Date): EventStatus {
  if (!event.isActive) return { stage: 'paused', label: 'Paused, guests cannot add photos' };
  if (event.revealAt && !isRevealed(event, now)) {
    return { stage: 'developing', label: `Develops ${formatReveal(event.revealAt, event.timezone)}` };
  }
  if (event.revealAt) return { stage: 'developed', label: 'Photos have developed' };

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: event.timezone }).format(now);
  return event.eventDate > today
    ? { stage: 'upcoming', label: 'Ready, photos show as they are taken' }
    : { stage: 'developed', label: 'Photos show as they are taken' };
}
