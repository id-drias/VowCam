import type { MediaKind } from './media-rules';
import type { ReportReason } from './reports';

/** One item as guests and the live screen see it. Links are signed and expire. */
export interface MediaView {
  id: string;
  kind: MediaKind;
  url: string;
  thumbnailUrl: string | null;
  /** Same file, sent as a download under `fileName`. */
  downloadUrl: string;
  fileName: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  capturedAt: string;
  by: string | null;
  isFeatured: boolean;
}

export interface GalleryPage {
  items: MediaView[];
  nextCursor: string | null;
}

/** The first page also carries the pictures the hosts marked. */
export interface FirstGalleryPage extends GalleryPage {
  favourites: MediaView[];
}

/**
 * How many pictures the live screen keeps. A full reload has to bring as many, because links run out:
 * whatever it leaves out can no longer be shown. The same goes for catching up after the connection was gone.
 */
export const LIVE_LIBRARY = 400;

/** One answer to the live screen. */
export interface LiveResponse {
  locked: boolean;
  revealAt: string | null;
  isActive: boolean;
  mediaCount: number;
  serverTime: string;
  /** Became visible since the last question, oldest first. */
  items: MediaView[];
  /** Asked about, but no longer for guests to see. */
  gone: string[];
}

/** What the host sees on top of that. */
export interface HostMediaView extends MediaView {
  guestId: string;
  sizeBytes: number;
  isApproved: boolean;
  isHidden: boolean;
  hasClean: boolean;
  /** Reports nobody has answered yet. Who sent them stays with us. */
  reports: { reason: ReportReason; message: string | null }[];
}

export const HOST_FILTERS = ['all', 'pending', 'approved', 'featured', 'hidden', 'reported'] as const;
export type HostFilter = (typeof HOST_FILTERS)[number];

export interface GuestSummary {
  id: string;
  name: string | null;
  items: number;
  isBlocked: boolean;
}

export interface HostGalleryPage {
  items: HostMediaView[];
  nextCursor: string | null;
}

/** The first page also tells how much there is under each filter, and who sent it. */
export interface FirstHostPage extends HostGalleryPage {
  counts: Record<HostFilter, number>;
  guests: GuestSummary[];
}
