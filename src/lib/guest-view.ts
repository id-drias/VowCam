import type { EventMode, FilmLook } from './event-rules';
import type { MediaKind } from './media-rules';

/** Everything a guest's phone may know about an event. Nothing else leaves the server. */
export interface GuestEventView {
  id: string;
  slug: string;
  title: string;
  eventDate: string;
  timezone: string;
  welcomeMessage: string | null;
  accentColor: string;
  coverUrl: string | null;
  mode: EventMode;
  filmLook: FilmLook;
  dateStamp: boolean;
  keepOriginals: boolean;
  shotLimit: number | null;
  /** ISO instant, or null when photos show straight away. */
  revealAt: string | null;
  requireModeration: boolean;
  isActive: boolean;
  kinds: MediaKind[];
  cameraRoll: boolean;
  maxVideoSeconds: number;
  prompts: string[];
  mediaCount: number;
  showBranding: boolean;
}

export interface GuestView {
  id: string;
  displayName: string | null;
  shotsUsed: number;
  isBlocked: boolean;
}

export interface GuestStateView {
  event: GuestEventView;
  guest: GuestView | null;
  /** Server clock, so a phone with the wrong time still counts down correctly. */
  serverTime: string;
  /** The guest code in use now, or null when the event needs none. */
  accessKey: string | null;
}
