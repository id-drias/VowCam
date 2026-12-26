import type { MediaKind, MediaSource } from './media-rules';
import { PLANS, type Tier } from './plans';

export type EventMode = 'disposable' | 'hybrid';
export type FilmLook = 'golden' | 'party' | 'mono' | 'clean';

export const SHOT_LIMITS = [10, 15, 25, 36, 50] as const;

export interface EventRules {
  mode: EventMode;
  tier: Tier;
  shotLimitPerGuest: number | null;
  revealAt: Date | string | null;
  requireModeration: boolean;
  isActive: boolean;
}

export function isRevealed(event: Pick<EventRules, 'revealAt'>, now: Date = new Date()): boolean {
  return event.revealAt === null || new Date(event.revealAt).getTime() <= now.getTime();
}

/** What guests may add: the camera mode decides first, then the pass. */
export function allowedKinds(event: Pick<EventRules, 'mode' | 'tier'>): readonly MediaKind[] {
  if (event.mode === 'disposable') return ['PHOTO'];
  return PLANS[event.tier].mediaKinds;
}

/** Clips and voice notes the pass has paid for, but the camera mode leaves out. */
export const leftOut = (event: Pick<EventRules, 'mode' | 'tier'>): readonly MediaKind[] => PLANS[event.tier].mediaKinds.filter((kind) => !allowedKinds(event).includes(kind));

export function allowsCameraRoll(event: Pick<EventRules, 'mode'>): boolean {
  return event.mode === 'hybrid';
}

export function isAllowed(event: Pick<EventRules, 'mode' | 'tier'>, kind: MediaKind, source: MediaSource): boolean {
  if (!allowedKinds(event).includes(kind)) return false;
  return source === 'camera' || allowsCameraRoll(event);
}

/** Voice notes are free: nobody should have to choose between a photo and a toast. */
export function usesShot(kind: MediaKind): boolean {
  return kind !== 'AUDIO';
}

export function shotsLeft(limit: number | null, used: number): number | null {
  return limit === null ? null : Math.max(0, limit - used);
}
